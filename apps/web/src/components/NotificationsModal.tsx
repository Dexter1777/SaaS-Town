import { NOTIFICATION_KIND_LABELS, type NotificationItem } from '@saas-town/shared';
import { useEffect, useState } from 'react';
import {
  ApiError,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../network/apiClient.js';
import { navigate } from '../router.js';
import { useSessionStore } from '../store/useSessionStore.js';

export function NotificationsModal() {
  const activeModal = useSessionStore((state) => state.activeModal);
  const authUser = useSessionStore((state) => state.authUser);
  const notifications = useSessionStore((state) => state.notifications);
  const unreadCount = useSessionStore((state) => state.unreadNotificationsCount);
  const setNotificationsState = useSessionStore((state) => state.setNotificationsState);
  const markNotificationReadLocal = useSessionStore((state) => state.markNotificationReadLocal);
  const markAllNotificationsReadLocal = useSessionStore(
    (state) => state.markAllNotificationsReadLocal,
  );
  const setFocusedPlazaRequestId = useSessionStore((state) => state.setFocusedPlazaRequestId);
  const openModal = useSessionStore((state) => state.openModal);
  const closeModal = useSessionStore((state) => state.closeModal);

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (activeModal !== 'notifications' || !authUser) {
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);
    fetchNotifications(undefined, controller.signal)
      .then((res) => {
        setNotificationsState(res.notifications, res.unreadCount);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar notificações.');
      })
      .finally(() => {
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [activeModal, authUser, setNotificationsState]);

  if (activeModal !== 'notifications') {
    return null;
  }

  const handleMarkAllRead = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await markAllNotificationsRead();
      markAllNotificationsReadLocal();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Não foi possível marcar todas como lidas.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleOpenNotification = async (item: NotificationItem) => {
    if (!item.readAt) {
      markNotificationReadLocal(item.id);
      try {
        const res = await markNotificationRead(item.id);
        markNotificationReadLocal(item.id, res.unreadCount);
      } catch {
        // Mantém navegação mesmo em falha transitória
      }
    }

    if (item.kind === 'plaza_reply' || item.kind === 'topic_request') {
      setFocusedPlazaRequestId(item.referenceId);
      openModal('plaza_requests');
      return;
    }

    if (item.kind === 'store_question') {
      openModal('founder_dashboard');
      return;
    }

    if (item.kind === 'store_question_answer' && item.storeSlug) {
      closeModal();
      navigate(`/loja/${encodeURIComponent(item.storeSlug)}`);
      return;
    }

    if (item.kind === 'event_reminder') {
      openModal('plaza_events');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="notifications-modal-title" className="text-lg font-bold text-white">
                Avisos
              </h2>
              {unreadCount > 0 ? (
                <span className="rounded-full border border-sky-400/50 bg-sky-500/20 px-2 py-0.5 text-[11px] font-semibold text-sky-200">
                  {unreadCount} {unreadCount === 1 ? 'não lido' : 'não lidos'}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Respostas no mural, perguntas em lojas e pedidos nos seus temas.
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

        {!authUser ? (
          <div className="mt-4 space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs">
            <p className="text-slate-300">
              Entre na sua conta para receber avisos de respostas e pedidos nos seus temas.
            </p>
            <button
              type="button"
              onClick={() => openModal('auth', { authMode: 'login' })}
              className="rounded-xl bg-sky-500 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-400"
            >
              Entrar na conta
            </button>
          </div>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => openModal('account')}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-400 hover:text-white"
              >
                Preferências de e-mail
              </button>
              {unreadCount > 0 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleMarkAllRead()}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  Marcar todas como lidas
                </button>
              ) : null}
            </div>

            {errorMsg ? (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
              >
                {errorMsg}
              </p>
            ) : null}

            <div className="mt-4 space-y-2">
              {loading && notifications.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">Carregando avisos...</p>
              ) : notifications.length === 0 ? (
                <p className="rounded-xl border border-slate-800 bg-slate-950/60 py-8 text-center text-xs text-slate-400">
                  Tudo tranquilo por aqui! Quando alguém responder seu pedido ou pergunta, você verá
                  aqui.
                </p>
              ) : (
                notifications.map((item) => {
                  const isUnread = !item.readAt;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleOpenNotification(item)}
                      className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                        isUnread
                          ? 'border-sky-400/50 bg-sky-950/25 hover:border-sky-300'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-sky-300">
                          {NOTIFICATION_KIND_LABELS[item.kind]}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isUnread ? (
                            <>
                              <span
                                className="h-2 w-2 rounded-full bg-sky-400"
                                aria-hidden="true"
                              />
                              <span className="sr-only">Não lida</span>
                            </>
                          ) : null}
                          <span className="text-[10px] text-slate-400">
                            {new Date(item.createdAt).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                      <p className="mt-1 font-semibold text-white">{item.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-slate-300">{item.body}</p>
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
