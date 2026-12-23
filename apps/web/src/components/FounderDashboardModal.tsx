import {
  type DashboardPeriod,
  type FacadeStyle,
  type FounderStoreRecord,
  PRODUCT_STAGE_LABELS,
  PRODUCT_STAGES,
  type ProductStage,
  STORE_PRESENTATION_LONG_MAX,
  STORE_PRESENTATION_PARTNERSHIP_MAX,
  type StoreDashboardResponse,
} from '@saas-town/shared';

export function buildLiveBadgeSnippet(origin: string, slug: string, name: string): string {
  const safeOrigin = origin.replace(/\/+$/, '');
  const encodedSlug = encodeURIComponent(slug);
  const escapedName = name
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return `<a href="${safeOrigin}/loja/${encodedSlug}" target="_blank" rel="noopener noreferrer"><img src="${safeOrigin}/embed/badge/${encodedSlug}" alt="${escapedName} na SaaS Town" /></a>`;
}

import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  deactivateFounderStore,
  fetchFounderStores,
  fetchStoreDashboard,
  fetchTownState,
  moderateStoreQuestion,
  updateFounderStore,
  uploadStoreLogo,
  validateLogoFileClient,
} from '../network/apiClient.js';
import { socketClient } from '../network/socketClient.js';
import { useSessionStore } from '../store/useSessionStore.js';

type DashboardTab = 'metrics' | 'inbox' | 'edit';

function statusBadge(store: FounderStoreRecord): { text: string; className: string } {
  if (store.status === 'approved' && store.pendingChanges) {
    return {
      text: 'Alterações pendentes',
      className: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
    };
  }
  switch (store.status) {
    case 'approved':
      return {
        text: 'Aprovada',
        className: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
      };
    case 'pending':
      return {
        text: 'Em revisão',
        className: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
      };
    case 'hidden':
      return {
        text: 'Oculta',
        className: 'border-rose-400/50 bg-rose-500/15 text-rose-200',
      };
    default:
      return {
        text: 'Inativa',
        className: 'border-slate-600 bg-slate-800 text-slate-300',
      };
  }
}

