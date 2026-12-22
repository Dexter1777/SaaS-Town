import {
  isSafeHttpUrl,
  PHASE1_INTERIOR_STORE_SLUG,
  type PublicStoreDetail,
} from '@saas-town/shared';
import { useEffect, useState } from 'react';
import { buildDemoFallbackStores, fetchPublicStoreBySlug } from '../network/apiClient.js';
import { navigate } from '../router.js';
import { useChatStore } from '../store/useChatStore.js';

export function StoreKioskModal() {
  const activeKiosk = useChatStore((state) => state.activeKiosk);
  const storeSlug =
    useChatStore((state) => state.activeKioskStoreSlug) ?? PHASE1_INTERIOR_STORE_SLUG;
  const closeKiosk = useChatStore((state) => state.closeKiosk);
  const openStoreReportMenu = useChatStore((state) => state.openStoreReportMenu);

  const [store, setStore] = useState<PublicStoreDetail | null>(null);

  useEffect(() => {
    if (!activeKiosk) {
      return;
    }

    const controller = new AbortController();
    fetchPublicStoreBySlug(storeSlug, controller.signal)
      .then((loaded) => {
        if (loaded) {
          setStore(loaded);
          return;
        }
        const fallback = buildDemoFallbackStores().find((item) => item.slug === storeSlug) ?? null;
        setStore(fallback);
      })
      .catch(() => {
        const fallback = buildDemoFallbackStores().find((item) => item.slug === storeSlug) ?? null;
        setStore(fallback);
      });

    return () => {
      controller.abort();
    };
  }, [activeKiosk, storeSlug]);

  if (!activeKiosk || !store) {
    return null;
  }

  const demoHref = store.demoUrl && isSafeHttpUrl(store.demoUrl) ? store.demoUrl : null;
  const websiteHref = isSafeHttpUrl(store.websiteUrl) ? store.websiteUrl : null;

  const headingByKind: Record<typeof activeKiosk, string> = {
    kiosk_demo: `${store.name} · Demonstração do Produto`,
    kiosk_value: `${store.name} · Principais Recursos`,
    feature_board: `${store.name} · O que agrega`,
    kiosk_coupon: `${store.name} · Benefício / Cupom`,
    reception: `${store.name} · Balcão 24/7`,
    office_table: `${store.name} · Mesa do Escritório`,
    exit: 'Sair para a Rua',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kiosk-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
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
            </>
          ) : null}

          {activeKiosk === 'kiosk_coupon' ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5">
              <p className="text-xs font-medium text-slate-100">
                {store.couponDescription ??
                  'Nenhum benefício configurado para esta loja demonstração.'}
              </p>
              <p className="mt-2 text-[11px] text-slate-400">
                Por segurança, códigos de cupom reais nunca são exibidos publicamente e ficam
                disponíveis apenas para visitantes autenticados na Fase 2.
              </p>
            </div>
          ) : null}

          {activeKiosk === 'reception' ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3.5">
              <p className="text-xs font-semibold text-amber-200">
                Loja demonstração — sem captação de leads reais
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-amber-100/80">
                Em lojas publicadas por founders (Fase 2), visitantes autenticados poderão deixar
                recados ou solicitar contato por aqui com consentimento explícito.
              </p>
            </div>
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
