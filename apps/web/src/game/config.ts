import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene.js';
import { StoreInteriorScene } from './scenes/StoreInteriorScene.js';
import { StreetProtoScene } from './scenes/StreetProtoScene.js';

export interface SaaSTownGameHandle {
  game: Phaser.Game;
  cleanup: () => void;
}

export interface CreateGameOptions {
  initialStoreSlug?: string | null;
}

function readContainerSize(parent: HTMLElement): { width: number; height: number } {
  const width = Math.max(320, Math.floor(parent.clientWidth || window.innerWidth));
  const height = Math.max(240, Math.floor(parent.clientHeight || window.innerHeight));
  return { width, height };
}

/**
 * Inicializa a instância do Phaser 4.3.0 com pixel art nítida, `Phaser.Scale.NONE`
 * e resize sincronizado ao container (zoom inteiro controlado nas cenas via `computeIntegerZoom`).
 */
export function createSaaSTownGame(
  parent: HTMLElement,
  options: CreateGameOptions = {},
): SaaSTownGameHandle {
  // Garante zero canvases residuais antes de montar (ex.: React StrictMode / HMR)
  parent.replaceChildren();

  const initial = readContainerSize(parent);

  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent,
    width: initial.width,
    height: initial.height,
    backgroundColor: '#1e2430',
    pixelArt: true,
    antialias: false,
    roundPixels: true,
    scale: {
      mode: Phaser.Scale.NONE,
      width: initial.width,
      height: initial.height,
    },
    callbacks: {
      preBoot: (bootGame) => {
        bootGame.registry.set('initialStoreSlug', options.initialStoreSlug ?? null);
      },
    },
    scene: [BootScene, StreetProtoScene, StoreInteriorScene],
    banner: false,
  };

  const game = new Phaser.Game(config);

  let lastWidth = initial.width;
  let lastHeight = initial.height;
  let destroyed = false;

  const syncViewportSize = (): void => {
    if (destroyed) {
      return;
    }
    const next = readContainerSize(parent);
    if (next.width === lastWidth && next.height === lastHeight) {
      return;
    }
    lastWidth = next.width;
    lastHeight = next.height;
    game.scale.resize(next.width, next.height);
  };

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      syncViewportSize();
    });
    resizeObserver.observe(parent);
  }
  window.addEventListener('resize', syncViewportSize);

  const cleanup = (): void => {
    if (destroyed) {
      return;
    }
    destroyed = true;
    resizeObserver?.disconnect();
    window.removeEventListener('resize', syncViewportSize);
    // Passa noReturn=false para permitir remontagem limpa no React 19 StrictMode
    game.destroy(true, false);
  };

  return { game, cleanup };
}
