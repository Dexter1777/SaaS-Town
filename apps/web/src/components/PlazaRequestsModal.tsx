import {
  COMMUNITY_TOPIC_LABELS,
  COMMUNITY_TOPICS,
  type CommunityTopic,
  type FounderStoreRecord,
  HELP_REQUEST_KIND_LABELS,
  HELP_REQUEST_KINDS,
  type HelpRequestKind,
  type HelpRequestStatus,
  PLAZA_REPLY_MAX,
  PLAZA_REQUEST_DESC_MAX,
  PLAZA_REQUEST_TITLE_MAX,
  type PlazaRequestItem,
} from '@saas-town/shared';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  createPlazaReply,
  createPlazaRequest,
  createReport,
  fetchFounderStores,
  fetchPlazaRequests,
  markPlazaReplyHelpful,
  updatePlazaRequestStatus,
} from '../network/apiClient.js';
import { navigate } from '../router.js';
import { useSessionStore } from '../store/useSessionStore.js';

export interface PlazaRequestsModalProps {
  standaloneOpen?: boolean;
  initialRequests?: PlazaRequestItem[];
}

export function PlazaRequestsModal({
  standaloneOpen = false,
  initialRequests,
}: PlazaRequestsModalProps = {}) {
  const activeModal = useSessionStore((state) => state.activeModal);
  const authUser = useSessionStore((state) => state.authUser);
  const focusedPlazaRequestId = useSessionStore((state) => state.focusedPlazaRequestId);
  const setFocusedPlazaRequestId = useSessionStore((state) => state.setFocusedPlazaRequestId);
  const openModal = useSessionStore((state) => state.openModal);
  const closeModal = useSessionStore((state) => state.closeModal);

  const isVisible = standaloneOpen || activeModal === 'plaza_requests';

  const [requests, setRequests] = useState<PlazaRequestItem[]>(() => initialRequests ?? []);
  const [kindFilter, setKindFilter] = useState<HelpRequestKind | 'all'>('all');
  const [topicFilter, setTopicFilter] = useState<CommunityTopic | 'all'>('all');
  const [unansweredOnly, setUnansweredOnly] = useState(false);
  const [myApprovedStores, setMyApprovedStores] = useState<FounderStoreRecord[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [reqKind, setReqKind] = useState<HelpRequestKind>('duvida');
  const [reqTopic, setReqTopic] = useState<CommunityTopic>('marketing');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyStoreIds, setReplyStoreIds] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (initialRequests) {
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchPlazaRequests({
        kind: kindFilter === 'all' ? undefined : kindFilter,
        topic: topicFilter === 'all' ? undefined : topicFilter,
        unanswered: unansweredOnly || undefined,
      });
      setRequests(list);
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar pedidos do mural.');
    } finally {
      setLoading(false);
    }
  }, [kindFilter, topicFilter, unansweredOnly, initialRequests]);

  useEffect(() => {
    if (!isVisible) return;
    void loadData();
    if (authUser && !initialRequests) {
      fetchFounderStores()
        .then((list) => setMyApprovedStores(list.filter((s) => s.status === 'approved')))
        .catch(() => setMyApprovedStores([]));
    }
  }, [isVisible, authUser, loadData, initialRequests]);

  const hasFocusedRequest = Boolean(
    focusedPlazaRequestId && requests.some((req) => req.id === focusedPlazaRequestId),
  );

  useEffect(() => {
    if (!isVisible || !focusedPlazaRequestId || !hasFocusedRequest) return;
    const el = document.getElementById(`plaza-request-${focusedPlazaRequestId}`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [isVisible, focusedPlazaRequestId, hasFocusedRequest]);

  if (!isVisible) {
    return null;
  }

  const handleClose = () => {
    setFocusedPlazaRequestId(null);
    closeModal();
  };

  const handleCreateRequest = async (event: FormEvent) => {
    event.preventDefault();
    if (!authUser) {
      closeModal();
      openModal('auth', { authMode: 'login' });
      return;
    }
    if (!title.trim() || !description.trim()) {
      setErrorMsg('Preencha o título e a descrição do pedido.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await createPlazaRequest({
        title: title.trim(),
        description: description.trim(),
        kind: reqKind,
        topic: reqTopic,
      });
      setTitle('');
      setDescription('');
      setFeedback('Pedido publicado no Mural de Ajuda!');
      await loadData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível publicar o pedido.');
    } finally {
      setBusy(false);
    }
  };

  const handleReply = async (requestId: string) => {
    if (!authUser) {
      closeModal();
      openModal('auth', { authMode: 'login' });
      return;
    }
    const msg = (replyDrafts[requestId] ?? '').trim();
    if (!msg) return;

    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const storeId = replyStoreIds[requestId] || null;
      await createPlazaReply(requestId, { message: msg, storeId });
      setReplyDrafts((prev) => ({ ...prev, [requestId]: '' }));
      setFeedback('Resposta enviada!');
      await loadData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível responder.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkHelpful = async (requestId: string, replyId: string) => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await markPlazaReplyHelpful(requestId, replyId);
      setRequests((prev) => prev.map((r) => (r.id === requestId ? res.request : r)));
      setFeedback('Resposta marcada como útil e pedido resolvido!');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Não foi possível marcar a resposta como útil.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (requestId: string, nextStatus: HelpRequestStatus) => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await updatePlazaRequestStatus(requestId, nextStatus);
      setRequests((prev) => prev.map((r) => (r.id === requestId ? res.request : r)));
      setFeedback(
        nextStatus === 'resolved' ? 'Pedido marcado como resolvido.' : 'Pedido reaberto.',
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Não foi possível atualizar o estado do pedido.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReport = async (
    targetType: 'plaza_request' | 'plaza_reply',
    targetId: string,
    snapshot: string,
  ) => {
    try {
      await createReport({
        targetType,
        targetId,
        contextSnapshot: snapshot,
        reason: 'Denúncia no Mural de Ajuda',
      });
      setFeedback('Denúncia registrada para moderação.');
    } catch {
      setErrorMsg('Falha ao enviar denúncia.');
    }
  };

  const displayedRequests = initialRequests
    ? requests.filter((req) => {
        if (kindFilter !== 'all' && req.kind !== kindFilter) return false;
        if (topicFilter !== 'all' && req.topic !== topicFilter) return false;
        if (unansweredOnly && req.replies.length > 0) return false;
        return true;
      })
    : requests;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plaza-requests-title"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="plaza-requests-title" className="text-lg font-bold text-white">
              Mural de Ajuda
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Tire dúvidas, peça feedback, busque parcerias ou encontre ferramentas SaaS com a
              comunidade.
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

        {/* Novo pedido */}
        <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
          {!authUser ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="text-slate-300">
                Entre na sua conta para publicar um pedido ou responder no mural.
              </p>
              <button
                type="button"
                onClick={() => {
                  closeModal();
                  openModal('auth', { authMode: 'login' });
                }}
                className="rounded-xl bg-sky-500 px-3.5 py-1.5 font-semibold text-slate-950 hover:bg-sky-400"
              >
                Entrar para publicar
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreateRequest} className="space-y-2.5 text-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={reqKind}
                  onChange={(event) => setReqKind(event.target.value as HelpRequestKind)}
                  aria-label="Tipo do pedido"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white focus:border-sky-400 focus:outline-none"
                >
                  {HELP_REQUEST_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {HELP_REQUEST_KIND_LABELS[kind]}
                    </option>
                  ))}
                </select>
                <select
                  value={reqTopic}
                  onChange={(event) => setReqTopic(event.target.value as CommunityTopic)}
                  aria-label="Tema do pedido"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white focus:border-sky-400 focus:outline-none"
                >
                  {COMMUNITY_TOPICS.map((topic) => (
                    <option key={topic} value={topic}>
                      {COMMUNITY_TOPIC_LABELS[topic]}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                maxLength={PLAZA_REQUEST_TITLE_MAX}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ex.: Como estruturar onboarding sem atrapalhar a ativação?"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white focus:border-sky-400 focus:outline-none"
              />
              <textarea
                rows={2}
                maxLength={PLAZA_REQUEST_DESC_MAX}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Descreva seu cenário, tamanho da equipe e o que é indispensável..."
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white focus:border-sky-400 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-sky-500 px-4 py-1.5 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  {busy ? 'Publicando...' : 'Publicar pedido'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Filtros combináveis: Tipo, Tema e Sem resposta */}
        <div className="mt-4 space-y-2 text-xs">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setKindFilter('all')}
              className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                kindFilter === 'all'
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-950 text-slate-300'
              }`}
            >
              Todos
            </button>
            {HELP_REQUEST_KINDS.map((kind) => (
              <button
                key={`kind-${kind}`}
                type="button"
                onClick={() => setKindFilter(kind)}
                className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                  kindFilter === kind
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-950 text-slate-300'
                }`}
              >
                {HELP_REQUEST_KIND_LABELS[kind]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar por tema"
              value={topicFilter}
              onChange={(event) => setTopicFilter(event.target.value as CommunityTopic | 'all')}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-[11px] text-slate-200"
            >
              <option value="all">Todos os temas</option>
              {COMMUNITY_TOPICS.map((topic) => (
                <option key={`filter-topic-${topic}`} value={topic}>
                  {COMMUNITY_TOPIC_LABELS[topic]}
                </option>
              ))}
            </select>

            <button
              type="button"
              aria-pressed={unansweredOnly}
              onClick={() => setUnansweredOnly((prev) => !prev)}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                unansweredOnly
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-amber-500/50'
              }`}
            >
              Sem resposta
            </button>
          </div>
        </div>

        {feedback ? (
          <p
            role="status"
            className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200"
          >
            {feedback}
          </p>
        ) : null}

        {errorMsg ? (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
          >
            {errorMsg}
          </p>
        ) : null}

        <div className="mt-4 space-y-3">
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-400">Carregando pedidos...</p>
          ) : displayedRequests.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              Nenhum pedido encontrado com estes filtros. Seja o primeiro a perguntar!
            </p>
          ) : (
            displayedRequests.map((req) => {
              const isAuthor = Boolean(authUser && authUser.id === req.authorId);
              const isFocused = focusedPlazaRequestId === req.id;
              return (
                <article
                  key={req.id}
                  id={`plaza-request-${req.id}`}
                  className={`rounded-xl border p-4 text-xs ${
                    isFocused
                      ? 'border-amber-400/80 bg-amber-950/20 ring-1 ring-amber-400/40'
                      : 'border-slate-800 bg-slate-950/75'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-bold text-white">{req.title}</h3>
                        <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                          {HELP_REQUEST_KIND_LABELS[req.kind]}
                        </span>
                        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200">
                          {COMMUNITY_TOPIC_LABELS[req.topic]}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            req.status === 'resolved'
                              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                              : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                          }`}
                        >
                          {req.status === 'resolved' ? 'Resolvido' : 'Aberto'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">por {req.authorName}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {isAuthor ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleToggleStatus(
                              req.id,
                              req.status === 'resolved' ? 'open' : 'resolved',
                            )
                          }
                          className="rounded-lg border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 hover:border-emerald-400"
                        >
                          {req.status === 'resolved' ? 'Reabrir' : 'Marcar como resolvido'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void handleReport('plaza_request', req.id, req.title)}
                        className="rounded-lg border border-rose-500/40 px-2 py-0.5 text-[10px] text-rose-200 hover:border-rose-400"
                      >
                        Denunciar
                      </button>
                    </div>
                  </div>

                  <p className="mt-2 text-slate-200">{req.description}</p>

                  {req.replies.length > 0 ? (
                    <ul className="mt-3 space-y-2 border-l-2 border-slate-800 pl-3">
                      {req.replies.map((reply) => {
                        const canMarkHelpful = isAuthor && reply.authorId !== req.authorId;
                        return (
                          <li
                            key={reply.id}
                            className={`rounded-lg p-2.5 ${
                              reply.isHelpful
                                ? 'border border-emerald-400/50 bg-emerald-950/30'
                                : 'bg-slate-900/90'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-emerald-300">
                                  {reply.authorName}
                                </span>
                                {reply.isHelpful ? (
                                  <span className="rounded-full border border-emerald-400/60 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-100">
                                    ✓ Resposta que ajudou
                                  </span>
                                ) : null}
                                {reply.storeSlug && reply.storeName ? (
                                  <a
                                    href={`/loja/${encodeURIComponent(reply.storeSlug)}`}
                                    onClick={(event) => {
                                      event.preventDefault();
                                      closeModal();
                                      navigate(
                                        `/loja/${encodeURIComponent(reply.storeSlug ?? '')}`,
                                      );
                                    }}
                                    className="rounded-full border border-sky-400/50 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25"
                                  >
                                    {reply.storeName} ↗
                                  </a>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-2">
                                {canMarkHelpful && !reply.isHelpful ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleMarkHelpful(req.id, reply.id)}
                                    className="rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                                  >
                                    ✓ Ajudou
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleReport('plaza_reply', reply.id, reply.message)
                                  }
                                  className="text-[10px] text-rose-300 hover:underline"
                                >
                                  Denunciar
                                </button>
                              </div>
                            </div>
                            <p className="mt-1 text-slate-200">{reply.message}</p>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}

                  {authUser ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        maxLength={PLAZA_REPLY_MAX}
                        value={replyDrafts[req.id] ?? ''}
                        onChange={(event) =>
                          setReplyDrafts((prev) => ({ ...prev, [req.id]: event.target.value }))
                        }
                        placeholder="Recomende um SaaS ou ajude com sua experiência..."
                        className="min-w-[180px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:border-sky-400 focus:outline-none"
                      />
                      {myApprovedStores.length > 0 ? (
                        <select
                          value={replyStoreIds[req.id] ?? ''}
                          onChange={(event) =>
                            setReplyStoreIds((prev) => ({ ...prev, [req.id]: event.target.value }))
                          }
                          aria-label="Vincular minha loja"
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-200"
                        >
                          <option value="">Sem loja vinculada</option>
                          {myApprovedStores.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      <button
                        type="button"
                        disabled={busy || !(replyDrafts[req.id] ?? '').trim()}
                        onClick={() => void handleReply(req.id)}
                        className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        Responder
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
