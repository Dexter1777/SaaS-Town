import type {
  AvatarSkinId,
  CommunityTopic,
  Direction,
  EmoteKind,
  PlayerSnapshot,
} from '@saas-town/shared';
import Phaser from 'phaser';
import { useChatStore } from '../../store/useChatStore.js';
import { computeYSortDepth, DEPTH_GROUND, DEPTH_OVERHEAD } from '../map/renderMath.js';
import { EmoteBadge } from '../ui/EmoteBadge.js';
import { SpeechBubble } from '../ui/SpeechBubble.js';
import {
  ensureAvatarSkinAnimations,
  getAvatarIdleFrame,
  getAvatarTextureKey,
  getAvatarWalkAnimKey,
} from './avatarAnimations.js';

/**
 * Avatar remoto multiplayer renderizado com interpolação suave (`lerp`),
 * animação nas 4 direções, pill de nome + intenção, balão de fala e menu de ações ao clicar.
 */
export class RemoteAvatar extends Phaser.GameObjects.Sprite {
  public readonly actorKey: string;
  private displayName: string;
  private skin: AvatarSkinId;
  private intentTag: string;
  private currentX: number;
  private currentY: number;
  private targetX: number;
  private targetY: number;
  private direction: Direction;
  private movingHint: boolean;
  private offerTopics: CommunityTopic[];
  private needTopics: CommunityTopic[];
  private helpfulRepliesCount: number;
  private isHost: boolean;
  private isSitting = false;
  private isHighlighted = false;

  private readonly highlightHalo: Phaser.GameObjects.Graphics;
  private readonly badgeContainer: Phaser.GameObjects.Container;
  private readonly badgeBg: Phaser.GameObjects.Graphics;
  private readonly nameLabel: Phaser.GameObjects.Text;
  private readonly speechBubble: SpeechBubble;
  private readonly emoteBadge: EmoteBadge;

  constructor(scene: Phaser.Scene, snapshot: PlayerSnapshot) {
    const textureKey = getAvatarTextureKey(snapshot.skin);
    super(
      scene,
      Math.round(snapshot.x),
      Math.round(snapshot.y),
      textureKey,
      getAvatarIdleFrame(snapshot.direction),
    );

    this.actorKey = snapshot.actorKey;
    this.displayName = snapshot.displayName;
    this.skin = snapshot.skin;
    this.intentTag = snapshot.intentTag;
    this.currentX = snapshot.x;
    this.currentY = snapshot.y;
    this.targetX = snapshot.x;
    this.targetY = snapshot.y;
    this.direction = snapshot.direction;
    this.movingHint = snapshot.isMoving;
    this.offerTopics = snapshot.offerTopics ?? [];
    this.needTopics = snapshot.needTopics ?? [];
    this.helpfulRepliesCount = snapshot.helpfulRepliesCount ?? 0;
    this.isHost = Boolean(snapshot.isHost);
    this.isSitting = snapshot.activeEmote === 'sit';

    scene.add.existing(this);
    ensureAvatarSkinAnimations(scene, this.skin);

    this.highlightHalo = scene.add.graphics();
    this.highlightHalo.setDepth(DEPTH_GROUND + 6);
    this.highlightHalo.setPosition(Math.round(this.currentX), Math.round(this.currentY));
    this.highlightHalo.setVisible(false);
    this.drawHighlightHalo();

    this.setOrigin(0.5, 1);
    this.setVertexRoundMode('fullAuto');
    this.setDepth(computeYSortDepth(this.currentY));
    this.setInteractive({ useHandCursor: true });

    this.on(
      Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
      (
        _pointer: Phaser.Input.Pointer,
        _localX: number,
        _localY: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        event.stopPropagation();
        useChatStore.getState().openPlayerMenu({
          type: 'user',
          actorKey: this.actorKey,
          displayName: this.displayName,
          skin: this.skin,
          offerTopics: this.offerTopics,
          needTopics: this.needTopics,
          helpfulRepliesCount: this.helpfulRepliesCount,
          isHost: this.isHost,
        });
      },
    );

    this.badgeBg = scene.add.graphics();
    this.nameLabel = scene.add
      .text(0, 0, '', {
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        fontSize: '6px',
        fontStyle: '600',
        color: '#f8fafc',
        align: 'center',
        resolution: 4,
      })
      .setOrigin(0.5, 0.5);

    this.badgeContainer = scene.add.container(
      Math.round(this.currentX),
      Math.round(this.currentY + 6),
      [this.badgeBg, this.nameLabel],
    );
    this.badgeContainer.setDepth(DEPTH_OVERHEAD + 80);
    this.refreshBadge();

    this.speechBubble = new SpeechBubble(scene, this.currentX, this.currentY);
    this.speechBubble.follow(this.currentX, this.currentY);

    this.emoteBadge = new EmoteBadge(scene, this.currentX, this.currentY);
    this.emoteBadge.follow(this.currentX, this.currentY);
    if (this.isSitting) {
      this.setScale(1, 0.86);
      this.emoteBadge.show('sit', true);
    }
  }

