import type {
  AdminReportItem,
  AdminStoreReviewItem,
  AdminUserSummary,
  PlazaEventItem,
} from '@saas-town/shared';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  applyAdminStoreAction,
  createPlazaEvent,
  deletePlazaEvent,
  fetchAdminReports,
  fetchAdminStores,
  fetchAdminUsers,
  fetchPlazaEvents,
  fetchTownState,
  updateAdminReport,
  updateAdminUser,
} from '../network/apiClient.js';
import { socketClient } from '../network/socketClient.js';
import { useSessionStore } from '../store/useSessionStore.js';

type AdminTab = 'stores' | 'reports' | 'users' | 'events';

export function AdminPanelModal() {
  const activeModal = useSessionStore((state) => state.activeModal);
  const authUser = useSessionStore((state) => state.authUser);
  const closeModal = useSessionStore((state) => state.closeModal);
  const applyTownState = useSessionStore((state) => state.applyTownState);

  const [tab, setTab] = useState<AdminTab>('stores');
  const [stores, setStores] = useState<AdminStoreReviewItem[]>([]);
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [events, setEvents] = useState<PlazaEventItem[]>([]);
  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evCategory, setEvCategory] = useState('Demo Day');
  const [evStartsAt, setEvStartsAt] = useState('');
  const [evRecurrence, setEvRecurrence] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [s, r, u, e] = await Promise.all([
        fetchAdminStores(),
        fetchAdminReports(),
        fetchAdminUsers(),
        fetchPlazaEvents().catch(() => []),
      ]);
      setStores(s);
      setReports(r);
      setUsers(u);
      setEvents(e);
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar dados de moderação.');
    }
  }, []);

  useEffect(() => {
    if (activeModal === 'admin' && authUser?.role === 'admin') {
      void loadAll();
    }
  }, [activeModal, authUser, loadAll]);

  if (activeModal !== 'admin' || authUser?.role !== 'admin') {
    return null;
  }

  const handleStoreAction = async (
    storeId: string,
    action: 'approve' | 'reject_pending_changes' | 'hide' | 'deactivate',
  ) => {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await applyAdminStoreAction(storeId, action);
      const town = await fetchTownState().catch(() => null);
      if (town) applyTownState(town);
      socketClient.notifyTownStoresChanged();
      setFeedback(`Ação "${action}" aplicada com sucesso.`);
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao executar ação na loja.');
    } finally {
      setBusy(false);
    }
  };

  const handleReportAction = async (reportId: string, status: 'hidden' | 'dismissed') => {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await updateAdminReport(reportId, status);
      setFeedback(`Denúncia marcada como "${status}".`);
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao atualizar denúncia.');
    } finally {
      setBusy(false);
    }
  };

  const handleUserStatus = async (userId: string, status: 'active' | 'suspended') => {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await updateAdminUser(userId, { status });
      setFeedback(`Status da conta alterado para "${status}".`);
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao atualizar conta.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateEvent = async (event: FormEvent) => {
    event.preventDefault();
    if (!evTitle.trim() || !evDesc.trim() || !evStartsAt) {
      setErrorMsg('Preencha título, descrição e data/hora do evento.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const iso = new Date(evStartsAt).toISOString();
      await createPlazaEvent({
        title: evTitle.trim(),
        description: evDesc.trim(),
        category: evCategory.trim() || null,
        startsAt: iso,
        recurrence: evRecurrence.trim() || null,
      });
      setEvTitle('');
      setEvDesc('');
      setEvStartsAt('');
      setEvRecurrence('');
      setFeedback('Evento criado na agenda da Praça Central.');
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao criar evento.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await deletePlazaEvent(eventId);
      setFeedback('Evento removido.');
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao excluir evento.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-panel-title"
    >
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="admin-panel-title" className="text-lg font-bold text-white">
              Painel Admin · Moderação
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Aprove lojas, analise alterações pendentes, resolva denúncias e gerencie contas.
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

        <div className="mt-4 grid grid-cols-4 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('stores')}
            className={`rounded-lg py-1.5 font-semibold ${
              tab === 'stores' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            Lojas ({stores.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('reports')}
            className={`rounded-lg py-1.5 font-semibold ${
              tab === 'reports' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            Denúncias ({reports.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`rounded-lg py-1.5 font-semibold ${
              tab === 'users' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            Contas ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('events')}
            className={`rounded-lg py-1.5 font-semibold ${
              tab === 'events' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            Eventos ({events.length})
          </button>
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

        {tab === 'stores' ? (
          <div className="mt-4 space-y-3">
            {stores.map((store) => (
              <div
                key={store.id}
                className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-white">{store.name}</span>
                    <span className="ml-2 font-mono text-slate-400">/{store.slug}</span>
                    <span className="ml-2 text-slate-400">
                      (Lote {store.lotIndex !== null ? store.lotIndex + 1 : '—'})
                    </span>
                  </div>
                  <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] text-slate-200">
                    {store.status}
                  </span>
                </div>

                <p className="mt-1 text-slate-400">
                  Owner: {store.ownerDisplayName} ({store.ownerEmail}) · Site: {store.websiteUrl}
                </p>

                {store.pendingChanges ? (
                  <pre className="mt-2 overflow-x-auto rounded-lg border border-amber-500/40 bg-amber-950/20 p-2 font-mono text-[11px] text-amber-200">
                    Alterações pendentes: {JSON.stringify(store.pendingChanges)}
                  </pre>
                ) : null}

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStoreAction(store.id, 'approve')}
                    className="rounded-lg bg-emerald-500 px-3 py-1 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    Aprovar
                  </button>
                  {store.pendingChanges ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleStoreAction(store.id, 'reject_pending_changes')}
                      className="rounded-lg border border-amber-500/50 px-3 py-1 text-amber-200 hover:border-amber-400"
                    >
                      Rejeitar alterações
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStoreAction(store.id, 'hide')}
                    className="rounded-lg border border-slate-700 px-3 py-1 text-slate-200 hover:border-slate-500"
                  >
                    Ocultar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStoreAction(store.id, 'deactivate')}
                    className="rounded-lg border border-rose-500/40 px-3 py-1 text-rose-200 hover:border-rose-400"
                  >
                    Desativar
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {tab === 'reports' ? (
          <div className="mt-4 space-y-3">
            {reports.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">Nenhuma denúncia na fila.</p>
            ) : (
              reports.map((report) => (
                <div
                  key={report.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {report.targetType} · {report.targetId}
                    </span>
                    <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300">
                      {report.status}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-300">Motivo: {report.reason}</p>
                  <p className="mt-1 text-slate-400">Contexto: {report.contextSnapshot}</p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReportAction(report.id, 'hidden')}
                      className="rounded-lg bg-rose-500 px-3 py-1 font-semibold text-white hover:bg-rose-400"
                    >
                      Ocultar alvo
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReportAction(report.id, 'dismissed')}
                      className="rounded-lg border border-slate-700 px-3 py-1 text-slate-200 hover:border-slate-500"
                    >
                      Dispensar
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : null}

        {tab === 'users' ? (
          <div className="mt-4 space-y-2.5">
            {users.map((user) => (
              <div
                key={user.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-white">
                    {user.displayName}{' '}
                    <span className="font-normal text-slate-400">({user.email})</span>
                  </p>
                  <p className="mt-0.5 text-slate-400">
                    Role: {user.role} · Verificado: {user.emailVerified ? 'sim' : 'não'} · Lojas:{' '}
                    {user.storeCount} · Status: {user.status}
                  </p>
                </div>
                {user.role !== 'admin' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleUserStatus(
                        user.id,
                        user.status === 'active' ? 'suspended' : 'active',
                      )
                    }
                    className={`rounded-lg border px-3 py-1 font-semibold ${
                      user.status === 'active'
                        ? 'border-rose-500/40 text-rose-200 hover:border-rose-400'
                        : 'border-emerald-500/40 text-emerald-200 hover:border-emerald-400'
                    }`}
                  >
                    {user.status === 'active' ? 'Suspender' : 'Reativar'}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {tab === 'events' ? (
          <div className="mt-4 space-y-4 text-xs">
            <form
              onSubmit={handleCreateEvent}
              className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5"
            >
              <p className="font-semibold text-white">Agendar novo evento na Praça Central</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={evTitle}
                  onChange={(event) => setEvTitle(event.target.value)}
                  placeholder="Título do evento"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
                />
                <input
                  type="text"
                  value={evCategory}
                  onChange={(event) => setEvCategory(event.target.value)}
                  placeholder="Categoria (ex.: Demo Day)"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
                />
                <input
                  type="datetime-local"
                  required
                  value={evStartsAt}
                  onChange={(event) => setEvStartsAt(event.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
                />
                <input
                  type="text"
                  value={evRecurrence}
                  onChange={(event) => setEvRecurrence(event.target.value)}
                  placeholder="Recorrência (opcional, ex.: Semanal · Quintas 18h)"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
                />
              </div>
              <textarea
                rows={2}
                required
                value={evDesc}
                onChange={(event) => setEvDesc(event.target.value)}
                placeholder="Descrição curta do encontro..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-sky-500 px-4 py-1.5 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  Criar evento
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3"
                >
                  <div>
                    <p className="font-semibold text-white">{ev.title}</p>
                    <p className="text-slate-400">
                      {ev.recurrence ? `${ev.recurrence} · ` : ''}
                      {ev.category ?? 'Evento'} · {new Date(ev.startsAt).toLocaleString('pt-BR')}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteEvent(ev.id)}
                    className="rounded-lg border border-rose-500/40 px-2.5 py-1 text-rose-200 hover:border-rose-400"
                  >
                    Excluir
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
