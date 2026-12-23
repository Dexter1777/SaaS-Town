import {
  isSafeHttpUrl,
  PHASE1_INTERIOR_STORE_SLUG,
  PRODUCT_STAGE_LABELS,
  type PublicStoreDetail,
  type PublicStoreQuestion,
  type QuestionLeadKind,
  type StoreInteractionState,
} from '@saas-town/shared';
import { type FormEvent, useEffect, useState } from 'react';
import {
  ApiError,
  buildDemoFallbackStores,
  claimStoreCoupon,
  createStoreQuestionOrLead,
  fetchPublicStoreBySlug,
  fetchStoreInteractionState,
  fetchStoreQuestions,
  recordStoreAnalytics,
  toggleStoreFavorite,
  toggleStoreRecommend,
} from '../network/apiClient.js';
import { navigate } from '../router.js';
import { useChatStore } from '../store/useChatStore.js';
import { useSessionStore } from '../store/useSessionStore.js';
import { StoreGuestbookSection } from './StoreGuestbookSection.js';

export interface StoreKioskModalProps {
  initialStore?: PublicStoreDetail | null;
}

export function StoreKioskModal({ initialStore }: StoreKioskModalProps = {}) {
  const activeKiosk = useChatStore((state) => state.activeKiosk);
  const storeSlug =
    useChatStore((state) => state.activeKioskStoreSlug) ?? PHASE1_INTERIOR_STORE_SLUG;
  const closeKiosk = useChatStore((state) => state.closeKiosk);
  const openStoreReportMenu = useChatStore((state) => state.openStoreReportMenu);

  const authUser = useSessionStore((state) => state.authUser);
  const actorKey = useSessionStore((state) => state.actorKey);
  const features = useSessionStore((state) => state.features);
  const townStores = useSessionStore((state) => state.townStores);
  const openModal = useSessionStore((state) => state.openModal);

  const [store, setStore] = useState<PublicStoreDetail | null>(() => initialStore ?? null);
  const [questions, setQuestions] = useState<PublicStoreQuestion[]>([]);
  const [interaction, setInteraction] = useState<StoreInteractionState | null>(null);
  const [claimedCode, setClaimedCode] = useState<string | null>(null);

  // Recepção: Pergunta pública vs Lead privado
  const [receptionKind, setReceptionKind] = useState<QuestionLeadKind>('question');
  const [messageDraft, setMessageDraft] = useState('');
  const [shareEmail, setShareEmail] = useState(false);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!activeKiosk) {
      return;
    }

    setFeedback(null);
    setErrorMsg(null);
    setClaimedCode(null);
    setMessageDraft('');
    setShareEmail(false);
    setReceptionKind('question');

    if (initialStore !== undefined) {
      setStore(initialStore);
      return;
    }

    const cached =
      townStores.find((s) => s.slug.toLowerCase() === storeSlug.toLowerCase()) ??
      buildDemoFallbackStores().find((s) => s.slug.toLowerCase() === storeSlug.toLowerCase()) ??
      null;
    if (cached) {
      setStore(cached);
    }

    const controller = new AbortController();
    fetchPublicStoreBySlug(storeSlug, controller.signal)
      .then((loaded) => {
        if (loaded) {
          setStore(loaded);
        }
      })
      .catch(() => {
        // Mantém fallback em cache
      });

    return () => {
      controller.abort();
    };
  }, [activeKiosk, storeSlug, initialStore, townStores]);

  useEffect(() => {
    if (!activeKiosk || !store?.id || store.isDemo) {
      setQuestions([]);
      setInteraction(null);
      return;
    }

    const controller = new AbortController();
    if (activeKiosk === 'kiosk_value' || activeKiosk === 'feature_board') {
      fetchStoreQuestions(store.id, controller.signal)
        .then((list) => setQuestions(list))
        .catch(() => setQuestions([]));

      fetchStoreInteractionState(store.id, controller.signal)
        .then((state) => setInteraction(state))
        .catch(() => setInteraction(null));
    }

    return () => {
      controller.abort();
    };
  }, [activeKiosk, store?.id, store?.isDemo]);

  if (!activeKiosk || !store) {
    return null;
  }

  const demoHref = store.demoUrl && isSafeHttpUrl(store.demoUrl) ? store.demoUrl : null;
  const websiteHref = isSafeHttpUrl(store.websiteUrl) ? store.websiteUrl : null;
  const storeId = store.id ?? store.slug;
  const effectiveReceptionKind: QuestionLeadKind = features.privateLeads
    ? receptionKind
    : 'question';

  const headingByKind: Record<typeof activeKiosk, string> = {
    kiosk_demo: `${store.name} · Demonstração do Produto`,
    kiosk_value: `${store.name} · Principais Recursos`,
    feature_board: `${store.name} · O que agrega`,
    kiosk_coupon: features.coupons
      ? `${store.name} · Benefício / Cupom`
      : `${store.name} · Recomendações da Comunidade`,
    reception: `${store.name} · Balcão 24/7`,
    office_table: `${store.name} · Mesa do Escritório`,
    exit: 'Sair para a Rua',
  };

  const requireLogin = () => {
    closeKiosk();
    openModal('auth', { authMode: 'login' });
  };

  const handleRecommend = async () => {
    if (!authUser) {
      requireLogin();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await toggleStoreRecommend(storeId);
      setInteraction((prev) => ({
        recommended: res.recommended,
        recommendationsCount: res.recommendationsCount,
        favorited: prev?.favorited ?? false,
        hasClaimedCoupon: prev?.hasClaimedCoupon ?? false,
      }));
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível recomendar.');
    } finally {
      setBusy(false);
    }
  };

  const handleFavorite = async () => {
    if (!authUser) {
      requireLogin();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await toggleStoreFavorite(storeId);
      setInteraction((prev) => ({
        recommended: prev?.recommended ?? false,
        recommendationsCount: prev?.recommendationsCount ?? store.recommendationsCount ?? 0,
        favorited: res.favorited,
        hasClaimedCoupon: prev?.hasClaimedCoupon ?? false,
      }));
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível favoritar.');
    } finally {
      setBusy(false);
    }
  };

  const handleClaimCoupon = async () => {
    if (!authUser) {
      requireLogin();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await claimStoreCoupon(storeId);
      setClaimedCode(res.couponCode);
      setFeedback(
        res.alreadyClaimed
          ? 'Você já havia resgatado este cupom. Código exibido abaixo!'
          : 'Cupom resgatado com sucesso!',
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível resgatar o cupom.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCoupon = async () => {
    if (!claimedCode) return;
    try {
      await navigator.clipboard.writeText(claimedCode);
      setFeedback('Código copiado para a área de transferência!');
    } catch {
      setFeedback(`Código: ${claimedCode}`);
    }
  };

  const handleReceptionSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setFeedback(null);

    if (!authUser) {
      requireLogin();
      return;
    }
    if (!messageDraft.trim()) {
      setErrorMsg('Escreva sua mensagem antes de enviar.');
      return;
    }
    if (effectiveReceptionKind === 'lead' && !shareEmail) {
      setErrorMsg('Marque o consentimento de compartilhamento de e-mail para enviar um lead.');
      return;
    }

    setBusy(true);
    try {
      await createStoreQuestionOrLead(storeId, {
        kind: effectiveReceptionKind,
        message: messageDraft.trim(),
        shareEmail: effectiveReceptionKind === 'lead',
      });
      setMessageDraft('');
      setShareEmail(false);
      setFeedback(
        effectiveReceptionKind === 'lead'
          ? 'Lead privado enviado com sucesso! O time deste SaaS foi notificado.'
          : 'Pergunta enviada! Quando o founder responder, ela aparecerá na vitrine da loja.',
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível enviar sua mensagem.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kiosk-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: store.accentColor }}
              />
              <h2 id="kiosk-modal-title" className="text-base font-bold text-white">
                {headingByKind[activeKiosk]}
              </h2>
              {store.isDemo ? (
                <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  Loja demonstração
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-slate-400">{store.tagline}</p>
          </div>
          <button
            type="button"
            onClick={closeKiosk}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar"
          >
            ✕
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

        <div className="mt-4 space-y-3 text-sm text-slate-200">
          {activeKiosk === 'kiosk_demo' ? (
            <>
              <p className="text-xs leading-relaxed text-slate-300">{store.description}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                {demoHref ? (
                  <a
                    href={demoHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      if (store.id) {
                        void recordStoreAnalytics(store.id, 'demo_click', actorKey);
                      }
                    }}
                    className="rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                  >
                    Abrir demonstração externa ↗
                  </a>
                ) : null}
                {websiteHref ? (
                  <a
                    href={websiteHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      if (store.id) {
                        void recordStoreAnalytics(store.id, 'website_click', actorKey);
                      }
                    }}
                    className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
                  >
                    Visitar site oficial ↗
                  </a>
                ) : null}
              </div>
            </>
          ) : null}

          {activeKiosk === 'kiosk_value' || activeKiosk === 'feature_board' ? (
            <>
              <p className="text-xs leading-relaxed text-slate-300">{store.description}</p>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <h3 className="text-xs font-semibold text-sky-300">O que agrega</h3>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-200">
                  {store.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-0.5 text-emerald-400">✓</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {store.productStage ||
              store.whatILearned ||
              store.whereImStuck ||
              store.partnershipOffer ||
              store.partnershipSeek ? (
                <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-slate-950/70 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-emerald-300">
                      Apresentação para a Comunidade
                    </h3>
                    {store.productStage ? (
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-100">
                        {PRODUCT_STAGE_LABELS[store.productStage]}
                      </span>
                    ) : null}
                  </div>
                  {store.whatILearned ? (
                    <p className="text-slate-200">
                      <strong className="text-slate-100">O que aprendi:</strong>{' '}
                      {store.whatILearned}
                    </p>
                  ) : null}
                  {store.whereImStuck ? (
                    <p className="text-slate-200">
                      <strong className="text-slate-100">Onde estou travado:</strong>{' '}
                      {store.whereImStuck}
                    </p>
                  ) : null}
                  {store.partnershipOffer ? (
                    <p className="text-slate-200">
                      <strong className="text-slate-100">Parcerias (oferece):</strong>{' '}
                      {store.partnershipOffer}
                    </p>
                  ) : null}
                  {store.partnershipSeek ? (
                    <p className="text-slate-200">
                      <strong className="text-slate-100">Parcerias (procura):</strong>{' '}
                      {store.partnershipSeek}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {!store.isDemo ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRecommend()}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      interaction?.recommended
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-400'
                    }`}
                  >
                    👍 {interaction?.recommended ? 'Recomendado' : 'Recomendar'} (
                    {interaction?.recommendationsCount ?? store.recommendationsCount ?? 0})
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleFavorite()}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      interaction?.favorited
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-400'
                    }`}
                  >
                    ★ {interaction?.favorited ? 'Favoritado' : 'Favoritar'}
                  </button>
                </div>
              ) : null}

              {!store.isDemo && questions.length > 0 ? (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <h3 className="text-xs font-semibold text-slate-200">
                    Perguntas públicas respondidas
                  </h3>
                  <ul className="mt-2 space-y-2 text-xs">
                    {questions.map((q) => (
                      <li key={q.id} className="rounded-lg bg-slate-900 p-2">
                        <p className="font-semibold text-slate-200">
                          {q.authorName}: <span className="font-normal">{q.message}</span>
                        </p>
                        <p className="mt-1 text-sky-300">↳ {q.answer}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : null}

          {activeKiosk === 'kiosk_coupon' ? (
            !features.coupons ? (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5">
                <p className="text-xs leading-relaxed text-slate-300">
                  No modo Comunidade, cupons estão desativados. Você pode recomendar ou favoritar
                  este SaaS para apoiar quem está construindo!
                </p>
                {!store.isDemo ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRecommend()}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        interaction?.recommended
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-400'
                      }`}
                    >
                      👍 {interaction?.recommended ? 'Recomendado' : 'Recomendar'} (
                      {interaction?.recommendationsCount ?? store.recommendationsCount ?? 0})
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleFavorite()}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        interaction?.favorited
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-400'
                      }`}
                    >
                      ★ {interaction?.favorited ? 'Favoritado' : 'Favoritar'}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : store.isDemo ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-3.5">
                <p className="text-xs font-semibold text-amber-200">
                  Loja demonstração — sem cupons reais disponíveis
                </p>
                <p className="mt-1.5 text-xs text-slate-300">
                  {store.couponDescription ??
                    'Benefício ilustrativo indisponível em loja demonstração.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5">
                <p className="text-xs font-medium text-slate-100">
                  {store.couponDescription ?? 'Benefício exclusivo para visitantes cadastrados.'}
                </p>

                {claimedCode ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/30 px-3 py-2">
                    <span className="font-mono text-sm font-bold text-emerald-200">
                      {claimedCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCoupon()}
                      className="rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      Copiar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleClaimCoupon()}
                    className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                  >
                    {authUser ? 'Resgatar cupom' : 'Entrar para resgatar cupom'}
                  </button>
                )}
              </div>
            )
          ) : null}

          {activeKiosk === 'reception' ? (
            store.isDemo ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3.5">
                <p className="text-xs font-semibold text-amber-200">
                  Loja demonstração — sem captação de leads reais
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-amber-100/80">
                  {features.privateLeads
                    ? 'Em lojas reais cadastradas por founders, você pode enviar perguntas públicas ou deixar um lead privado com consentimento explícito de e-mail.'
                    : 'Em lojas reais da comunidade, você pode enviar perguntas públicas diretamente para o founder.'}
                </p>
              </div>
            ) : (
              <form onSubmit={handleReceptionSubmit} className="space-y-3">
                {features.privateLeads ? (
                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setReceptionKind('question')}
                      className={`rounded-lg py-1.5 font-semibold ${
                        effectiveReceptionKind === 'question'
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-300'
                      }`}
                    >
                      Fazer pergunta pública
                    </button>
                    <button
                      type="button"
                      onClick={() => setReceptionKind('lead')}
                      className={`rounded-lg py-1.5 font-semibold ${
                        effectiveReceptionKind === 'lead'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-300'
                      }`}
                    >
                      Enviar lead privado
                    </button>
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="reception-msg"
                    className="block text-xs font-medium text-slate-200"
                  >
                    {effectiveReceptionKind === 'lead'
                      ? 'Sua mensagem privada para o time deste SaaS'
                      : 'Sua pergunta pública sobre o produto'}
                  </label>
                  <textarea
                    id="reception-msg"
                    rows={3}
                    maxLength={500}
                    value={messageDraft}
                    onChange={(event) => setMessageDraft(event.target.value)}
                    placeholder={
                      effectiveReceptionKind === 'lead'
                        ? 'Conte brevemente seu caso de uso para receber retorno...'
                        : 'Tire uma dúvida que possa ajudar outros visitantes...'
                    }
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                {effectiveReceptionKind === 'lead' ? (
                  <label className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={shareEmail}
                      onChange={(event) => setShareEmail(event.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-600"
                    />
                    <span>Compartilhar meu e-mail com o time deste SaaS para retorno</span>
                  </label>
                ) : null}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-sky-500 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  {!authUser
                    ? 'Entrar para enviar'
                    : busy
                      ? 'Enviando...'
                      : effectiveReceptionKind === 'lead'
                        ? 'Enviar lead privado'
                        : 'Enviar pergunta pública'}
                </button>
              </form>
            )
          ) : null}

          {activeKiosk === 'office_table' ? (
            <div className="rounded-xl border border-indigo-500/40 bg-indigo-950/30 p-3.5">
              <p className="text-xs font-semibold text-indigo-200">
                Área de reuniões do escritório
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-indigo-100/80">
                Na Fase 3, esta mesa habilitará conversas de voz sob convite (1-a-1 ou em grupo com
                o founder da loja). Por enquanto, você já pode conversar pelo chat da loja!
              </p>
            </div>
          ) : null}
        </div>

        {store.id &&
        (activeKiosk === 'kiosk_value' ||
          activeKiosk === 'feature_board' ||
          activeKiosk === 'reception') ? (
          <div className="mt-4">
            <StoreGuestbookSection storeId={store.id} onRequireLogin={requireLogin} />
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                closeKiosk();
                navigate(`/loja/${encodeURIComponent(store.slug)}`);
              }}
              className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500 hover:text-white"
            >
              Página pública
            </button>
            <button
              type="button"
              onClick={() => {
                closeKiosk();
                openStoreReportMenu(store.slug, store.name);
              }}
              className="rounded-xl border border-rose-500/40 px-3 py-1.5 text-xs text-rose-200 hover:border-rose-400"
            >
              Denunciar loja
            </button>
          </div>

          <button
            type="button"
            onClick={closeKiosk}
            className="rounded-xl bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
