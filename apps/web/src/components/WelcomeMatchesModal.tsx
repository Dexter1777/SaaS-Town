import {
  COMMUNITY_TOPIC_LABELS,
  HELP_REQUEST_KIND_LABELS,
  type PlazaRequestItem,
} from '@saas-town/shared';
import { useSessionStore } from '../store/useSessionStore.js';

export interface WelcomeMatchesModalProps {
  standaloneOpen?: boolean;
  requests?: PlazaRequestItem[];
}

export function WelcomeMatchesModal({
  standaloneOpen = false,
  requests,
}: WelcomeMatchesModalProps = {}) {
  const activeModal = useSessionStore((state) => state.activeModal);
  const closeModal = useSessionStore((state) => state.closeModal);
  const openModal = useSessionStore((state) => state.openModal);
  const setFocusedPlazaRequestId = useSessionStore((state) => state.setFocusedPlazaRequestId);

  const isVisible = standaloneOpen || activeModal === 'welcome_matches';
  const items = (requests ?? []).slice(0, 3);

  if (!isVisible || items.length === 0) {
    return null;
  }

  const handleOpenInBoard = (requestId: string) => {
    setFocusedPlazaRequestId(requestId);
    openModal('plaza_requests');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-matches-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-emerald-500/45 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="welcome-matches-title" className="text-lg font-bold text-white">
              Bem-vindo! Pedidos que combinam com você
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Separamos até 3 pedidos abertos no Mural de Ajuda para você já começar trocando ideia.
            </p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        <ul className="mt-4 space-y-2.5">
          {items.map((req) => (
            <li
              key={req.id}
              className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                  {HELP_REQUEST_KIND_LABELS[req.kind]}
                </span>
                <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200">
                  {COMMUNITY_TOPIC_LABELS[req.topic]}
                </span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-white">{req.title}</p>
              <p className="mt-0.5 line-clamp-2 text-slate-300">{req.description}</p>
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleOpenInBoard(req.id)}
                  className="rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                >
                  Abrir no Mural
                </button>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex justify-end border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={closeModal}
            className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
          >
            Explorar a cidade
          </button>
        </div>
      </div>
    </div>
  );
}
