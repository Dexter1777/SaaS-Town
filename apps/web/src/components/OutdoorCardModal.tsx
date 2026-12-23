import { COMMUNITY_TOPIC_LABELS } from '@saas-town/shared';
import { socketClient } from '../network/socketClient.js';
import { navigate } from '../router.js';
import { useSessionStore } from '../store/useSessionStore.js';

export function OutdoorCardModal() {
  const outdoor = useSessionStore((state) => state.selectedOutdoor);
  const setSelectedOutdoor = useSessionStore((state) => state.setSelectedOutdoor);
  const setFocusedPlazaRequestId = useSessionStore((state) => state.setFocusedPlazaRequestId);
  const openModal = useSessionStore((state) => state.openModal);
  const townStores = useSessionStore((state) => state.townStores);

  if (!outdoor) {
    return null;
  }

  const isUnansweredRequest = outdoor.contentKind === 'unanswered_request';
  const matchedStore = outdoor.storeSlug
    ? townStores.find((s) => s.slug === outdoor.storeSlug)
    : undefined;

  const handleGoToStore = () => {
    if (outdoor.storeSlug) {
      void socketClient.teleportLot({ storeSlug: outdoor.storeSlug });
    }
    setSelectedOutdoor(null);
  };

  const handleOpenPlazaRequest = () => {
    if (outdoor.plazaRequestId) {
      setFocusedPlazaRequestId(outdoor.plazaRequestId);
    }
    setSelectedOutdoor(null);
    openModal('plaza_requests');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="outdoor-card-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-700/85 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: outdoor.accentColor }}
              />
              <h2 id="outdoor-card-title" className="text-base font-bold text-white">
                {outdoor.storeName}
              </h2>
              {isUnansweredRequest ? (
                <span className="rounded-full border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  Sem resposta há {outdoor.unansweredHours ?? 48}h+
                </span>
              ) : outdoor.isNew ? (
                <span className="rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                  Recém-inaugurado
                </span>
              ) : matchedStore?.isDemo ? (
                <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  Loja demonstração
                </span>
              ) : null}
            </div>
            {isUnansweredRequest && outdoor.plazaRequestTopic ? (
              <span className="mt-1.5 inline-block rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                {COMMUNITY_TOPIC_LABELS[outdoor.plazaRequestTopic]}
              </span>
            ) : null}
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{outdoor.tagline}</p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedOutdoor(null)}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {isUnansweredRequest ? (
            <>
              <button
                type="button"
                onClick={() => setSelectedOutdoor(null)}
                className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={handleOpenPlazaRequest}
                className="rounded-xl bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                Responder no Mural
              </button>
            </>
          ) : outdoor.storeSlug ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const slug = outdoor.storeSlug;
                  setSelectedOutdoor(null);
                  if (slug) {
                    navigate(`/loja/${encodeURIComponent(slug)}`);
                  }
                }}
                className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500"
              >
                Ver página
              </button>
              <button
                type="button"
                onClick={handleGoToStore}
                className="rounded-xl bg-sky-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                Ir até a loja
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setSelectedOutdoor(null)}
              className="rounded-xl bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white"
            >
              Fechar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
