import type { PlazaEventItem } from '@saas-town/shared';
import { useEffect, useState } from 'react';
import { ApiError, fetchPlazaEvents } from '../network/apiClient.js';
import { useSessionStore } from '../store/useSessionStore.js';

export interface PlazaEventsModalProps {
  standaloneOpen?: boolean;
  initialEvents?: PlazaEventItem[];
}

function formatEventDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString('pt-BR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function PlazaEventsModal({
  standaloneOpen = false,
  initialEvents,
}: PlazaEventsModalProps = {}) {
  const activeModal = useSessionStore((state) => state.activeModal);
  const closeModal = useSessionStore((state) => state.closeModal);

  const isVisible = standaloneOpen || activeModal === 'plaza_events';

  const [events, setEvents] = useState<PlazaEventItem[]>(() => initialEvents ?? []);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isVisible || initialEvents) {
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    fetchPlazaEvents(controller.signal)
      .then((list) => {
        setEvents(list);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar agenda da praça.');
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [isVisible, initialEvents]);

  if (!isVisible) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plaza-events-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="plaza-events-title" className="text-lg font-bold text-white">
              Quadro de Eventos · Praça Central
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Agenda de Demo Days temáticos e encontros recorrentes da comunidade SaaS Town.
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

        {errorMsg ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
          >
            {errorMsg}
          </p>
        ) : null}

        <div className="mt-4 space-y-3">
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-400">Carregando agenda...</p>
          ) : events.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Nenhum evento agendado no momento.
            </p>
          ) : (
            events.map((ev) => {
              const isRecurring = Boolean(ev.recurrence);
              return (
                <article
                  key={ev.id}
                  className={`rounded-2xl border p-4 text-xs ${
                    isRecurring
                      ? 'border-emerald-500/50 bg-emerald-950/25'
                      : 'border-slate-800 bg-slate-950/75'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-white">{ev.title}</h3>
                      {ev.category ? (
                        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-sky-300">
                          {ev.category}
                        </span>
                      ) : null}
                    </div>
                    {ev.recurrence ? (
                      <span className="rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                        {ev.recurrence}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-slate-300">{ev.description}</p>
                  <p className="mt-2 font-mono text-[11px] text-slate-400">
                    Próxima data: {formatEventDate(ev.startsAt)}
                  </p>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