export function FounderDashboardModal() {
  const activeModal = useSessionStore((state) => state.activeModal);
  const authUser = useSessionStore((state) => state.authUser);
  const features = useSessionStore((state) => state.features);
  const closeModal = useSessionStore((state) => state.closeModal);
  const openModal = useSessionStore((state) => state.openModal);
  const applyTownState = useSessionStore((state) => state.applyTownState);
  const setFounderStoresCount = useSessionStore((state) => state.setFounderStoresCount);

  const [stores, setStores] = useState<FounderStoreRecord[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<StoreDashboardResponse | null>(null);
  const [tab, setTab] = useState<DashboardTab>('metrics');
  const [period, setPeriod] = useState<DashboardPeriod>('7d');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reply draft per inbox item
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Edit form fields
  const [editName, setEditName] = useState('');
  const [editTagline, setEditTagline] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editWebsiteUrl, setEditWebsiteUrl] = useState('');
  const [editDemoUrl, setEditDemoUrl] = useState('');
  const [editAccentColor, setEditAccentColor] = useState('#3b82f6');
  const [editFacadeStyle, setEditFacadeStyle] = useState<FacadeStyle>('brick');
  const [editCouponDesc, setEditCouponDesc] = useState('');
  const [editCouponCode, setEditCouponCode] = useState('');
  const [editProductStage, setEditProductStage] = useState<ProductStage | ''>('');
  const [editWhatILearned, setEditWhatILearned] = useState('');
  const [editWhereImStuck, setEditWhereImStuck] = useState('');
  const [editPartnershipOffer, setEditPartnershipOffer] = useState('');
  const [editPartnershipSeek, setEditPartnershipSeek] = useState('');
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const loadStores = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchFounderStores();
      setStores(list);
      setFounderStoresCount(list.length);
      setSelectedStoreId((prev) =>
        prev && list.some((s) => s.id === prev) ? prev : (list[0]?.id ?? null),
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar suas lojas.');
    } finally {
      setLoading(false);
    }
  }, [setFounderStoresCount]);

  const loadDashboard = useCallback(async (storeId: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchStoreDashboard(storeId);
      setDashboard(data);
      setEditName(data.store.name);
      setEditTagline(data.store.tagline);
      setEditDescription(data.store.description);
      setEditWebsiteUrl(data.store.websiteUrl);
      setEditDemoUrl(data.store.demoUrl ?? '');
      setEditAccentColor(data.store.accentColor);
      setEditFacadeStyle(data.store.facadeStyle ?? 'brick');
      setEditCouponDesc(data.store.couponDescription ?? '');
      setEditCouponCode(data.store.couponCode ?? '');
      setEditProductStage(data.store.productStage ?? '');
      setEditWhatILearned(data.store.whatILearned ?? '');
      setEditWhereImStuck(data.store.whereImStuck ?? '');
      setEditPartnershipOffer(data.store.partnershipOffer ?? '');
      setEditPartnershipSeek(data.store.partnershipSeek ?? '');
      setConfirmDeactivate(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao carregar painel da loja.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeModal === 'founder_dashboard' && authUser) {
      void loadStores();
    }
  }, [activeModal, authUser, loadStores]);

  useEffect(() => {
    if (activeModal === 'founder_dashboard' && selectedStoreId) {
      void loadDashboard(selectedStoreId);
    }
  }, [activeModal, selectedStoreId, loadDashboard]);

  if (activeModal !== 'founder_dashboard' || !authUser) {
    return null;
  }

  const activeStore = dashboard?.store ?? stores.find((s) => s.id === selectedStoreId) ?? null;
  const metrics = dashboard?.periods[period];
  const visibleInbox = (dashboard?.inbox ?? []).filter(
    (item) => features.privateLeads || item.kind !== 'lead',
  );

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeStore) return;
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await updateFounderStore(activeStore.id, {
        name: editName.trim(),
        tagline: editTagline.trim(),
        description: editDescription.trim(),
        websiteUrl: editWebsiteUrl.trim(),
        demoUrl: editDemoUrl.trim() || null,
        accentColor: editAccentColor,
        facadeStyle: editFacadeStyle,
        productStage: editProductStage || null,
        whatILearned: editWhatILearned.trim() || null,
        whereImStuck: editWhereImStuck.trim() || null,
        partnershipOffer: editPartnershipOffer.trim() || null,
        partnershipSeek: editPartnershipSeek.trim() || null,
        ...(features.coupons
          ? {
              couponDescription: editCouponDesc.trim() || null,
              couponCode: editCouponCode.trim() || null,
            }
          : {}),
      });
      setFeedback(
        res.pendingReview
          ? 'Salvo! Alterações em nome/URL entraram em revisão mantendo a versão aprovada no ar.'
          : 'Alterações aplicadas ao vivo na loja!',
      );
      await loadStores();
      await loadDashboard(activeStore.id);
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao salvar alterações.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !activeStore) return;
    const err = validateLogoFileClient(file);
    if (err) {
      setErrorMsg(err);
      event.target.value = '';
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await uploadStoreLogo(activeStore.id, file);
      setFeedback(
        res.pendingReview
          ? 'Novo logo enviado para revisão mantendo o logo atual no ar.'
          : 'Logo atualizado com sucesso!',
      );
      await loadDashboard(activeStore.id);
    } catch (uploadErr: unknown) {
      setErrorMsg(uploadErr instanceof ApiError ? uploadErr.message : 'Falha ao enviar logo.');
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  };

  const handleDeactivate = async () => {
    if (!activeStore) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await deactivateFounderStore(activeStore.id);
      const town = await fetchTownState().catch(() => null);
      if (town) applyTownState(town);
      socketClient.notifyTownStoresChanged();
      setFeedback('Loja desativada e lote liberado na Rua 1.');
      setConfirmDeactivate(false);
      await loadStores();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao desativar loja.');
    } finally {
      setBusy(false);
    }
  };

  const handleInboxAction = async (
    itemId: string,
    payload: { answer?: string; status?: 'handled'; isHidden?: boolean },
  ) => {
    if (!activeStore) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await moderateStoreQuestion(itemId, payload);
      setReplyDrafts((prev) => ({ ...prev, [itemId]: '' }));
      await loadDashboard(activeStore.id);
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao atualizar item.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPublicLink = async () => {
    if (!activeStore) return;
    const url = `${window.location.origin}/loja/${activeStore.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setFeedback(`Link copiado: ${url}`);
    } catch {
      setFeedback(`Link público: ${url}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="founder-dash-title"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="founder-dash-title" className="text-lg font-bold text-white">
              Painel do Founder
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {features.privateLeads
                ? 'Acompanhe métricas, responda perguntas, atenda leads privados e gerencie sua loja.'
                : 'Acompanhe métricas, responda perguntas públicas e gerencie sua loja.'}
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

        {stores.length === 0 && !loading ? (
          <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-950/60 p-6 text-center">
            <p className="text-sm font-medium text-slate-200">
              Você ainda não cadastrou nenhuma loja SaaS.
            </p>
            <button
              type="button"
              onClick={() => openModal('create_store')}
              className="mt-4 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              + Cadastrar meu primeiro SaaS
            </button>
          </div>
        ) : (
          <>
            {/* Seletor de loja (até 2 por conta) */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {stores.map((store) => {
                  const badge = statusBadge(store);
                  const selected = store.id === selectedStoreId;
                  return (
                    <button
                      key={store.id}
                      type="button"
                      onClick={() => setSelectedStoreId(store.id)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        selected
                          ? 'border-sky-400 bg-sky-500/15 text-white'
                          : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <span>{store.name}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] ${badge.className}`}
                      >
                        {badge.text}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => openModal('create_store')}
                className="rounded-xl border border-sky-500/50 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/15"
              >
                + Nova loja
              </button>
            </div>

            {/* Abas do painel */}
            <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
              <button
                type="button"
                onClick={() => setTab('metrics')}
                className={`rounded-lg py-1.5 font-semibold ${
                  tab === 'metrics' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                Métricas
              </button>
              <button
                type="button"
                onClick={() => setTab('inbox')}
                className={`rounded-lg py-1.5 font-semibold ${
                  tab === 'inbox' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                Caixa de Entrada ({visibleInbox.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('edit')}
                className={`rounded-lg py-1.5 font-semibold ${
                  tab === 'edit' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                Editar &amp; Divulgar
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

            {/* Aba Métricas */}
            {tab === 'metrics' && metrics ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">Período</span>
                  <div className="flex gap-1.5">
                    {(['7d', '30d', 'total'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPeriod(p)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          period === p
                            ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                            : 'border-slate-700 bg-slate-950 text-slate-400'
                        }`}
                      >
                        {p === 'total' ? 'Total' : p}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    { label: 'Visitas na loja', value: String(metrics.visits) },
                    { label: 'Cliques em outdoor', value: String(metrics.outdoorClicks) },
                    { label: 'Cliques em demo', value: String(metrics.demoClicks) },
                    { label: 'Cliques no site', value: String(metrics.websiteClicks) },
                    { label: 'Recomendações', value: String(metrics.recommendations) },
                    ...(features.coupons
                      ? [{ label: 'Cupons resgatados', value: String(metrics.couponClaims) }]
                      : []),
                    ...(features.privateLeads
                      ? [{ label: 'Leads privados', value: String(metrics.leads) }]
                      : []),
                    ...(features.conversionMetrics
                      ? [
                          {
                            label: 'Taxa visita → lead',
                            value: `${metrics.visitToLeadRate}%`,
                            highlight: true,
                          },
                        ]
                      : []),
                  ].map((card) => (
                    <div
                      key={card.label}
                      className={`rounded-xl border p-3 ${
                        card.highlight
                          ? 'border-emerald-500/40 bg-emerald-950/25'
                          : 'border-slate-800 bg-slate-950/70'
                      }`}
                    >
                      <p className="text-[11px] text-slate-400">{card.label}</p>
                      <p className="mt-1 text-lg font-bold text-white">{card.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Aba Caixa de Entrada */}
            {tab === 'inbox' && dashboard ? (
              <div className="mt-4 space-y-3">
                {visibleInbox.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    {features.privateLeads
                      ? 'Nenhuma pergunta ou lead recebido ainda.'
                      : 'Nenhuma pergunta recebida ainda.'}
                  </p>
                ) : (
                  visibleInbox.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              item.kind === 'lead'
                                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                                : 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                            }`}
                          >
                            {item.kind === 'lead' ? 'Lead privado' : 'Pergunta pública'}
                          </span>
                          <span className="font-semibold text-white">{item.authorName}</span>
                          {item.shareEmail && item.contactEmail ? (
                            <span className="font-mono text-[11px] text-emerald-300">
                              {item.contactEmail}
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          Status: {item.status} {item.isHidden ? '(oculto)' : ''}
                        </span>
                      </div>

                      <p className="mt-2 text-slate-200">{item.message}</p>

                      {item.answer ? (
                        <p className="mt-2 rounded-lg border border-slate-800 bg-slate-900 p-2 text-sky-200">
                          <strong>Sua resposta:</strong> {item.answer}
                        </p>
                      ) : null}

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {item.kind === 'question' ? (
                          <>
                            <input
                              type="text"
                              value={replyDrafts[item.id] ?? ''}
                              onChange={(event) =>
                                setReplyDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: event.target.value,
                                }))
                              }
                              placeholder="Responder pergunta pública..."
                              className="min-w-[180px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={busy || !(replyDrafts[item.id] ?? '').trim()}
                              onClick={() =>
                                void handleInboxAction(item.id, {
                                  answer: (replyDrafts[item.id] ?? '').trim(),
                                })
                              }
                              className="rounded-lg bg-sky-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                            >
                              Responder
                            </button>
                          </>
                        ) : null}

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleInboxAction(item.id, { status: 'handled' })}
                          className="rounded-lg border border-emerald-500/40 px-2.5 py-1.5 text-emerald-200 hover:border-emerald-400"
                        >
                          Marcar atendido
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleInboxAction(item.id, { isHidden: true })}
                          className="rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-rose-200 hover:border-rose-400"
                        >
                          Ocultar conteúdo abusivo
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {/* Aba Editar & Divulgar */}
            {tab === 'edit' && activeStore ? (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
                  <span>
                    Link público: <code className="text-sky-300">/loja/{activeStore.slug}</code>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPublicLink()}
                    className="rounded-lg bg-slate-800 px-3 py-1 font-semibold text-white hover:bg-slate-700"
                  >
                    Copiar link
                  </button>
                </div>

                {/* Selo ao Vivo Embeddable */}
                <div className="space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-200">
                      Selo ao Vivo para seu Site
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const snippet = buildLiveBadgeSnippet(
                          window.location.origin,
                          activeStore.slug,
                          activeStore.name,
                        );
                        void navigator.clipboard?.writeText(snippet).catch(() => {});
                        setFeedback('Snippet HTML do selo copiado!');
                      }}
                      className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      Copiar snippet HTML
                    </button>
                  </div>
                  <img
                    src={`/embed/badge/${encodeURIComponent(activeStore.slug)}`}
                    alt={`${activeStore.name} na SaaS Town`}
                    className="h-7 rounded"
                  />
                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] text-slate-300">
                    {buildLiveBadgeSnippet(
                      window.location.origin,
                      activeStore.slug,
                      activeStore.name,
                    )}
                  </pre>
                </div>

                <p className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
                  Alterações de frase e cor entram no ar na hora. Alterações de{' '}
                  <strong>nome, logo, URLs ou campos de apresentação para a comunidade</strong> em
                  lojas aprovadas vão para revisão (mantendo a versão aprovada no ar até aprovação).
                </p>

                <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="edit-name" className="block font-medium text-slate-200">
                        Nome
                      </label>
                      <input
                        id="edit-name"
                        type="text"
                        value={editName}
                        onChange={(event) => setEditName(event.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-color" className="block font-medium text-slate-200">
                        Cor da fachada
                      </label>
                      <input
                        id="edit-color"
                        type="color"
                        value={editAccentColor}
                        onChange={(event) => setEditAccentColor(event.target.value)}
                        className="mt-1 h-8 w-16 rounded border border-slate-700 bg-slate-950"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="edit-facade" className="block font-medium text-slate-200">
                      Estilo de fachada
                    </label>
                    <select
                      id="edit-facade"
                      value={editFacadeStyle}
                      onChange={(event) => setEditFacadeStyle(event.target.value as FacadeStyle)}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                    >
                      <option value="brick">Loja Urbana de Tijolo</option>
                      <option value="corporate_tower">Torre Corporativa de Vidro</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="edit-tagline" className="block font-medium text-slate-200">
                      Frase de valor
                    </label>
                    <input
                      id="edit-tagline"
                      type="text"
                      value={editTagline}
                      onChange={(event) => setEditTagline(event.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-desc" className="block font-medium text-slate-200">
                      Descrição
                    </label>
                    <textarea
                      id="edit-desc"
                      rows={3}
                      value={editDescription}
                      onChange={(event) => setEditDescription(event.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="edit-web" className="block font-medium text-slate-200">
                        URL do site
                      </label>
                      <input
                        id="edit-web"
                        type="url"
                        value={editWebsiteUrl}
                        onChange={(event) => setEditWebsiteUrl(event.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-demo" className="block font-medium text-slate-200">
                        URL de demo
                      </label>
                      <input
                        id="edit-demo"
                        type="url"
                        value={editDemoUrl}
                        onChange={(event) => setEditDemoUrl(event.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                      />
                    </div>
                  </div>

                  {features.coupons ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="edit-coupon-desc"
                          className="block font-medium text-slate-200"
                        >
                          Descrição do cupom
                        </label>
                        <input
                          id="edit-coupon-desc"
                          type="text"
                          value={editCouponDesc}
                          onChange={(event) => setEditCouponDesc(event.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="edit-coupon-code"
                          className="block font-medium text-slate-200"
                        >
                          Código do cupom
                        </label>
                        <input
                          id="edit-coupon-code"
                          type="text"
                          value={editCouponCode}
                          onChange={(event) => setEditCouponCode(event.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-white"
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-slate-950/60 p-3">
                    <p className="font-semibold text-emerald-200">
                      Apresentação para a Comunidade (opcional)
                    </p>
                    <div>
                      <label htmlFor="edit-stage" className="block font-medium text-slate-200">
                        Fase do produto
                      </label>
                      <select
                        id="edit-stage"
                        value={editProductStage}
                        onChange={(event) =>
                          setEditProductStage(event.target.value as ProductStage | '')
                        }
                        className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                      >
                        <option value="">Não informar</option>
                        {PRODUCT_STAGES.map((stage) => (
                          <option key={stage} value={stage}>
                            {PRODUCT_STAGE_LABELS[stage]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="edit-learned" className="block font-medium text-slate-200">
                          O que aprendi
                        </label>
                        <textarea
                          id="edit-learned"
                          rows={2}
                          maxLength={STORE_PRESENTATION_LONG_MAX}
                          value={editWhatILearned}
                          onChange={(event) => setEditWhatILearned(event.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label htmlFor="edit-stuck" className="block font-medium text-slate-200">
                          Onde estou travado
                        </label>
                        <textarea
                          id="edit-stuck"
                          rows={2}
                          maxLength={STORE_PRESENTATION_LONG_MAX}
                          value={editWhereImStuck}
                          onChange={(event) => setEditWhereImStuck(event.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="edit-partner-offer"
                          className="block font-medium text-slate-200"
                        >
                          O que ofereço em parcerias
                        </label>
                        <textarea
                          id="edit-partner-offer"
                          rows={2}
                          maxLength={STORE_PRESENTATION_PARTNERSHIP_MAX}
                          value={editPartnershipOffer}
                          onChange={(event) => setEditPartnershipOffer(event.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="edit-partner-seek"
                          className="block font-medium text-slate-200"
                        >
                          O que procuro em parcerias
                        </label>
                        <textarea
                          id="edit-partner-seek"
                          rows={2}
                          maxLength={STORE_PRESENTATION_PARTNERSHIP_MAX}
                          value={editPartnershipSeek}
                          onChange={(event) => setEditPartnershipSeek(event.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="edit-logo" className="block font-medium text-slate-200">
                      Atualizar logo (PNG/WEBP até 512 KB)
                    </label>
                    <input
                      id="edit-logo"
                      type="file"
                      accept="image/png,image/webp"
                      onChange={(event) => void handleLogoUpload(event)}
                      className="mt-1 block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-sky-200"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                    {!confirmDeactivate ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeactivate(true)}
                        className="rounded-xl border border-rose-500/40 px-3 py-2 text-rose-200 hover:border-rose-400"
                      >
                        Desativar loja e liberar lote
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-rose-200">Confirmar desativação?</span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeactivate()}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
                        >
                          Sim, desativar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeactivate(false)}
                          className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-slate-300"
                        >
                          Cancelar
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-xl bg-sky-500 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                    >
                      {busy ? 'Salvando...' : 'Salvar alterações'}
                    </button>
                  </div>
                </form>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
