import { describe, expect, it } from 'vitest';
import {
  computeIntegerZoom,
  computeMovementDirection,
  computeYSortDepth,
  DEPTH_GROUND,
  DEPTH_OVERHEAD,
} from '../map/renderMath.js';

describe('renderMath', () => {
  describe('computeIntegerZoom', () => {
    it('sempre retorna inteiros >= 1 em viewports desktop, laptop, Retina e mobile estreito', () => {
      const viewports: Array<[number, number]> = [
        [2560, 1440], // Retina / QHD
        [1920, 1080], // Full HD desktop
        [1440, 900], // Laptop 14-15"
        [1280, 720], // HD desktop/laptop
        [1024, 768], // Tablet / 4:3
        [800, 600], // Janela compacta
        [430, 932], // Mobile grande
        [390, 844], // iPhone padrão
        [320, 568], // Mobile estreito
        [240, 320], // Viewport muito estreita
      ];

      for (const [width, height] of viewports) {
        const zoom = computeIntegerZoom(width, height);
        expect(Number.isInteger(zoom)).toBe(true);
        expect(zoom).toBeGreaterThanOrEqual(1);
      }
    });

    it('calcula fatores inteiros esperados para resoluções comuns', () => {
      expect(computeIntegerZoom(1920, 1080)).toBe(4);
      expect(computeIntegerZoom(1280, 720)).toBe(3);
      expect(computeIntegerZoom(1024, 768)).toBe(2);
      expect(computeIntegerZoom(360, 640)).toBe(1);
    });

    it('trata dimensões inválidas retornando 1', () => {
      expect(computeIntegerZoom(0, 720)).toBe(1);
      expect(computeIntegerZoom(-100, 500)).toBe(1);
      expect(computeIntegerZoom(Number.NaN, 720)).toBe(1);
      expect(computeIntegerZoom(1280, 720, 0, 240)).toBe(1);
    });
  });

  describe('computeYSortDepth', () => {
    it('ordena avatar ao norte de um poste atrás e ao sul na frente, dentro dos limites de camada', () => {
      const streetlampFootY = 246;
      const avatarNorthY = 230;
      const avatarSouthY = 264;

      const lampDepth = computeYSortDepth(streetlampFootY);
      const northDepth = computeYSortDepth(avatarNorthY);
      const southDepth = computeYSortDepth(avatarSouthY);

      expect(northDepth).toBeLessThan(lampDepth);
      expect(southDepth).toBeGreaterThan(lampDepth);

      for (const depth of [northDepth, lampDepth, southDepth]) {
        expect(depth).toBeGreaterThan(DEPTH_GROUND);
        expect(depth).toBeLessThan(DEPTH_OVERHEAD);
      }
    });

    it('mantém monotonicidade para valores crescentes de footY', () => {
      const ys = [0, 64, 160, 208, 246, 314, 400, 480];
      for (let i = 1; i < ys.length; i += 1) {
        const prev = ys[i - 1];
        const curr = ys[i];
        if (prev === undefined || curr === undefined) {
          throw new Error('Índice inesperado');
        }
        expect(computeYSortDepth(curr)).toBeGreaterThan(computeYSortDepth(prev));
      }
    });
  });

  describe('computeMovementDirection', () => {
    it('seleciona direção cardinal dominante e preserva fallback quando parado', () => {
      expect(computeMovementDirection(0, 0, 'up')).toBe('up');
      expect(computeMovementDirection(-4, 0, 'down')).toBe('left');
      expect(computeMovementDirection(4, 0, 'down')).toBe('right');
      expect(computeMovementDirection(0, -3, 'left')).toBe('up');
      expect(computeMovementDirection(0, 3, 'left')).toBe('down');
      expect(computeMovementDirection(5, 2, 'down')).toBe('right');
      expect(computeMovementDirection(-2, -6, 'right')).toBe('up');
    });
  });
});
