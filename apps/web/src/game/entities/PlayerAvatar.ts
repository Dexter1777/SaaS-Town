import {
  BLOCK0_LAYOUT,
  clampPositionToBounds,
  type Direction,
  PLAYER_HITBOX,
  PLAYER_SPEED_PX,
  type Point,
  type Rect,
  resolveMovementCollision,
} from '@saas-town/shared';
import Phaser from 'phaser';
import { AVATAR_SHEET_META } from '../assets/assetManifest.js';
import { computeMovementDirection, computeYSortDepth, DEPTH_DECAL } from '../map/renderMath.js';

const WALK_ANIM_PREFIX = 'avatar-walk-';
const DIRECTIONS: readonly Direction[] = ['down', 'up', 'left', 'right'];
const TARGET_ARRIVAL_PX = 2;
const BLOCKED_EPSILON_PX = 0.08;

interface WasdKeys {
  W: Phaser.Input.Keyboard.Key;
  A: Phaser.Input.Keyboard.Key;
  S: Phaser.Input.Keyboard.Key;
  D: Phaser.Input.Keyboard.Key;
}

export class PlayerAvatar extends Phaser.GameObjects.Sprite {
  private worldX: number;
  private worldY: number;
  private direction: Direction = 'down';
  private walkTarget: Phaser.Math.Vector2 | null = null;
  private readonly solidRects: readonly Rect[];
  private readonly cursors: Phaser.Types.Input.Keyboard.CursorKeys | null;
  private readonly wasd: WasdKeys | null;
  private readonly targetMarker: Phaser.GameObjects.Graphics;
  private markerPulseMs = 0;

  constructor(scene: Phaser.Scene, x: number, y: number, solidRects: readonly Rect[]) {
    super(scene, Math.round(x), Math.round(y), AVATAR_SHEET_META.key, 0);

    this.worldX = x;
    this.worldY = y;
    this.solidRects = solidRects;

    // Regra Phaser 4: Game Object customizado precisa registrar-se na Scene para preUpdate/animações.
    scene.add.existing(this);

    this.setOrigin(0.5, 1);
    this.setVertexRoundMode('fullAuto');
    this.setDepth(computeYSortDepth(this.worldY));

    PlayerAvatar.ensureAnimations(scene);

    if (scene.input.keyboard) {
      this.cursors = scene.input.keyboard.createCursorKeys();
      this.wasd = {
        W: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
    } else {
      this.cursors = null;
      this.wasd = null;
    }

    this.targetMarker = scene.add.graphics();
    this.targetMarker.setDepth(DEPTH_DECAL + 2);
    this.targetMarker.setVisible(false);
  }

  private static ensureAnimations(scene: Phaser.Scene): void {
    for (const dir of DIRECTIONS) {
      const animKey = `${WALK_ANIM_PREFIX}${dir}`;
      if (scene.anims.exists(animKey)) {
        continue;
      }

      const animSpec = AVATAR_SHEET_META.animations[dir];
      scene.anims.create({
        key: animKey,
        frames: scene.anims.generateFrameNumbers(AVATAR_SHEET_META.key, {
          frames: [...animSpec.walkFrames],
        }),
        frameRate: 8,
        repeat: -1,
      });
    }
  }

  public getWorldPosition(): Point {
    return { x: Math.round(this.worldX), y: Math.round(this.worldY) };
  }

  public getDirection(): Direction {
    return this.direction;
  }

  public setWalkTarget(targetX: number, targetY: number): void {
    const clamped = clampPositionToBounds(
      { x: targetX, y: targetY },
      BLOCK0_LAYOUT.worldBounds,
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

    const kbInput = this.readKeyboardVector();
    let desiredDx = 0;
    let desiredDy = 0;

    if (kbInput.x !== 0 || kbInput.y !== 0) {
      // Teclado tem prioridade imediata e cancela clique/toque para andar.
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
        BLOCK0_LAYOUT.worldBounds,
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
        // Parar de forma limpa se bloqueado por um colisor
        this.clearWalkTarget();
      } else {
        this.markerPulseMs += deltaMs;
        this.drawTargetMarker();
      }
    }

    if (movedDistance > 0.01) {
      this.direction = computeMovementDirection(movedDx, movedDy, this.direction);
      this.play(`${WALK_ANIM_PREFIX}${this.direction}`, true);
    } else {
      if (desiredDx !== 0 || desiredDy !== 0) {
        this.direction = computeMovementDirection(desiredDx, desiredDy, this.direction);
      }
      if (this.anims.isPlaying) {
        this.stop();
      }
      this.setFrame(AVATAR_SHEET_META.animations[this.direction].idleFrame);
    }

    this.setPosition(Math.round(this.worldX), Math.round(this.worldY));
    this.setDepth(computeYSortDepth(this.worldY));
  }

  private readKeyboardVector(): Point {
    const left = Boolean(this.cursors?.left.isDown || this.wasd?.A.isDown);
    const right = Boolean(this.cursors?.right.isDown || this.wasd?.D.isDown);
    const up = Boolean(this.cursors?.up.isDown || this.wasd?.W.isDown);
    const down = Boolean(this.cursors?.down.isDown || this.wasd?.S.isDown);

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
    super.destroy(fromScene);
  }
}
