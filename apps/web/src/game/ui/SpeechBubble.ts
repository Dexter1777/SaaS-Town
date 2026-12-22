import {
  CHAT_BUBBLE_DURATION_MS,
  CHAT_BUBBLE_MAX_LENGTH,
  truncateBubbleText,
} from '@saas-town/shared';
import Phaser from 'phaser';
import { DEPTH_OVERHEAD } from '../map/renderMath.js';

const FADE_WINDOW_MS = 450;
const MAX_BUBBLE_WIDTH = 128;
const PADDING_X = 6;
const PADDING_Y = 4;
const TAIL_HEIGHT = 4;

/**
 * Balão de fala pixel-clean ancorado acima da cabeça de um avatar.
 * Mantém-se em `DEPTH_OVERHEAD + 200` e desaparece suavemente após `CHAT_BUBBLE_DURATION_MS`.
 */
export class SpeechBubble extends Phaser.GameObjects.Container {
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private remainingMs = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, Math.round(x), Math.round(y));

    this.bg = scene.add.graphics();
    this.label = scene.add
      .text(0, 0, '', {
        fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif',
        fontSize: '7px',
        fontStyle: '600',
        color: '#0f172a',
        align: 'center',
        wordWrap: { width: MAX_BUBBLE_WIDTH - PADDING_X * 2, useAdvancedWrap: true },
        resolution: 4,
      })
      .setOrigin(0.5, 0.5);

    this.add([this.bg, this.label]);
    this.setDepth(DEPTH_OVERHEAD + 200);
    this.setVisible(false);

    scene.add.existing(this);
  }

  public show(rawText: string, durationMs = CHAT_BUBBLE_DURATION_MS): void {
    const text = truncateBubbleText(rawText, CHAT_BUBBLE_MAX_LENGTH);
    if (!text) {
      return;
    }

    this.label.setText(text);
    const bounds = this.label.getBounds();
    const boxWidth = Math.max(
      26,
      Math.min(MAX_BUBBLE_WIDTH, Math.ceil(bounds.width) + PADDING_X * 2),
    );
    const boxHeight = Math.max(14, Math.ceil(bounds.height) + PADDING_Y * 2);

    const left = -Math.round(boxWidth / 2);
    const top = -(boxHeight + TAIL_HEIGHT);

    this.bg.clear();
    this.bg.fillStyle(0xffffff, 0.96);
    this.bg.fillRoundedRect(left, top, boxWidth, boxHeight, 4);
    this.bg.lineStyle(1, 0x334155, 0.9);
    this.bg.strokeRoundedRect(left + 0.5, top + 0.5, boxWidth - 1, boxHeight - 1, 4);

    // Pontinha apontando para o avatar
    this.bg.fillStyle(0xffffff, 0.96);
    this.bg.fillTriangle(-3, -TAIL_HEIGHT - 1, 3, -TAIL_HEIGHT - 1, 0, 0);
    this.bg.lineStyle(1, 0x334155, 0.9);
    this.bg.lineBetween(-3, -TAIL_HEIGHT, 0, 0);
    this.bg.lineBetween(3, -TAIL_HEIGHT, 0, 0);

    this.label.setPosition(0, top + Math.round(boxHeight / 2));

    this.remainingMs = durationMs;
    this.setAlpha(1);
    this.setVisible(true);
  }

  public hide(): void {
    this.remainingMs = 0;
    this.setVisible(false);
  }

  public follow(footX: number, footY: number): void {
    this.setPosition(Math.round(footX), Math.round(footY - 35));
  }

  public tick(deltaMs: number): void {
    if (!this.visible || this.remainingMs <= 0) {
      return;
    }

    this.remainingMs -= deltaMs;
    if (this.remainingMs <= 0) {
      this.hide();
      return;
    }

    if (this.remainingMs < FADE_WINDOW_MS) {
      this.setAlpha(Math.max(0, this.remainingMs / FADE_WINDOW_MS));
    }
  }
}
