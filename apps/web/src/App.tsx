import { BLOCK0_LAYOUT, STREET_ROOM_ID, TILE_SIZE } from '@saas-town/shared';
import { useEffect, useRef } from 'react';
import { AccountPrivacyModal } from './components/AccountPrivacyModal.js';
import { AdminPanelModal } from './components/AdminPanelModal.js';
import { AuthModal } from './components/AuthModal.js';
import { ChatBar } from './components/ChatBar.js';
import { CreateStoreModal } from './components/CreateStoreModal.js';
import { FounderDashboardModal } from './components/FounderDashboardModal.js';
import { GuestEntryModal } from './components/GuestEntryModal.js';
import { MinimapPanel } from './components/MinimapPanel.js';
import { OutdoorCardModal } from './components/OutdoorCardModal.js';
import { PlayerActionMenu } from './components/PlayerActionMenu.js';
import { PlazaEventsModal } from './components/PlazaEventsModal.js';
import { PlazaRequestsModal } from './components/PlazaRequestsModal.js';
import { StoreKioskModal } from './components/StoreKioskModal.js';
import { VoiceCallBar } from './components/VoiceCallBar.js';
import { VoiceInviteToast } from './components/VoiceInviteToast.js';
import { VoiceZoneModal } from './components/VoiceZoneModal.js';
import { AVATAR_SKIN_SHEETS } from './game/assets/assetManifest.js';
import { createSaaSTownGame } from './game/config.js';
import {
  fetchAuthMe,
  fetchFounderStores,
  fetchHealth,
  fetchTownState,
} from './network/apiClient.js';
import { socketClient } from './network/socketClient.js';
import { PrivacyPage } from './pages/PrivacyPage.js';
import { StorePublicPage } from './pages/StorePublicPage.js';
import { StoresListPage } from './pages/StoresListPage.js';
import { TermsPage } from './pages/TermsPage.js';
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
  const authUser = useSessionStore((state) => state.authUser);
  const founderStoresCount = useSessionStore((state) => state.founderStoresCount);
  const openProfileModal = useSessionStore((state) => state.openProfileModal);
  const openModal = useSessionStore((state) => state.openModal);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const matchedStore = initialStoreSlug
      ? useSessionStore
          .getState()
          .townStores.find((s) => s.slug.toLowerCase() === initialStoreSlug.toLowerCase())
      : undefined;

    const matchedLot = initialStoreSlug
      ? BLOCK0_LAYOUT.lots.find(
          (lot) => lot.storeSlug?.toLowerCase() === initialStoreSlug.toLowerCase(),
        )
      : undefined;

    const initialLotIndex = matchedStore?.lotIndex ?? matchedLot?.lotIndex ?? null;

    socketClient.connect(initialLotIndex);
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

    fetchTownState(controller.signal)
      .then((townState) => {
        useSessionStore.getState().applyTownState(townState);
        socketClient.notifyTownStoresChanged();
      })
      .catch(() => {
        // Mantém fallback demo local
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

            <button
              type="button"
              onClick={() => openModal('plaza_requests')}
              className="hidden rounded-full border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur-sm transition hover:border-sky-400 hover:text-white sm:inline-flex"
            >
              Mural
            </button>

            <button
              type="button"
              onClick={() => openModal('plaza_events')}
              className="hidden rounded-full border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur-sm transition hover:border-sky-400 hover:text-white sm:inline-flex"
            >
              Eventos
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

          {/* Topo direito: Ações Founder/Auth + Perfil clicável + Telemetria (oculta em < 640px) */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => openModal('create_store')}
              className="rounded-full border border-emerald-400/60 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 shadow-lg backdrop-blur-sm transition hover:bg-emerald-500/30 focus-visible:outline-2 focus-visible:outline-emerald-300"
            >
              + Cadastrar SaaS
            </button>

            {authUser && founderStoresCount > 0 ? (
              <button
                type="button"
                onClick={() => openModal('founder_dashboard')}
                className="rounded-full border border-sky-400/60 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 shadow-lg backdrop-blur-sm transition hover:bg-sky-500/30"
              >
                Painel
              </button>
            ) : null}

            {authUser?.role === 'admin' ? (
              <button
                type="button"
                onClick={() => openModal('admin')}
                className="rounded-full border border-amber-400/60 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-100 shadow-lg backdrop-blur-sm transition hover:bg-amber-500/30"
              >
                Admin
              </button>
            ) : null}

            {authUser ? (
              <button
                type="button"
                onClick={() => openModal('account')}
                className="rounded-full border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur-sm transition hover:border-sky-400 hover:text-white"
              >
                Conta
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openModal('auth', { authMode: 'login' })}
                className="rounded-full border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur-sm transition hover:border-sky-400 hover:text-white"
              >
                Entrar
              </button>
            )}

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
              <span className="max-w-[90px] truncate">{displayName}</span>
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

          <VoiceCallBar />
          <ChatBar />
        </div>
      </div>

      <VoiceInviteToast />
      <MinimapPanel />
      <OutdoorCardModal />
      <GuestEntryModal />
      <PlayerActionMenu />
      <StoreKioskModal />
      <VoiceZoneModal />
      <PlazaRequestsModal />
      <PlazaEventsModal />
      <AuthModal />
      <AccountPrivacyModal />
      <CreateStoreModal />
      <FounderDashboardModal />
      <AdminPanelModal />
    </main>
  );
}

export function App() {
  const route = useAppRoute();

  // Bootstrap da sessão autenticada (cookie HttpOnly) uma única vez
  useEffect(() => {
    const controller = new AbortController();
    useSessionStore.getState().setAuthLoading(true);

    fetchAuthMe(controller.signal)
      .then(async (user) => {
        useSessionStore.getState().setAuthUser(user);
        if (user) {
          const stores = await fetchFounderStores(controller.signal).catch(() => []);
          useSessionStore.getState().setFounderStoresCount(stores.length);
        }
      })
      .catch(() => {
        useSessionStore.getState().setAuthLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, []);

  if (route.kind === 'privacy') {
    return <PrivacyPage />;
  }

  if (route.kind === 'terms') {
    return <TermsPage />;
  }

  if (route.kind === 'verify_email') {
    return <AuthModal standalone initialMode="verify_email" initialToken={route.token} />;
  }

  if (route.kind === 'reset_password') {
    return <AuthModal standalone initialMode="reset_password" initialToken={route.token} />;
  }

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
