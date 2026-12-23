import {
  isSafeHttpUrl,
  isStoreRecentlyApproved,
  PRODUCT_STAGE_LABELS,
  type PublicStoreDetail,
  type PublicStoreQuestion,
} from '@saas-town/shared';
import { useEffect, useState } from 'react';
import { StoreGuestbookSection } from '../components/StoreGuestbookSection.js';
import {
  buildDemoFallbackStores,
  fetchPublicStoreBySlug,
  fetchStoreQuestions,
  recordStoreAnalytics,
} from '../network/apiClient.js';
import { navigate } from '../router.js';
import { useChatStore } from '../store/useChatStore.js';
import { useSessionStore } from '../store/useSessionStore.js';

export interface StorePublicPageProps {
  slug: string;
  initialStore?: PublicStoreDetail | null;
}

export function StorePublicPage({ slug, initialStore }: StorePublicPageProps) {
  const [store, setStore] = useState<PublicStoreDetail | null>(() => initialStore ?? null);
  const [questions, setQuestions] = useState<PublicStoreQuestion[]>([]);
  const [loading, setLoading] = useState(initialStore === undefined);
  const [notFound, setNotFound] = useState(initialStore === null);

  const actorKey = useSessionStore((state) => state.actorKey);
  const features = useSessionStore((state) => state.features);
  const openStoreReportMenu = useChatStore((state) => state.openStoreReportMenu);

  useEffect(() => {
    if (initialStore !== undefined) {
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);

    fetchPublicStoreBySlug(slug, controller.signal)
      .then((loaded) => {
        if (loaded) {
          setStore(loaded);
          setNotFound(false);
        } else {
          setStore(null);
          setNotFound(true);
        }
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        const fallback = buildDemoFallbackStores().find((item) => item.slug === slug) ?? null;
        setStore(fallback);
        setNotFound(!fallback);
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [slug, initialStore]);

  useEffect(() => {
    if (!store?.id || store.isDemo) {
      setQuestions([]);
      return;
    }
    const controller = new AbortController();
    fetchStoreQuestions(store.id, controller.signal)
      .then((list) => setQuestions(list))
      .catch(() => setQuestions([]));
    return () => {
      controller.abort();
    };
  }, [store?.id, store?.isDemo]);

  const websiteHref = store && isSafeHttpUrl(store.websiteUrl) ? store.websiteUrl : null;
  const demoHref = store?.demoUrl && isSafeHttpUrl(store.demoUrl) ? store.demoUrl : null;
  const isNew = Boolean(
    store && !store.isDemo && (store.isNew || isStoreRecentlyApproved(store.approvedAt ?? null)),
  );

  return (
    <div className="min-h-screen w-full overflow-y-auto bg-[#1e2430] text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <a
            href="/lojas"
            onClick={(event) => {
              event.preventDefault();
              navigate('/lojas');
            }}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            ← Todas as lojas
          </a>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            Abrir mapa da cidade
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        {loading ? (
          <p className="py-12 text-center text-sm text-slate-400">Carregando loja...</p>
        ) : notFound || !store ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
            <h1 className="text-lg font-bold text-white">Loja não encontrada</h1>
            <p className="mt-2 text-sm text-slate-400">
              Não encontramos nenhuma loja publicada com o endereço informado.
            </p>
            <button
              type="button"
              onClick={() => navigate('/lojas')}
              className="mt-5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              Explorar diretório de lojas
            </button>
          </div>
        ) : (
          <article className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-xl">
            <div className="h-2.5 w-full" style={{ backgroundColor: store.accentColor }} />
            <div className="p-6 sm:p-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-medium text-slate-300">
                  {store.streetName}
                </span>
                <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-medium text-slate-300">
                  {store.category}
                </span>
                {store.isDemo ? (
                  <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200">
                    Loja demonstração
                  </span>
                ) : null}
                {isNew ? (
                  <span className="rounded-full border border-emerald-400/50 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200">
                    Recém-inaugurado
                  </span>
                ) : null}
              </div>

              <div className="mt-4 flex items-center gap-4">
                {store.logoUrl ? (
                  <img
                    src={store.logoUrl}
                    alt={`Logo ${store.name}`}
                    className="h-14 w-14 rounded-xl border border-slate-700 bg-slate-950 object-contain p-1"
                  />
                ) : null}
                <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {store.name}
                </h1>
              </div>

              <p className="mt-2 text-base font-medium text-slate-200">{store.tagline}</p>
              <p className="mt-3 text-sm leading-relaxed text-slate-400">{store.description}</p>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => navigate(`/?loja=${encodeURIComponent(store.slug)}`)}
                  className="rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg transition hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
                >
                  Entrar na loja na cidade
                </button>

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
                    className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:border-slate-500 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
                  >
                    Site oficial ↗
                  </a>
                ) : null}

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
                    className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:border-slate-500 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
                  >
                    Ver demo ↗
                  </a>
                ) : null}
              </div>

              <section aria-labelledby="highlights-heading" className="mt-8">
                <h2 id="highlights-heading" className="text-sm font-bold text-sky-300 uppercase">
                  O que agrega
                </h2>
                <ul className="mt-3 space-y-2.5">
                  {store.highlights.map((highlight) => (
                    <li
                      key={highlight}
                      className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-sm text-slate-200"
                    >
                      <span className="mt-0.5 font-bold text-emerald-400">✓</span>
                      <span>{highlight}</span>
                    </li>
                  ))}
                </ul>
              </section>

              {store.productStage ||
              store.whatILearned ||
              store.whereImStuck ||
              store.partnershipOffer ||
              store.partnershipSeek ? (
                <section
                  aria-labelledby="presentation-heading"
                  className="mt-6 space-y-3 rounded-xl border border-emerald-500/35 bg-slate-950/70 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2
                      id="presentation-heading"
                      className="text-xs font-bold text-emerald-300 uppercase"
                    >
                      Apresentação para a Comunidade
                    </h2>
                    {store.productStage ? (
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-100">
                        {PRODUCT_STAGE_LABELS[store.productStage]}
                      </span>
                    ) : null}
                  </div>
                  {store.whatILearned ? (
                    <div className="text-sm text-slate-200">
                      <strong className="text-white">O que aprendi:</strong> {store.whatILearned}
                    </div>
                  ) : null}
                  {store.whereImStuck ? (
                    <div className="text-sm text-slate-200">
                      <strong className="text-white">Onde estou travado:</strong>{' '}
                      {store.whereImStuck}
                    </div>
                  ) : null}
                  {store.partnershipOffer ? (
                    <div className="text-sm text-slate-200">
                      <strong className="text-white">Parcerias (oferece):</strong>{' '}
                      {store.partnershipOffer}
                    </div>
                  ) : null}
                  {store.partnershipSeek ? (
                    <div className="text-sm text-slate-200">
                      <strong className="text-white">Parcerias (procura):</strong>{' '}
                      {store.partnershipSeek}
                    </div>
                  ) : null}
                </section>
              ) : null}

              {features.coupons && store.couponDescription ? (
                <section
                  aria-labelledby="benefit-heading"
                  className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                >
                  <h2 id="benefit-heading" className="text-xs font-bold text-slate-300 uppercase">
                    Benefício para visitantes
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-200">{store.couponDescription}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Códigos reais de cupom não ficam expostos em páginas públicas — resgate dentro
                    da loja na cidade com sua conta logada.
                  </p>
                </section>
              ) : null}

              {!store.isDemo && questions.length > 0 ? (
                <section aria-labelledby="qa-heading" className="mt-6">
                  <h2 id="qa-heading" className="text-xs font-bold text-slate-300 uppercase">
                    Perguntas públicas respondidas
                  </h2>
                  <ul className="mt-2.5 space-y-2">
                    {questions.map((q) => (
                      <li
                        key={q.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs"
                      >
                        <p className="font-semibold text-slate-200">
                          {q.authorName}: <span className="font-normal">{q.message}</span>
                        </p>
                        <p className="mt-1 text-sky-300">↳ {q.answer}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {store.id ? (
                <div className="mt-6">
                  <StoreGuestbookSection storeId={store.id} />
                </div>
              ) : null}

              <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4">
                <span className="text-xs text-slate-500">
                  {store.isDemo
                    ? 'Loja de demonstração — sem captação de leads reais.'
                    : 'Loja verificada na comunidade SaaS Town.'}
                </span>
                <button
                  type="button"
                  onClick={() => openStoreReportMenu(store.slug, store.name)}
                  className="rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-200 hover:border-rose-400"
                >
                  Denunciar loja
                </button>
              </div>
            </div>
          </article>
        )}

        <footer className="mt-8 flex items-center justify-center gap-4 text-xs text-slate-400">
          <a
            href="/privacidade"
            onClick={(event) => {
              event.preventDefault();
              navigate('/privacidade');
            }}
            className="underline hover:text-slate-200"
          >
            Política de Privacidade
          </a>
          <span>·</span>
          <a
            href="/termos"
            onClick={(event) => {
              event.preventDefault();
              navigate('/termos');
            }}
            className="underline hover:text-slate-200"
          >
            Termos de Uso
          </a>
        </footer>
      </main>
    </div>
  );
}
