import { EMOTE_DURATION_MS, EMOTE_ICONS, type EmoteKind } from '@saas-town/shared';
import type Phaser from 'phaser';
import { DEPTH_OVERHEAD } from '../map/renderMath.js';

/**
 * Badge discreto de emote sobre o avatar (`👋`, `👏` por 2,5s; `🪑` persistente enquanto sentado).
 */
export class EmoteBadge {
  private readonly container: Phaser.GameObjects.Container;
  private readonly label: Phaser.GameObjects.Text;
  private remainingMs = 0;
  private persistent = false;
  private activeEmote: EmoteKind | null = null;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    const bg = scene.add.graphics();
    bg.fillStyle(0x0f172a, 0.9);
    bg.fillRoundedRect(-10, -8, 20, 16, 4);
    bg.lineStyle(1, 0x38bdf8, 0.85);
    bg.strokeRoundedRect(-9.5, -7.5, 19, 15, 4);

    this.label = scene.add
      .text(0, 0, '', {
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        fontSize: '9px',
        align: 'center',
        resolution: 4,
      })
      .setOrigin(0.5, 0.5);

    this.container = scene.add.container(Math.round(x), Math.round(y - 36), [bg, this.label]);
    this.container.setDepth(DEPTH_OVERHEAD + 95);
    this.container.setVisible(false);
  }

  public show(emote: EmoteKind, active: boolean): void {
    if (!active) {
      if (this.activeEmote === emote) {
        this.hide();
      }
      return;
    }

    this.activeEmote = emote;
    this.label.setText(EMOTE_ICONS[emote]);
    this.container.setVisible(true);

    const duration = EMOTE_DURATION_MS[emote];
    if (duration <= 0) {
      this.persistent = true;
      this.remainingMs = 0;
    } else {
      this.persistent = false;
      this.remainingMs = duration;
    }
  }

  public hide(): void {
    this.activeEmote = null;
    this.persistent = false;
    this.remainingMs = 0;
    this.container.setVisible(false);
  }

  public follow(x: number, y: number): void {
    this.container.setPosition(Math.round(x), Math.round(y - 36));
  }

  public tick(deltaMs: number): void {
    if (!this.container.visible || this.persistent) {
      return;
    }
    this.remainingMs -= deltaMs;
    if (this.remainingMs <= 0) {
      this.hide();
    }
  }

  public destroy(): void {
    this.container.destroy(true);
  }
}
