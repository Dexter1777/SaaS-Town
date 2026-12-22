import { BLOCK0_LAYOUT, STREET_ROOM_ID, TILE_SIZE } from '@saas-town/shared';
import { useEffect, useRef } from 'react';
import { ChatBar } from './components/ChatBar.js';
import { GuestEntryModal } from './components/GuestEntryModal.js';
import { PlayerActionMenu } from './components/PlayerActionMenu.js';
import { StoreKioskModal } from './components/StoreKioskModal.js';
import { AVATAR_SKIN_SHEETS } from './game/assets/assetManifest.js';
import { createSaaSTownGame } from './game/config.js';
import { fetchHealth } from './network/apiClient.js';
import { socketClient } from './network/socketClient.js';
import { StorePublicPage } from './pages/StorePublicPage.js';
import { StoresListPage } from './pages/StoresListPage.js';
import { navigate, useAppRoute } from './router.js';
import { useHudStore } from './store/useHudStore.js';
import { useSessionStore } from './store/useSessionStore.js';

function CityExperience({ initialStoreSlug }: { initialStoreSlug: string | null }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const fps = useHudStore((state) => state.fps);
  const zoom = useHudStore((state) => state.zoom);
  const playerPos = useHudStore((state) => state.playerPos);
  const serverStatus = useHudStore((state) => state.serverStatus);
  const nearbyLabel = useHudStore((state) => state.nearbyLabel);
  const nearbyAction = useHudStore((state) => state.nearbyAction);
  const roomId = useHudStore((state) => state.roomId);

  const displayName = useSessionStore((state) => state.displayName);
  const skin = useSessionStore((state) => state.skin);
  const totalOnline = useSessionStore((state) => state.totalOnline);
  const socketConnected = useSessionStore((state) => state.socketConnected);
  const openProfileModal = useSessionStore((state) => state.openProfileModal);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const matchedLot = initialStoreSlug
      ? BLOCK0_LAYOUT.lots.find(
          (lot) => lot.storeSlug?.toLowerCase() === initialStoreSlug.toLowerCase(),
        )
      : undefined;

    socketClient.connect(matchedLot?.lotIndex ?? null);
    const { cleanup } = createSaaSTownGame(container, { initialStoreSlug });

    return () => {
      cleanup();
      socketClient.disconnect();
    };
  }, [initialStoreSlug]);

  useEffect(() => {
    const controller = new AbortController();
    useHudStore.getState().setServerLoading();

    fetchHealth(controller.signal)
      .then((data) => {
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
  const isInsideStore = roomId !== STREET_ROOM_ID;
  const isOnline = socketConnected || serverStatus === 'online';
  const skinMeta = AVATAR_SKIN_SHEETS[skin];

  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-[#1e2430] select-none"
      aria-label="Mapa interativo SaaS Town"
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* HUD Mobile-First pt-BR (pointer-events-none no container para cliques livres no canvas) */}
      <div className="pointer-events-none fixed inset-0 flex flex-col justify-between p-2.5 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          {/* Topo esquerdo: Marca + Online + Lojas + Sair para a Rua */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-xs text-slate-100 shadow-lg backdrop-blur-sm">
              <span className="font-bold tracking-tight text-white">SaaS Town</span>
              <span className="text-slate-600">·</span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`}
                />
                <span className={isOnline ? 'text-emerald-300' : 'text-amber-300'}>
                  {isOnline ? `${totalOnline} online` : 'Modo local'}
                </span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigate('/lojas')}
              className="rounded-full border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur-sm transition hover:border-sky-400 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              Lojas
            </button>

            {isInsideStore ? (
              <button
                type="button"
                onClick={() => socketClient.requestExitStore()}
                className="rounded-full border border-sky-400/70 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 shadow-lg backdrop-blur-sm transition hover:bg-sky-500/35 focus-visible:outline-2 focus-visible:outline-sky-300"
              >
                ← Sair para a Rua
              </button>
            ) : null}
          </div>

          {/* Topo direito: Perfil clicável + Telemetria (oculta em < 640px) */}
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={openProfileModal}
              className="flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-xs font-medium text-slate-100 shadow-lg backdrop-blur-sm transition hover:border-sky-400 focus-visible:outline-2 focus-visible:outline-sky-400"
              title="Editar nome, cor do avatar e intenção"
            >
              <span
                className="h-2.5 w-2.5 rounded-full border border-white/30"
                style={{ backgroundColor: skinMeta.swatch }}
              />
              <span className="max-w-[110px] truncate">{displayName}</span>
            </button>

            <div className="hidden items-center gap-2 rounded-full border border-slate-700/80 bg-slate-950/80 px-3 py-1.5 font-mono text-xs text-slate-300 shadow-lg backdrop-blur-sm sm:flex">
              <span>FPS {fps}</span>
              <span className="text-slate-600">·</span>
              <span>Zoom {zoom}x</span>
              <span className="text-slate-600">·</span>
              <span>
                Tile ({tileX}, {tileY})
              </span>
            </div>
          </div>
        </div>

        {/* Rodapé: Ação contextual tocável + ChatBar */}
        <div className="flex flex-col items-center gap-2">
          {nearbyAction ? (
            <button
              type="button"
              onClick={() => socketClient.triggerNearbyAction()}
              className="pointer-events-auto rounded-full border border-sky-400/80 bg-sky-500 px-4 py-1.5 text-xs font-bold text-slate-950 shadow-xl transition hover:bg-sky-400 active:scale-95 focus-visible:outline-2 focus-visible:outline-sky-300"
            >
              {nearbyAction.label}
            </button>
          ) : nearbyLabel ? (
            <div className="rounded-full border border-sky-400/40 bg-slate-950/85 px-3 py-1 text-xs font-medium text-sky-200 shadow-md backdrop-blur-sm">
              {nearbyLabel}
            </div>
          ) : null}

          <ChatBar />
        </div>
      </div>

      <GuestEntryModal />
      <PlayerActionMenu />
      <StoreKioskModal />
    </main>
  );
}

export function App() {
  const route = useAppRoute();

  if (route.kind === 'stores') {
    return <StoresListPage />;
  }

  if (route.kind === 'store') {
    return (
      <>
        <StorePublicPage slug={route.slug} />
        <PlayerActionMenu />
      </>
    );
  }

  return <CityExperience initialStoreSlug={route.initialStoreSlug} />;
}
