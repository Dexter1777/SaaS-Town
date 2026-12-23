import {
  type AvatarSkinId,
  BLOCK0_LAYOUT,
  clampPositionToBounds,
  type Direction,
  type EmoteKind,
  PLAYER_HITBOX,
  PLAYER_SPEED_PX,
  type Point,
  type Rect,
  resolveMovementCollision,
} from '@saas-town/shared';
import Phaser from 'phaser';
import { computeMovementDirection, computeYSortDepth, DEPTH_DECAL } from '../map/renderMath.js';
import { EmoteBadge } from '../ui/EmoteBadge.js';
import { SpeechBubble } from '../ui/SpeechBubble.js';
import {
  ensureAvatarSkinAnimations,
  getAvatarIdleFrame,
  getAvatarTextureKey,
  getAvatarWalkAnimKey,
  isTextInputFocused,
} from './avatarAnimations.js';

const TARGET_ARRIVAL_PX = 2;
const BLOCKED_EPSILON_PX = 0.08;
const MOVE_EMIT_INTERVAL_MS = 66; // ~15 Hz

export interface PlayerMoveSnapshot {
  x: number;
  y: number;
  direction: Direction;
  isMoving: boolean;
}

export interface PlayerAvatarOptions {
  skin?: AvatarSkinId;
  worldBounds?: Rect;
  onMoveEmit?: (snapshot: PlayerMoveSnapshot) => void;
}

interface MovementKeys {
  up: Phaser.Input.Keyboard.Key;
  down: Phaser.Input.Keyboard.Key;
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  W: Phaser.Input.Keyboard.Key;
  A: Phaser.Input.Keyboard.Key;
  S: Phaser.Input.Keyboard.Key;
  D: Phaser.Input.Keyboard.Key;
}

