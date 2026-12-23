import {
  COMMUNITY_TOPIC_LABELS,
  COMMUNITY_TOPICS,
  type CommunityTopic,
  type DistrictId,
  type OnlineHelperItem,
} from '@saas-town/shared';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, fetchOnlineHelpers } from '../network/apiClient.js';
import { socketClient } from '../network/socketClient.js';
import { useSessionStore } from '../store/useSessionStore.js';

const DISTRICT_LABELS: Record<DistrictId, string> = {
  'vendas-marketing': 'Vendas & Marketing',
  'ia-dados': 'IA & Dados',
  'dev-produto': 'Dev & Produto',
  'financas-ops': 'Finanças & Ops',
  'praca-central': 'Praça Central',
};

export interface HelpFinderModalProps {
  standaloneOpen?: boolean;
  initialTopic?: CommunityTopic;
}

export function HelpFinderModal({
  standaloneOpen = false,
  initialTopic,
}: HelpFinderModalProps = {}) {
  const activeModal = useSessionStore((state) => state.activeModal);
  const authUser = useSessionStore((state) => state.authUser);
  const highlightedActorKeys = useSessionStore((state) => state.highlightedActorKeys);
  const setHighlightedActorKeys = useSessionStore((state) => state.setHighlightedActorKeys);
  const closeModal = useSessionStore((state) => state.closeModal);

  const isVisible = standaloneOpen || activeModal === 'help_finder';
  const myNeedTopics = authUser?.needTopics ?? [];

  const [selectedTopic, setSelectedTopic] = useState<CommunityTopic | null>(
    () => initialTopic ?? myNeedTopics[0] ?? 'marketing',
  );
  const [helpers, setHelpers] = useState<OnlineHelperItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadHelpers = useCallback(async (topic: CommunityTopic | null, signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchOnlineHelpers(topic ?? undefined, signal);
      setHelpers(res.helpers);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao buscar quem pode ajudar.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isVisible) {
      return;
    }
    const controller = new AbortController();
    void loadHelpers(selectedTopic, controller.signal);
    return () => {
      controller.abort();
    };
  }, [isVisible, selectedTopic, loadHelpers]);

  if (!isVisible) {
    return null;
  }

  const handleClose = () => {
    setHighlightedActorKeys([]);
    closeModal();
  };

  const handleHighlightAll = () => {
    setHighlightedActorKeys(helpers.map((h) => h.actorKey));
  };

  const handleHighlightOne = (helper: OnlineHelperItem) => {
    const already = highlightedActorKeys.includes(helper.actorKey);
    if (already) {
      setHighlightedActorKeys(highlightedActorKeys.filter((k) => k !== helper.actorKey));
      return;
    }
    setHighlightedActorKeys([helper.actorKey]);
  };

  const handleGoToHelper = (helper: OnlineHelperItem) => {
    setHighlightedActorKeys([helper.actorKey]);
    if (helper.districtId) {
      socketClient.teleportToDistrict(helper.districtId);
    } else if (helper.roomId.startsWith('store:')) {
      const slug = helper.roomId.slice('store:'.length);
      void socketClient.teleportLot({ storeSlug: slug });
    }
    closeModal();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-finder-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-emerald-500/40 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="help-finder-title" className="text-lg font-bold text-white">
              Quem pode me ajudar
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Encontre pessoas online agora que oferecem ajuda no tema que você precisa (bloqueios
              são respeitados automaticamente).
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        {/* Atalhos dos próprios temas "Preciso de ajuda" */}
        {myNeedTopics.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-950/25 p-2.5 text-xs">
            <span className="font-semibold text-sky-200">Seus pedidos:</span>
            {myNeedTopics.map((topic) => (
              <button
                key={`my-need-${topic}`}
                type="button"
                onClick={() => setSelectedTopic(topic)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  selectedTopic === topic
                    ? 'border-sky-300 bg-sky-500/30 text-white'
                    : 'border-sky-500/40 bg-slate-950 text-sky-200 hover:border-sky-300'
                }`}
              >
                Preciso: {COMMUNITY_TOPIC_LABELS[topic]}
              </button>
            ))}
          </div>
        ) : null}

        {/* Todos os 10 temas */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {COMMUNITY_TOPICS.map((topic) => {
            const active = selectedTopic === topic;
            return (
              <button
                key={`filter-${topic}`}
                type="button"
                onClick={() => setSelectedTopic(topic)}
                className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-emerald-500/60'
                }`}
              >
                {COMMUNITY_TOPIC_LABELS[topic]}
              </button>
            );
          })}
        </div>

        {helpers.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-400">
              {helpers.length} {helpers.length === 1 ? 'pessoa online' : 'pessoas online'}
              {selectedTopic ? ` em ${COMMUNITY_TOPIC_LABELS[selectedTopic]}` : ''}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleHighlightAll}
                className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                Destacar todos no mapa
              </button>
              {highlightedActorKeys.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setHighlightedActorKeys([])}
                  className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300"
                >
                  Limpar destaque
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {errorMsg ? (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
          >
            {errorMsg}
          </p>
        ) : null}

        <div className="mt-4 space-y-2.5">
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-400">Buscando pessoas online...</p>
          ) : helpers.length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-slate-950/60 py-6 text-center text-xs text-slate-400">
              Ninguém online oferecendo{' '}
              <strong>{selectedTopic ? COMMUNITY_TOPIC_LABELS[selectedTopic] : 'este tema'}</strong>{' '}
              no momento. Deixe seu pedido no Mural de Ajuda!
            </p>
          ) : (
            helpers.map((helper) => {
              const isHighlighted = highlightedActorKeys.includes(helper.actorKey);
              const locationLabel = helper.districtId
                ? DISTRICT_LABELS[helper.districtId]
                : helper.roomId.startsWith('store:')
                  ? `Loja /${helper.roomId.slice('store:'.length)}`
                  : 'Na cidade';
              return (
                <div
                  key={helper.actorKey}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-xs ${
                    isHighlighted
                      ? 'border-emerald-400 bg-emerald-950/25'
                      : 'border-slate-800 bg-slate-950/75'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                      <span className="font-bold text-white">{helper.displayName}</span>
                      <span className="text-[11px] text-slate-400">· {locationLabel}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {helper.offerTopics.map((topic) => (
                        <span
                          key={`${helper.actorKey}-${topic}`}
                          className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-100"
                        >
                          {COMMUNITY_TOPIC_LABELS[topic]}
                        </span>
                      ))}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {helper.helpfulRepliesCount}{' '}
                      {helper.helpfulRepliesCount === 1
                        ? 'resposta marcada como útil'
                        : 'respostas marcadas como úteis'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleHighlightOne(helper)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                        isHighlighted
                          ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                          : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-emerald-400'
                      }`}
                    >
                      {isHighlighted ? 'Destacado' : 'Destacar no mapa'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGoToHelper(helper)}
                      className="rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      Ir até o distrito
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
