import {
  type AdminReportAction,
  type AdminReportItem,
  type AdminStoreAction,
  type AdminStoreReviewItem,
  type AdminUserSummary,
  COMMUNITY_TOPIC_LABELS,
  COMMUNITY_TOPICS,
  type CommunityTopic,
  EVENT_DEFAULT_DURATION_MINUTES,
  EVENT_FORMAT_LABELS,
  EVENT_FORMATS,
  EVENT_MAX_DURATION_MINUTES,
  EVENT_MIN_DURATION_MINUTES,
  EVENT_TIMEZONE,
  EVENT_VENUE_KINDS,
  EVENT_VENUE_LABELS,
  type EventFormat,
  type EventVenueKind,
  formatDateTimeSaoPaulo,
  normalizeEventStartsAtIso,
  type PlazaEventItem,
  PRODUCT_STAGE_LABELS,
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
  const [evFormat, setEvFormat] = useState<EventFormat>('encontro_comunidade');
  const [evTopic, setEvTopic] = useState<CommunityTopic | ''>('');
  const [evDuration, setEvDuration] = useState<number>(EVENT_DEFAULT_DURATION_MINUTES);
  const [evVenueKind, setEvVenueKind] = useState<EventVenueKind>('plaza_mesa_1');
  const [evVenueStoreSlug, setEvVenueStoreSlug] = useState('');
  const [evExternalUrl, setEvExternalUrl] = useState('');
  const [rejectingStoreId, setRejectingStoreId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [reportReasons, setReportReasons] = useState<Record<string, string>>({});
  const [reportDurations, setReportDurations] = useState<Record<string, number>>({});
  const [reportTargetKeys, setReportTargetKeys] = useState<Record<string, string>>({});
  const [suspendingUserId, setSuspendingUserId] = useState<string | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendDuration, setSuspendDuration] = useState<number>(1440);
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

  const handleStoreAction = async (storeId: string, action: AdminStoreAction, reason?: string) => {
    if (action === 'reject' && (!reason || reason.trim().length < 3)) {
      setErrorMsg('Informe o motivo da rejeição (mínimo 3 caracteres).');
      return;
    }
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await applyAdminStoreAction(storeId, action, reason?.trim());
      const town = await fetchTownState().catch(() => null);
      if (town) applyTownState(town);
      socketClient.notifyTownStoresChanged();
      if (action === 'reject') {
        setRejectingStoreId(null);
        setRejectReason('');
        setFeedback('Loja rejeitada, lote liberado e dono notificado por e-mail.');
      } else {
        setFeedback(`Ação "${action}" aplicada com sucesso.`);
      }
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao executar ação na loja.');
    } finally {
      setBusy(false);
    }
  };

  const handleReportAction = async (report: AdminReportItem, action: AdminReportAction) => {
    const customReason = (reportReasons[report.id] ?? '').trim();
    const effectiveReason = customReason || report.reason;
    const durationMinutes = reportDurations[report.id] ?? 1440;
    const manualTargetKey = (reportTargetKeys[report.id] ?? '').trim();
    const resolvedTargetKey = report.targetActorKey || manualTargetKey;

    if (
      (action === 'kick' || action === 'suspend') &&
      report.targetType === 'voice_call' &&
      !resolvedTargetKey
    ) {
      setErrorMsg(
        'Informe o ID/actorKey do participante alvo antes de expulsar ou suspender nesta denúncia de voz.',
      );
      return;
    }

    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await updateAdminReport(report.id, {
        action,
        ...(action === 'kick' || action === 'suspend' ? { reason: effectiveReason } : {}),
        ...(action === 'suspend' ? { durationMinutes } : {}),
        ...(report.targetType === 'voice_call' && manualTargetKey
          ? { targetActorKey: manualTargetKey }
          : {}),
      });
      setFeedback(
        action === 'kick'
          ? 'Usuário expulso e denúncia encerrada.'
          : action === 'suspend'
            ? 'Suspensão temporária aplicada e denúncia encerrada.'
            : action === 'hide'
              ? 'Alvo ocultado e denúncia encerrada.'
              : 'Denúncia dispensada.',
      );
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao atualizar denúncia.');
    } finally {
      setBusy(false);
    }
  };

  const handleUserStatus = async (
    userId: string,
    status: 'active' | 'suspended',
    reason?: string,
    durationMinutes?: number,
  ) => {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await updateAdminUser(userId, {
        status,
        ...(status === 'suspended' && reason?.trim() ? { reason: reason.trim() } : {}),
        ...(status === 'suspended' && durationMinutes && durationMinutes > 0
          ? { durationMinutes }
          : {}),
      });
      setSuspendingUserId(null);
      setSuspendReason('');
      setFeedback(`Status da conta alterado para "${status}".`);
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao atualizar conta.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleHost = async (user: AdminUserSummary) => {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const nextHost = !user.isHost;
      await updateAdminUser(user.id, { isHost: nextHost });
      setFeedback(
        nextHost
          ? `Selo Anfitrião concedido para ${user.displayName}.`
          : `Selo Anfitrião removido de ${user.displayName}.`,
      );
      await loadAll();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao atualizar selo de anfitrião.');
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
      const iso = normalizeEventStartsAtIso(evStartsAt);
      if (!iso) {
        setErrorMsg('Data/hora inválida.');
        setBusy(false);
        return;
      }
      await createPlazaEvent({
        title: evTitle.trim(),
        description: evDesc.trim(),
        category: evCategory.trim() || null,
        startsAt: iso,
        recurrence: evRecurrence.trim() || null,
        format: evFormat,
        topic: evTopic || null,
        durationMinutes: evDuration,
        timezone: EVENT_TIMEZONE,
        venueKind: evVenueKind,
        venueStoreSlug: evVenueKind === 'store_office' ? evVenueStoreSlug || null : null,
        externalUrl: evExternalUrl.trim() || null,
      });
      setEvTitle('');
      setEvDesc('');
      setEvStartsAt('');
      setEvRecurrence('');
      setEvExternalUrl('');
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
            <div
              role="note"
              className="rounded-xl border border-amber-500/50 bg-amber-950/35 px-3.5 py-2.5 text-xs leading-relaxed text-amber-100"
            >
              <strong>Atenção:</strong> o SaaS Town não verifica posse do domínio informado —
              confira o site e a legitimidade antes de aprovar.
            </div>

            {stores.map((store) => {
              const isRejecting = rejectingStoreId === store.id;
              return (
                <div
                  key={store.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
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

                  <p className="mt-1 break-words text-slate-400">
                    Owner: {store.ownerDisplayName} ({store.ownerEmail}) · Site: {store.websiteUrl}
                  </p>

                  {store.productStage ||
                  store.whatILearned ||
                  store.whereImStuck ||
                  store.partnershipOffer ||
                  store.partnershipSeek ? (
                    <div className="mt-2 space-y-1 rounded-lg border border-slate-800 bg-slate-900/70 p-2 text-[11px] text-slate-200">
                      <p className="font-semibold text-emerald-300">Apresentação da loja:</p>
                      {store.productStage ? (
                        <p>
                          <strong>Fase:</strong> {PRODUCT_STAGE_LABELS[store.productStage]}
                        </p>
                      ) : null}
                      {store.whatILearned ? (
                        <p>
                          <strong>O que aprendi:</strong> {store.whatILearned}
                        </p>
                      ) : null}
                      {store.whereImStuck ? (
                        <p>
                          <strong>Onde estou travado:</strong> {store.whereImStuck}
                        </p>
                      ) : null}
                      {store.partnershipOffer ? (
                        <p>
                          <strong>Oferece em parcerias:</strong> {store.partnershipOffer}
                        </p>
                      ) : null}
                      {store.partnershipSeek ? (
                        <p>
                          <strong>Procura em parcerias:</strong> {store.partnershipSeek}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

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
                    {store.status === 'pending' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRejectingStoreId(isRejecting ? null : store.id);
                          setRejectReason('');
                        }}
                        className="rounded-lg border border-rose-500/60 bg-rose-950/30 px-3 py-1 font-semibold text-rose-200 hover:border-rose-400"
                      >
                        Rejeitar loja
                      </button>
                    ) : null}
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

                  {isRejecting ? (
                    <div className="mt-3 space-y-2 rounded-lg border border-rose-500/40 bg-rose-950/20 p-3">
                      <p className="text-[11px] text-rose-100">
                        O lote será liberado imediatamente e o dono será notificado por e-mail.
                      </p>
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(event) => setRejectReason(event.target.value)}
                        placeholder="Motivo obrigatório da rejeição..."
                        aria-label="Motivo da rejeição"
                        className="w-full rounded-lg border border-rose-500/40 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-rose-400 focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy || rejectReason.trim().length < 3}
                          onClick={() => void handleStoreAction(store.id, 'reject', rejectReason)}
                          className="rounded-lg bg-rose-500 px-3 py-1 font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                        >
                          Confirmar rejeição
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingStoreId(null);
                            setRejectReason('');
                          }}
                          className="rounded-lg border border-slate-700 px-3 py-1 text-slate-300"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {tab === 'reports' ? (
          <div className="mt-4 space-y-3">
            {reports.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">Nenhuma denúncia na fila.</p>
            ) : (
              reports.map((report) => {
                const isPersonTarget =
                  report.targetType === 'user' ||
                  report.targetType === 'chat_message' ||
                  report.targetType === 'voice_call';
                return (
                  <div
                    key={report.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="break-words font-semibold text-white">
                        {report.targetType} · {report.targetId}
                      </span>
                      <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300">
                        {report.resolutionAction
                          ? `${report.status} (${report.resolutionAction})`
                          : report.status}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-300">Motivo: {report.reason}</p>
                    <p className="mt-1 break-words text-slate-400">
                      Contexto: {report.contextSnapshot}
                    </p>
                    {isPersonTarget ? (
                      <div className="mt-2.5 space-y-2">
                        {report.targetType === 'voice_call' && !report.targetActorKey ? (
                          <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 p-2">
                            <p className="mb-1 text-[11px] text-amber-200">
                              Esta denúncia de chamada não identificou um participante específico.
                              Informe o ID/actorKey do alvo para expulsar ou suspender:
                            </p>
                            <input
                              type="text"
                              value={reportTargetKeys[report.id] ?? ''}
                              onChange={(event) =>
                                setReportTargetKeys((prev) => ({
                                  ...prev,
                                  [report.id]: event.target.value,
                                }))
                              }
                              placeholder="Ex.: guest:... ou userId"
                              aria-label={`ID/actorKey do alvo para ${report.id}`}
                              className="w-full rounded-lg border border-amber-500/40 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
                            />
                          </div>
                        ) : null}
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            value={reportReasons[report.id] ?? ''}
                            onChange={(event) =>
                              setReportReasons((prev) => ({
                                ...prev,
                                [report.id]: event.target.value,
                              }))
                            }
                            placeholder="Motivo da ação (opcional, usa o relato se vazio)"
                            aria-label={`Motivo da moderação para ${report.id}`}
                            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          />
                          <select
                            aria-label={`Duração da suspensão para ${report.id}`}
                            value={reportDurations[report.id] ?? 1440}
                            onChange={(event) =>
                              setReportDurations((prev) => ({
                                ...prev,
                                [report.id]: Number(event.target.value),
                              }))
                            }
                            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                          >
                            <option value={60}>Suspender por 1 hora</option>
                            <option value={1440}>Suspender por 24 horas</option>
                            <option value={10080}>Suspender por 7 dias</option>
                          </select>
                        </div>
                      </div>
                    ) : null}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {isPersonTarget ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReportAction(report, 'kick')}
                            className="rounded-lg bg-amber-500 px-3 py-1 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                          >
                            Expulsar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReportAction(report, 'suspend')}
                            className="rounded-lg bg-rose-500 px-3 py-1 font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                          >
                            Suspender temporariamente
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReportAction(report, 'hide')}
                          className="rounded-lg bg-rose-500 px-3 py-1 font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                        >
                          Ocultar alvo
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReportAction(report, 'dismiss')}
                        className="rounded-lg border border-slate-700 px-3 py-1 text-slate-200 hover:border-slate-500"
                      >
                        Dispensar
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : null}

        {tab === 'users' ? (
          <div className="mt-4 space-y-2.5">
            {users.map((user) => {
              const isSuspending = suspendingUserId === user.id;
              return (
                <div
                  key={user.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 break-words font-semibold text-white">
                        <span>{user.displayName}</span>
                        {user.isHost ? (
                          <span className="rounded-full border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                            ★ Anfitrião
                          </span>
                        ) : null}
                        <span className="font-normal text-slate-400">({user.email})</span>
                      </p>
                      <p className="mt-0.5 text-slate-400">
                        Role: {user.role} · Verificado: {user.emailVerified ? 'sim' : 'não'} ·
                        Lojas: {user.storeCount} · Status: {user.status}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleHost(user)}
                        className={`rounded-lg border px-3 py-1 font-semibold ${
                          user.isHost
                            ? 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:border-amber-400'
                            : 'border-slate-700 text-slate-200 hover:border-amber-400 hover:text-amber-200'
                        }`}
                      >
                        {user.isHost ? 'Remover Anfitrião' : 'Conceder Anfitrião'}
                      </button>
                      {user.role !== 'admin' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (user.status === 'active') {
                              setSuspendingUserId(isSuspending ? null : user.id);
                              setSuspendReason('');
                            } else {
                              void handleUserStatus(user.id, 'active');
                            }
                          }}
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
                  </div>
                  {isSuspending ? (
                    <div className="mt-2.5 space-y-2 rounded-lg border border-rose-500/35 bg-rose-950/20 p-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={suspendReason}
                          onChange={(event) => setSuspendReason(event.target.value)}
                          placeholder="Motivo da suspensão (opcional)"
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                        />
                        <select
                          value={suspendDuration}
                          onChange={(event) => setSuspendDuration(Number(event.target.value))}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                        >
                          <option value={0}>Por tempo indeterminado</option>
                          <option value={60}>1 hora</option>
                          <option value={1440}>24 horas</option>
                          <option value={10080}>7 dias</option>
                        </select>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleUserStatus(
                              user.id,
                              'suspended',
                              suspendReason,
                              suspendDuration,
                            )
                          }
                          className="rounded-lg bg-rose-500 px-3 py-1 font-semibold text-white hover:bg-rose-400"
                        >
                          Confirmar suspensão
                        </button>
                        <button
                          type="button"
                          onClick={() => setSuspendingUserId(null)}
                          className="rounded-lg border border-slate-700 px-3 py-1 text-slate-300"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {tab === 'events' ? (
          <div className="mt-4 space-y-4 text-xs">
            <form
              onSubmit={handleCreateEvent}
              className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5"
            >
              <p className="font-semibold text-white">
                Agendar novo encontro ({EVENT_TIMEZONE} · Brasília)
              </p>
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
                <select
                  value={evFormat}
                  onChange={(event) => setEvFormat(event.target.value as EventFormat)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
                >
                  {EVENT_FORMATS.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {EVENT_FORMAT_LABELS[fmt]}
                    </option>
                  ))}
                </select>
                <select
                  value={evTopic}
                  onChange={(event) => setEvTopic(event.target.value as CommunityTopic | '')}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
                >
                  <option value="">Sem tema específico</option>
                  {COMMUNITY_TOPICS.map((t) => (
                    <option key={t} value={t}>
                      {COMMUNITY_TOPIC_LABELS[t]}
                    </option>
                  ))}
                </select>
                <select
                  value={evVenueKind}
                  onChange={(event) => setEvVenueKind(event.target.value as EventVenueKind)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
                >
                  {EVENT_VENUE_KINDS.map((vk) => (
                    <option key={vk} value={vk}>
                      {EVENT_VENUE_LABELS[vk]}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={EVENT_MIN_DURATION_MINUTES}
                  max={EVENT_MAX_DURATION_MINUTES}
                  value={evDuration}
                  onChange={(event) => setEvDuration(Number(event.target.value))}
                  placeholder="Duração (min)"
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
              {evVenueKind === 'store_office' ? (
                <select
                  value={evVenueStoreSlug}
                  onChange={(event) => setEvVenueStoreSlug(event.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
                >
                  <option value="">Selecione a loja anfitriã...</option>
                  {stores
                    .filter((s) => s.status === 'approved' || s.isDemo)
                    .map((s) => (
                      <option key={s.id} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                </select>
              ) : null}
              <input
                type="url"
                value={evExternalUrl}
                onChange={(event) => setEvExternalUrl(event.target.value)}
                placeholder="Link externo opcional (ex.: Meet para > 5 pessoas)"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
              />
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
                      {EVENT_FORMAT_LABELS[ev.format]} · {ev.venueLabel} ·{' '}
                      {formatDateTimeSaoPaulo(ev.startsAt)} (Brasília) · {ev.rsvpCount} conf.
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