export class PlayerAvatar extends Phaser.GameObjects.Sprite {
  private worldX: number;
  private worldY: number;
  private direction: Direction = 'down';
  private skin: AvatarSkinId;
  private walkTarget: Phaser.Math.Vector2 | null = null;
  private solidRects: readonly Rect[];
  private readonly worldBounds: Rect;
  private readonly keys: MovementKeys | null;
  private readonly targetMarker: Phaser.GameObjects.Graphics;
  private readonly speechBubble: SpeechBubble;
  private readonly emoteBadge: EmoteBadge;
  private readonly onMoveEmit?: (snapshot: PlayerMoveSnapshot) => void;
  private markerPulseMs = 0;
  private moveEmitElapsedMs = 0;
  private wasMovingLastFrame = false;
  private isSitting = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    solidRects: readonly Rect[],
    options: PlayerAvatarOptions = {},
  ) {
    const initialSkin = options.skin ?? 'indigo';
    super(scene, Math.round(x), Math.round(y), getAvatarTextureKey(initialSkin), 0);

    this.worldX = x;
    this.worldY = y;
    this.skin = initialSkin;
    this.solidRects = solidRects;
    this.worldBounds = options.worldBounds ?? BLOCK0_LAYOUT.worldBounds;
    this.onMoveEmit = options.onMoveEmit;

    // Regra Phaser 4: Game Object customizado precisa registrar-se na Scene para preUpdate/animações.
    scene.add.existing(this);

    this.setOrigin(0.5, 1);
    this.setVertexRoundMode('fullAuto');
    this.setDepth(computeYSortDepth(this.worldY));

    ensureAvatarSkinAnimations(scene, this.skin);

    // enableCapture=false para nunca impedir digitação no chat ou em modais HTML
    if (scene.input.keyboard) {
      const kb = scene.input.keyboard;
      const KC = Phaser.Input.Keyboard.KeyCodes;
      this.keys = {
        up: kb.addKey(KC.UP, false),
        down: kb.addKey(KC.DOWN, false),
        left: kb.addKey(KC.LEFT, false),
        right: kb.addKey(KC.RIGHT, false),
        W: kb.addKey(KC.W, false),
        A: kb.addKey(KC.A, false),
        S: kb.addKey(KC.S, false),
        D: kb.addKey(KC.D, false),
      };
    } else {
      this.keys = null;
    }

    this.targetMarker = scene.add.graphics();
    this.targetMarker.setDepth(DEPTH_DECAL + 2);
    this.targetMarker.setVisible(false);

    this.speechBubble = new SpeechBubble(scene, this.worldX, this.worldY);
    this.speechBubble.follow(this.worldX, this.worldY);

    this.emoteBadge = new EmoteBadge(scene, this.worldX, this.worldY);
    this.emoteBadge.follow(this.worldX, this.worldY);
  }

  public getWorldPosition(): Point {
    return { x: Math.round(this.worldX), y: Math.round(this.worldY) };
  }

  public getDirection(): Direction {
    return this.direction;
  }

  public setSolidRects(rects: readonly Rect[]): void {
    this.solidRects = rects;
  }

  public setSkin(skin: AvatarSkinId): void {
    if (skin === this.skin) {
      return;
    }
    this.skin = skin;
    ensureAvatarSkinAnimations(this.scene, this.skin);
    const playing = this.anims.isPlaying;
    this.setTexture(getAvatarTextureKey(this.skin), getAvatarIdleFrame(this.direction));
    if (playing) {
      this.play(getAvatarWalkAnimKey(this.skin, this.direction), true);
    }
  }

  public setPositionImmediate(x: number, y: number, direction?: Direction): void {
    const clamped = clampPositionToBounds({ x, y }, this.worldBounds, PLAYER_HITBOX);
    this.worldX = clamped.x;
    this.worldY = clamped.y;
    if (direction) {
      this.direction = direction;
    }
    this.clearWalkTarget();
    this.setPosition(Math.round(this.worldX), Math.round(this.worldY));
    this.setDepth(computeYSortDepth(this.worldY));
    this.speechBubble.follow(this.worldX, this.worldY);
  }

  public showSpeechBubble(text: string): void {
    this.speechBubble.show(text);
  }

  public playEmote(emote: EmoteKind, active: boolean): void {
    if (emote === 'sit') {
      this.isSitting = active;
      this.setScale(1, active ? 0.86 : 1);
    } else if (active && this.isSitting) {
      this.isSitting = false;
      this.setScale(1, 1);
    }
    this.emoteBadge.show(emote, active);
  }

  public setWalkTarget(targetX: number, targetY: number): void {
    const clamped = clampPositionToBounds(
      { x: targetX, y: targetY },
      this.worldBounds,
      PLAYER_HITBOX,
    );
    this.walkTarget = new Phaser.Math.Vector2(Math.round(clamped.x), Math.round(clamped.y));
    this.markerPulseMs = 0;
    this.drawTargetMarker();
  }

  public clearWalkTarget(): void {
    this.walkTarget = null;
    this.targetMarker.setVisible(false);
  }

  public updateMovement(deltaMs: number): void {
    const dtSeconds = Math.min(deltaMs, 50) / 1000;
    if (dtSeconds <= 0) {
      return;
    }

    const kbInput = isTextInputFocused() ? { x: 0, y: 0 } : this.readKeyboardVector();
    let desiredDx = 0;
    let desiredDy = 0;

    if (kbInput.x !== 0 || kbInput.y !== 0) {
      if (this.walkTarget) {
        this.clearWalkTarget();
      }
      const len = Math.hypot(kbInput.x, kbInput.y);
      desiredDx = (kbInput.x / len) * PLAYER_SPEED_PX * dtSeconds;
      desiredDy = (kbInput.y / len) * PLAYER_SPEED_PX * dtSeconds;
    } else if (this.walkTarget) {
      const toX = this.walkTarget.x - this.worldX;
      const toY = this.walkTarget.y - this.worldY;
      const dist = Math.hypot(toX, toY);

      if (dist <= TARGET_ARRIVAL_PX) {
        this.clearWalkTarget();
      } else {
        const step = Math.min(dist, PLAYER_SPEED_PX * dtSeconds);
        desiredDx = (toX / dist) * step;
        desiredDy = (toY / dist) * step;
      }
    }

    const prevX = this.worldX;
    const prevY = this.worldY;

    if (desiredDx !== 0 || desiredDy !== 0) {
      const resolved = resolveMovementCollision(
        { x: this.worldX, y: this.worldY },
        { x: this.worldX + desiredDx, y: this.worldY + desiredDy },
        this.solidRects,
        this.worldBounds,
        PLAYER_HITBOX,
      );

      this.worldX = resolved.x;
      this.worldY = resolved.y;
    }

    const movedDx = this.worldX - prevX;
    const movedDy = this.worldY - prevY;
    const movedDistance = Math.hypot(movedDx, movedDy);

    if (this.walkTarget) {
      if (movedDistance < BLOCKED_EPSILON_PX) {
        this.clearWalkTarget();
      } else {
        this.markerPulseMs += deltaMs;
        this.drawTargetMarker();
      }
    }

    const isMovingNow = movedDistance > 0.01;
    if (isMovingNow) {
      if (this.isSitting) {
        this.isSitting = false;
        this.setScale(1, 1);
        this.emoteBadge.hide();
      }
      this.direction = computeMovementDirection(movedDx, movedDy, this.direction);
      this.play(getAvatarWalkAnimKey(this.skin, this.direction), true);
    } else {
      if (desiredDx !== 0 || desiredDy !== 0) {
        this.direction = computeMovementDirection(desiredDx, desiredDy, this.direction);
      }
      if (this.anims.isPlaying) {
        this.stop();
      }
      this.setFrame(getAvatarIdleFrame(this.direction));
    }

    const renderY = Math.round(this.worldY) + (this.isSitting ? 2 : 0);
    this.setPosition(Math.round(this.worldX), renderY);
    this.setDepth(computeYSortDepth(this.worldY));
    this.speechBubble.follow(this.worldX, this.worldY);
    this.speechBubble.tick(deltaMs);
    this.emoteBadge.follow(this.worldX, this.worldY);
    this.emoteBadge.tick(deltaMs);

    if (this.onMoveEmit) {
      this.moveEmitElapsedMs += deltaMs;
      if (isMovingNow && this.moveEmitElapsedMs >= MOVE_EMIT_INTERVAL_MS) {
        this.moveEmitElapsedMs = 0;
        this.onMoveEmit({
          x: Math.round(this.worldX),
          y: Math.round(this.worldY),
          direction: this.direction,
          isMoving: true,
        });
      } else if (!isMovingNow && this.wasMovingLastFrame) {
        this.moveEmitElapsedMs = 0;
        this.onMoveEmit({
          x: Math.round(this.worldX),
          y: Math.round(this.worldY),
          direction: this.direction,
          isMoving: false,
        });
      }
    }

    this.wasMovingLastFrame = isMovingNow;
  }

  private readKeyboardVector(): Point {
    if (!this.keys) {
      return { x: 0, y: 0 };
    }
    const left = this.keys.left.isDown || this.keys.A.isDown;
    const right = this.keys.right.isDown || this.keys.D.isDown;
    const up = this.keys.up.isDown || this.keys.W.isDown;
    const down = this.keys.down.isDown || this.keys.S.isDown;

    return {
      x: (right ? 1 : 0) - (left ? 1 : 0),
      y: (down ? 1 : 0) - (up ? 1 : 0),
    };
  }

  private drawTargetMarker(): void {
    if (!this.walkTarget) {
      this.targetMarker.setVisible(false);
      return;
    }

    const pulse = (Math.sin(this.markerPulseMs * 0.01) + 1) * 0.5;
    const half = Math.round(5 + pulse * 2);
    const tx = Math.round(this.walkTarget.x);
    const ty = Math.round(this.walkTarget.y);

    this.targetMarker.clear();
    this.targetMarker.setVisible(true);
    this.targetMarker.lineStyle(1, 0x38bdf8, 0.9);
    this.targetMarker.strokeRect(tx - half, ty - Math.round(half * 0.6), half * 2, half * 1.2);
    this.targetMarker.fillStyle(0xe0f2fe, 0.95);
    this.targetMarker.fillRect(tx - 1, ty - 1, 2, 2);
  }

  public override destroy(fromScene?: boolean): void {
    this.targetMarker.destroy();
    this.speechBubble.destroy(true);
    this.emoteBadge.destroy();
    super.destroy(fromScene);
  }
}
