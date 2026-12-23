import {
  GUESTBOOK_MESSAGE_MAX,
  GUESTBOOK_MESSAGE_MIN,
  type StoreGuestbookEntry,
} from '@saas-town/shared';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  createReport,
  createStoreGuestbookEntry,
  fetchStoreGuestbook,
  toggleStoreGuestbookVisibility,
} from '../network/apiClient.js';
import { useSessionStore } from '../store/useSessionStore.js';

export interface StoreGuestbookSectionProps {
  storeId: string;
  initialEntries?: StoreGuestbookEntry[];
  initialCanModerate?: boolean;
  onRequireLogin?: () => void;
}

export function StoreGuestbookSection({
  storeId,
  initialEntries,
  initialCanModerate = false,
  onRequireLogin,
}: StoreGuestbookSectionProps) {
  const authUser = useSessionStore((state) => state.authUser);
  const openModal = useSessionStore((state) => state.openModal);

  const [entries, setEntries] = useState<StoreGuestbookEntry[]>(() => initialEntries ?? []);
  const [canModerate, setCanModerate] = useState<boolean>(initialCanModerate);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(initialEntries === undefined);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadEntries = useCallback(
    async (signal?: AbortSignal) => {
      if (initialEntries !== undefined) {
        return;
      }
      setLoading(true);
      try {
        const res = await fetchStoreGuestbook(storeId, { includeHidden: true }, signal);
        setEntries(res.entries);
        setCanModerate(res.canModerate);
      } catch {
        // Silencioso se offline
      } finally {
        setLoading(false);
      }
    },
    [storeId, initialEntries],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadEntries(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadEntries]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!authUser) {
      if (onRequireLogin) {
        onRequireLogin();
      } else {
        openModal('auth', { authMode: 'login' });
      }
      return;
    }

    const trimmed = draft.trim();
    if (trimmed.length < GUESTBOOK_MESSAGE_MIN) {
      setErrorMsg(`Escreva pelo menos ${GUESTBOOK_MESSAGE_MIN} caracteres.`);
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const created = await createStoreGuestbookEntry(storeId, trimmed);
      setEntries((prev) => [created, ...prev]);
      setDraft('');
      setFeedback('Recado publicado no livro de visitas!');
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível publicar o recado.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleHidden = async (entry: StoreGuestbookEntry) => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const updated = await toggleStoreGuestbookVisibility(storeId, entry.id, !entry.isHidden);
      setEntries((prev) => prev.map((item) => (item.id === entry.id ? updated : item)));
      setFeedback(updated.isHidden ? 'Recado ocultado.' : 'Recado reexibido.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível atualizar o recado.');
    } finally {
      setBusy(false);
    }
  };

  const handleReport = async (entry: StoreGuestbookEntry) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await createReport({
        targetType: 'guestbook_entry',
        targetId: entry.id,
        targetActorKey: entry.authorId,
        contextSnapshot: `Livro de visitas: ${entry.message}`,
        reason: 'Denúncia em recado do livro de visitas',
      });
      setFeedback('Denúncia registrada para moderação.');
    } catch {
      setErrorMsg('Falha ao enviar denúncia.');
    }
  };

  return (
    <section
      aria-labelledby="guestbook-heading"
      className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="guestbook-heading" className="font-bold text-slate-200 uppercase">
          Livro de visitas
        </h3>
        <span className="text-[11px] text-slate-400">
          {entries.length} {entries.length === 1 ? 'recado' : 'recados'}
        </span>
      </div>

      {!authUser ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
          <span className="text-slate-300">Entre na sua conta para deixar um recado curto.</span>
          <button
            type="button"
            onClick={() => {
              if (onRequireLogin) {
                onRequireLogin();
              } else {
                openModal('auth', { authMode: 'login' });
              }
            }}
            className="rounded-lg bg-sky-500 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-sky-400"
          >
            Entrar para assinar
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2">
          <div>
            <label htmlFor={`guestbook-input-${storeId}`} className="sr-only">
              Deixar recado no livro de visitas
            </label>
            <textarea
              id={`guestbook-input-${storeId}`}
              rows={2}
              maxLength={GUESTBOOK_MESSAGE_MAX}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Deixe um recado rápido, dica ou elogio para quem está construindo..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-slate-400">
              {draft.length}/{GUESTBOOK_MESSAGE_MAX}
            </span>
            <button
              type="submit"
              disabled={busy || draft.trim().length < GUESTBOOK_MESSAGE_MIN}
              className="rounded-lg bg-sky-500 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {busy ? 'Enviando...' : 'Assinar livro'}
            </button>
          </div>
        </form>
      )}

      {feedback ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/40 bg-emerald-950/35 px-2.5 py-1.5 text-[11px] text-emerald-200"
        >
          {feedback}
        </p>
      ) : null}

      {errorMsg ? (
        <p
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-950/35 px-2.5 py-1.5 text-[11px] text-rose-200"
        >
          {errorMsg}
        </p>
      ) : null}

      {loading ? (
        <p className="py-3 text-center text-slate-400">Carregando recados...</p>
      ) : entries.length === 0 ? (
        <p className="py-3 text-center text-slate-400">
          Nenhum recado ainda. Seja a primeira pessoa a assinar!
        </p>
      ) : (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className={`rounded-lg border p-2.5 ${
                entry.isHidden
                  ? 'border-amber-500/40 bg-amber-950/20 opacity-80'
                  : 'border-slate-800 bg-slate-900/85'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-white">{entry.authorName}</span>
                  {entry.authorIsHost ? (
                    <span className="rounded-full border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                      ★ Anfitrião
                    </span>
                  ) : null}
                  {entry.isHidden ? (
                    <span className="rounded-full border border-amber-400/50 px-1.5 py-0.5 text-[10px] text-amber-200">
                      Oculto
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canModerate ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleHidden(entry)}
                      className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200 hover:border-amber-400"
                    >
                      {entry.isHidden ? 'Reexibir' : 'Ocultar'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void handleReport(entry)}
                    className="text-[10px] text-rose-300 hover:underline"
                  >
                    Denunciar
                  </button>
                </div>
              </div>
              <p className="mt-1 break-words text-slate-200">{entry.message}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
