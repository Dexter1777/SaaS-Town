import type { Direction } from '@saas-town/shared';

export const DEPTH_GROUND = 0;
export const DEPTH_DECAL = 10;
export const DEPTH_OVERHEAD = 10000;

export const DEFAULT_MIN_VISIBLE_WIDTH = 384;
export const DEFAULT_MIN_VISIBLE_HEIGHT = 240;

/**
 * Calcula o zoom inteiro (>= 1) que garante pixel art nítida sem escala fracionária,
 * preservando ao menos `minVisibleWidth` x `minVisibleHeight` pixels do mundo visíveis.
 */
export function computeIntegerZoom(
  viewportWidth: number,
  viewportHeight: number,
  minVisibleWidth = DEFAULT_MIN_VISIBLE_WIDTH,
  minVisibleHeight = DEFAULT_MIN_VISIBLE_HEIGHT,
): number {
  if (
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    !Number.isFinite(minVisibleWidth) ||
    !Number.isFinite(minVisibleHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0 ||
    minVisibleWidth <= 0 ||
    minVisibleHeight <= 0
  ) {
    return 1;
  }

  const maxZoomX = Math.floor(viewportWidth / minVisibleWidth);
  const maxZoomY = Math.floor(viewportHeight / minVisibleHeight);
  return Math.max(1, Math.min(maxZoomX, maxZoomY));
}

/**
 * Profundidade monotônica baseada na coordenada Y dos pés (origin 0.5, 1),
 * mantendo todas as entidades Y-sorted estritamente entre DEPTH_GROUND e DEPTH_OVERHEAD.
 */
export function computeYSortDepth(footY: number): number {
  const safeY = Number.isFinite(footY) ? Math.round(footY) : 0;
  const clampedY = Math.max(0, Math.min(DEPTH_OVERHEAD - 200, safeY));
  return 100 + clampedY;
}

/**
 * Determina a direção cardinal do avatar a partir do vetor de deslocamento.
 */
export function computeMovementDirection(dx: number, dy: number, fallback: Direction): Direction {
  if (dx === 0 && dy === 0) {
    return fallback;
  }

  if (Math.abs(dx) > Math.abs(dy)) {
    return dx < 0 ? 'left' : 'right';
  }

  return dy < 0 ? 'up' : 'down';
}

/**
 * Converte cor hexadecimal `#rrggbb` para inteiro 24-bit compatível com Phaser 4 `setTint`.
 */
export function hexColorToNumber(hex: string): number {
  const cleaned = hex.trim().replace(/^#/, '');
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isNaN(parsed) ? 0xffffff : parsed;
}
