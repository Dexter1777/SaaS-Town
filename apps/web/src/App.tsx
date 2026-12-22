import { type HealthResponse, STREET_1_NAME, TILE_SIZE } from '@saas-town/shared';
import { useEffect, useRef } from 'react';
import { createSaaSTownGame } from './game/config.js';
import { useHudStore } from './store/useHudStore.js';

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const fps = useHudStore((state) => state.fps);
  const zoom = useHudStore((state) => state.zoom);
  const playerPos = useHudStore((state) => state.playerPos);
  const serverHealth = useHudStore((state) => state.serverHealth);
  const serverStatus = useHudStore((state) => state.serverStatus);
  const nearbyLabel = useHudStore((state) => state.nearbyLabel);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const { cleanup } = createSaaSTownGame(container);
    return () => {
      cleanup();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const store = useHudStore.getState();
    store.setServerLoading();

    fetch('/api/health', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = (await response.json()) as HealthResponse;
        useHudStore.getState().setServerHealth(data);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        useHudStore.getState().setServerOffline();
      });

    return () => {
      controller.abort();
    };
  }, []);

  const tileX = Math.floor(playerPos.x / TILE_SIZE);
  const tileY = Math.floor(playerPos.y / TILE_SIZE);

  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-[#1e2430] select-none"
      aria-label="Mapa interativo SaaS Town"
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* HUD mínimo pt-BR (pointer-events-none para manter cliques livres no canvas) */}
      <div className="pointer-events-none fixed inset-0 flex flex-col justify-between p-3 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          {/* Pill superior esquerda: título + saúde do servidor */}
          <div className="flex flex-wrap items-center gap-2 rounded-full border border-slate-700/80 bg-slate-950/80 px-3.5 py-1.5 text-xs text-slate-100 shadow-lg backdrop-blur-sm">
            <span className="font-semibold tracking-tight text-white">
              SaaS Town · Fase 0 (Rua {STREET_1_NAME})
            </span>
            <span className="text-slate-600">|</span>
            {serverStatus === 'online' && serverHealth ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Servidor online · {serverHealth.stores.demo} lojas demo
              </span>
            ) : serverStatus === 'loading' ? (
              <span className="inline-flex items-center gap-1.5 text-amber-300">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                Conectando...
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-rose-300">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                Offline
              </span>
            )}
          </div>

          {/* Pill superior direita: FPS + Zoom inteiro + Tile do avatar */}
          <div className="flex items-center gap-2.5 rounded-full border border-slate-700/80 bg-slate-950/80 px-3 py-1.5 font-mono text-xs text-slate-200 shadow-lg backdrop-blur-sm">
            <span>FPS {fps}</span>
            <span className="text-slate-600">·</span>
            <span>Zoom {zoom}x</span>
            <span className="text-slate-600">·</span>
            <span>
              Tile ({tileX}, {tileY})
            </span>
          </div>
        </div>

        {/* Barra inferior central: proximidade + dica de controles */}
        <div className="flex flex-col items-center gap-2">
          {nearbyLabel ? (
            <div className="rounded-full border border-sky-400/50 bg-slate-950/90 px-3.5 py-1 text-xs font-medium text-sky-200 shadow-md backdrop-blur-sm">
              {nearbyLabel}
            </div>
          ) : null}

          <div className="rounded-full border border-slate-700/75 bg-slate-950/75 px-4 py-1.5 text-xs text-slate-300 shadow-md backdrop-blur-sm">
            WASD / Setas ou clique/toque para andar
          </div>
        </div>
      </div>
    </main>
  );
}
