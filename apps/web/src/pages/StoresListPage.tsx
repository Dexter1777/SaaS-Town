import {
  isStoreRecentlyApproved,
  type PublicStoreSummary,
  STREET_1_ID,
  STREET_1_NAME,
  STREET_2_ID,
  STREET_2_NAME,
} from '@saas-town/shared';
import { useEffect, useMemo, useState } from 'react';
import { buildDemoFallbackStores, fetchPublicStores } from '../network/apiClient.js';
import { navigate } from '../router.js';

const STREET_FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: STREET_1_ID, label: STREET_1_NAME },
  { id: STREET_2_ID, label: STREET_2_NAME },
] as const;

export interface StoresListPageProps {
  initialStores?: PublicStoreSummary[];
}

export function StoresListPage({ initialStores }: StoresListPageProps) {
  const [stores, setStores] = useState<PublicStoreSummary[]>(() => initialStores ?? []);
  const [loading, setLoading] = useState(!initialStores);
  const [query, setQuery] = useState('');
  const [streetFilter, setStreetFilter] = useState<string>('all');

  useEffect(() => {
    if (initialStores) {
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    fetchPublicStores(undefined, controller.signal)
      .then((data) => {
        setStores(data);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setStores(buildDemoFallbackStores());
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [initialStores]);

  const filteredStores = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return stores.filter((store) => {
      if (streetFilter !== 'all' && store.streetId !== streetFilter) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      const haystack =
        `${store.name} ${store.tagline} ${store.description} ${store.category}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [stores, query, streetFilter]);

  return (
    <div className="min-h-screen w-full overflow-y-auto bg-[#1e2430] text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="text-xs font-semibold tracking-wider text-sky-400 uppercase">SaaS Town</p>
            <h1 className="text-xl font-bold tracking-tight text-white">Diretório de Lojas SaaS</h1>
          </div>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-100 transition hover:border-sky-400 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            ← Voltar para a cidade
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        <section
          aria-label="Filtros de busca"
          className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex-1">
              <label htmlFor="stores-search" className="block text-xs font-semibold text-slate-200">
                Buscar loja por nome ou descrição
              </label>
              <input
                id="stores-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Ex.: FlowCRM, e-mail, analytics..."
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-400 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <fieldset className="flex flex-wrap gap-1.5">
              <legend className="mb-1.5 text-xs font-semibold text-slate-200">
                Filtrar por rua
              </legend>
              {STREET_FILTERS.map((street) => {
                const active = streetFilter === street.id;
                return (
                  <button
                    key={street.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStreetFilter(street.id)}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-sky-400 ${
                      active
                        ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                        : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500 hover:text-white'
                    }`}
                  >
                    {street.label}
                  </button>
                );
              })}
            </fieldset>
          </div>
        </section>

        <section aria-label="Lista de lojas" className="mt-6">
          {loading ? (
            <p className="py-10 text-center text-sm text-slate-400">Carregando lojas...</p>
          ) : filteredStores.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center">
              <p className="text-sm font-medium text-slate-200">
                Nenhuma loja encontrada para os filtros aplicados.
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredStores.map((store) => {
                const isNew =
                  !store.isDemo &&
                  (Boolean(store.isNew) || isStoreRecentlyApproved(store.approvedAt ?? null));
                return (
                  <li
                    key={store.slug}
                    className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-md transition hover:border-slate-600"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {store.logoUrl ? (
                            <img
                              src={store.logoUrl}
                              alt={`Logo ${store.name}`}
                              className="h-7 w-7 rounded-md border border-slate-700 bg-slate-950 object-contain"
                            />
                          ) : (
                            <span
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: store.accentColor }}
                            />
                          )}
                          <h2 className="text-base font-bold text-white">{store.name}</h2>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {store.isDemo ? (
                            <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                              Loja demonstração
                            </span>
                          ) : null}
                          {isNew ? (
                            <span className="rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                              Recém-inaugurado
                            </span>
                          ) : null}
                          <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] text-slate-300">
                            {store.streetName}
                          </span>
                        </div>
                      </div>

                      <p className="mt-2 text-sm font-medium text-slate-200">{store.tagline}</p>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                        {store.description}
                      </p>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      <span className="text-xs text-slate-400">{store.category}</span>
                      <div className="flex items-center gap-2">
                        <a
                          href={`/loja/${encodeURIComponent(store.slug)}`}
                          onClick={(event) => {
                            event.preventDefault();
                            navigate(`/loja/${encodeURIComponent(store.slug)}`);
                          }}
                          className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:border-sky-400 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
                        >
                          Ver detalhes
                        </a>
                        {store.streetId === STREET_1_ID ? (
                          <button
                            type="button"
                            onClick={() => navigate(`/?loja=${encodeURIComponent(store.slug)}`)}
                            className="rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-sky-300"
                          >
                            Ir na cidade
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <footer className="mt-10 flex items-center justify-center gap-4 text-xs text-slate-400">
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