  public updateTarget(x: number, y: number, direction: Direction, isMoving: boolean): void {
    this.targetX = x;
    this.targetY = y;
    this.direction = direction;
    this.movingHint = isMoving;
  }

  public updateProfile(
    displayName: string,
    skin: AvatarSkinId,
    intentTag: string,
    community?: {
      offerTopics?: CommunityTopic[];
      needTopics?: CommunityTopic[];
      helpfulRepliesCount?: number;
      isHost?: boolean;
    },
  ): void {
    this.displayName = displayName;
    this.intentTag = intentTag;
    if (community?.offerTopics !== undefined) {
      this.offerTopics = community.offerTopics;
    }
    if (community?.needTopics !== undefined) {
      this.needTopics = community.needTopics;
    }
    if (community?.helpfulRepliesCount !== undefined) {
      this.helpfulRepliesCount = community.helpfulRepliesCount;
    }
    if (community?.isHost !== undefined) {
      this.isHost = community.isHost;
    }

    if (skin !== this.skin) {
      this.skin = skin;
      ensureAvatarSkinAnimations(this.scene, this.skin);
      this.setTexture(getAvatarTextureKey(this.skin), getAvatarIdleFrame(this.direction));
    }

    this.refreshBadge();
  }

  public setHighlighted(highlighted: boolean): void {
    if (this.isHighlighted === highlighted) {
      return;
    }
    this.isHighlighted = highlighted;
    this.highlightHalo.setVisible(highlighted);
  }

  private drawHighlightHalo(): void {
    this.highlightHalo.clear();
    this.highlightHalo.fillStyle(0x10b981, 0.25);
    this.highlightHalo.fillEllipse(0, -1, 22, 10);
    this.highlightHalo.lineStyle(1.5, 0x34d399, 0.95);
    this.highlightHalo.strokeEllipse(0, -1, 22, 10);
  }

  public showSpeechBubble(text: string): void {
    this.speechBubble.show(text);
  }

  public hideSpeechBubble(): void {
    this.speechBubble.hide();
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

  public tick(deltaMs: number): void {
    const dtSeconds = Math.min(deltaMs, 100) / 1000;
    const factor = 1 - Math.exp(-dtSeconds * 14);

    const dx = this.targetX - this.currentX;
    const dy = this.targetY - this.currentY;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.5) {
      this.currentX += dx * factor;
      this.currentY += dy * factor;
    } else {
      this.currentX = this.targetX;
      this.currentY = this.targetY;
    }

    const isAnimating = dist > 1.2 || this.movingHint;
    if (isAnimating) {
      if (this.isSitting) {
        this.isSitting = false;
        this.setScale(1, 1);
        this.emoteBadge.hide();
      }
      this.play(getAvatarWalkAnimKey(this.skin, this.direction), true);
    } else {
      if (this.anims.isPlaying) {
        this.stop();
      }
      this.setFrame(getAvatarIdleFrame(this.direction));
    }

    const rx = Math.round(this.currentX);
    const ry = Math.round(this.currentY);
    this.setPosition(rx, ry + (this.isSitting ? 2 : 0));
    this.setDepth(computeYSortDepth(this.currentY));
    this.highlightHalo.setPosition(rx, ry);
    this.badgeContainer.setPosition(rx, ry + 6);

    this.speechBubble.follow(this.currentX, this.currentY);
    this.speechBubble.tick(deltaMs);
    this.emoteBadge.follow(this.currentX, this.currentY);
    this.emoteBadge.tick(deltaMs);
  }

  private refreshBadge(): void {
    const tagSuffix =
      this.intentTag && this.intentTag.toLowerCase() !== 'visitante' ? ` · ${this.intentTag}` : '';
    const hostPrefix = this.isHost ? '★ ' : '';
    const text = `${hostPrefix}${this.displayName}${tagSuffix}`;
    this.nameLabel.setText(text);

    const bounds = this.nameLabel.getBounds();
    const width = Math.max(24, Math.ceil(bounds.width) + 8);
    const height = Math.max(10, Math.ceil(bounds.height) + 4);

    this.badgeBg.clear();
    this.badgeBg.fillStyle(0x0f172a, 0.82);
    this.badgeBg.fillRoundedRect(-Math.round(width / 2), -Math.round(height / 2), width, height, 3);
    this.badgeBg.lineStyle(1, 0x475569, 0.7);
    this.badgeBg.strokeRoundedRect(
      -Math.round(width / 2) + 0.5,
      -Math.round(height / 2) + 0.5,
      width - 1,
      height - 1,
      3,
    );
  }

  public override destroy(fromScene?: boolean): void {
    this.highlightHalo.destroy();
    this.badgeContainer.destroy(true);
    this.speechBubble.destroy(true);
    this.emoteBadge.destroy();
    super.destroy(fromScene);
  }
}
