import {
  type FounderStoreRecord,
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
} from '../network/apiClient.js';
import { navigate } from '../router.js';
import { useSessionStore } from '../store/useSessionStore.js';

const CATEGORIES = ['Todas', 'CRM', 'Automação', 'IA', 'Analytics', 'Marketing'] as const;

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
  const actorKey = useSessionStore((state) => state.actorKey);
  const openModal = useSessionStore((state) => state.openModal);
  const closeModal = useSessionStore((state) => state.closeModal);

  const isVisible = standaloneOpen || activeModal === 'plaza_requests';

  const [requests, setRequests] = useState<PlazaRequestItem[]>(() => initialRequests ?? []);
  const [categoryFilter, setCategoryFilter] = useState<string>('Todas');
  const [myApprovedStores, setMyApprovedStores] = useState<FounderStoreRecord[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('CRM');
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
      const cat = categoryFilter === 'Todas' ? undefined : categoryFilter;
      const list = await fetchPlazaRequests(cat);
      setRequests(list);
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar pedidos do mural.');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, initialRequests]);

  useEffect(() => {
    if (!isVisible) return;
    void loadData();
    if (authUser && !initialRequests) {
      fetchFounderStores()
        .then((list) => setMyApprovedStores(list.filter((s) => s.status === 'approved')))
        .catch(() => setMyApprovedStores([]));
    }
  }, [isVisible, authUser, loadData, initialRequests]);

  if (!isVisible) {
    return null;
  }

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
        category: category || null,
      });
      setTitle('');
      setDescription('');
      setFeedback('Pedido publicado no mural da Praça Central!');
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

  const handleReport = async (
    targetType: 'plaza_request' | 'plaza_reply',
    targetId: string,
    snapshot: string,
  ) => {
    try {
      await createReport({
        reporterKey: actorKey,
        targetType,
        targetId,
        contextSnapshot: snapshot,
        reason: 'Denúncia no mural da Praça Central',
      });
      setFeedback('Denúncia registrada para moderação.');
    } catch {
      setErrorMsg('Falha ao enviar denúncia.');
    }
  };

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
              Mural “Estou procurando…”
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Peça recomendações de SaaS para o seu desafio ou responda vinculando sua loja
              aprovada.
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
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  maxLength={PLAZA_REQUEST_TITLE_MAX}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Ex.: Procuro CRM leve com WhatsApp..."
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white focus:border-sky-400 focus:outline-none sm:col-span-2"
                />
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  aria-label="Categoria do pedido"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white focus:border-sky-400 focus:outline-none"
                >
                  {CATEGORIES.filter((c) => c !== 'Todas').map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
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

        {/* Filtro de categoria */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                categoryFilter === cat
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-950 text-slate-300'
              }`}
            >
              {cat}
            </button>
          ))}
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
          ) : requests.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              Nenhum pedido encontrado nesta categoria. Seja o primeiro a perguntar!
            </p>
          ) : (
            requests.map((req) => (
              <article
                key={req.id}
                className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-white">{req.title}</h3>
                      {req.category ? (
                        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-sky-300">
                          {req.category}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">por {req.authorName}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleReport('plaza_request', req.id, req.title)}
                    className="rounded-lg border border-rose-500/40 px-2 py-0.5 text-[10px] text-rose-200 hover:border-rose-400"
                  >
                    Denunciar
                  </button>
                </div>

                <p className="mt-2 text-slate-200">{req.description}</p>

                {req.replies.length > 0 ? (
                  <ul className="mt-3 space-y-2 border-l-2 border-slate-800 pl-3">
                    {req.replies.map((reply) => (
                      <li key={reply.id} className="rounded-lg bg-slate-900/90 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-emerald-300">
                              {reply.authorName}
                            </span>
                            {reply.storeSlug && reply.storeName ? (
                              <a
                                href={`/loja/${encodeURIComponent(reply.storeSlug)}`}
                                onClick={(event) => {
                                  event.preventDefault();
                                  closeModal();
                                  navigate(`/loja/${encodeURIComponent(reply.storeSlug ?? '')}`);
                                }}
                                className="rounded-full border border-sky-400/50 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25"
                              >
                                {reply.storeName} ↗
                              </a>
                            ) : null}
                          </div>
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
                        <p className="mt-1 text-slate-200">{reply.message}</p>
                      </li>
                    ))}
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
            ))
          )}
        </div>
      </div>
    </div>
  );
}
