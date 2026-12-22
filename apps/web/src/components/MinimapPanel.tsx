import {
  ALL_LOTS,
  BLOCK0_HEIGHT_PX,
  BLOCK0_LAYOUT,
  BLOCK0_WIDTH_PX,
  type DistrictId,
  getLotDoorStandPoint,
  type PublicStoreDetail,
  STORE_PROFILE_TAGS,
} from '@saas-town/shared';
import { useMemo, useState } from 'react';
import { socketClient } from '../network/socketClient.js';
import { useHudStore } from '../store/useHudStore.js';
import { useSessionStore } from '../store/useSessionStore.js';

const DISTRICT_SHORT_LABELS: Record<DistrictId, string> = {
  'vendas-marketing': 'Vendas & Mkt',
  'ia-dados': 'IA & Dados',
  'dev-produto': 'Dev & Prod',
  'financas-ops': 'Finanças',
  'praca-central': 'Praça Central',
};

const STRICT_TAG_RULES: Record<
  string,
  { streetIds?: readonly string[]; categoryRegex?: RegExp; taglineRegex?: RegExp }
> = {
  IA: {
    streetIds: ['ia-dados'],
    categoryRegex: /\b(ia|ai|analytics|dados|machine learning|llm)\b/i,
    taglineRegex: /\b(ia|ai|inteligência artificial|telemetria)\b/i,
  },
  Vendas: {
    streetIds: ['vendas-marketing'],
    categoryRegex: /\b(crm|vendas|sales|e-mail|email|marketing|pipeline)\b/i,
    taglineRegex: /\b(comercial|pipeline|vendas|onboarding)\b/i,
  },
  Agências: {
    categoryRegex: /\b(agências?|agencias?|crm|marketing|e-mail|email)\b/i,
    taglineRegex: /\b(agências?|agencias?|clientes|campanhas)\b/i,
  },
  'E-commerce': {
    categoryRegex: /\b(e-?commerce|loja|varejo|checkout|pagamentos?)\b/i,
    taglineRegex: /\b(e-?commerce|loja virtual|vendas online|checkout)\b/i,
  },
  'Solo Founders': {
    categoryRegex: /\b(produtividade|dev|automação|automacao|solo|micro-?saas)\b/i,
    taglineRegex: /\b(solo|independente|simples|equipes enxutas)\b/i,
  },
};

function matchesProfileTag(store: PublicStoreDetail, tag: string): boolean {
  if ((store.profileTags ?? []).includes(tag)) {
    return true;
  }
  const rule = STRICT_TAG_RULES[tag];
  if (!rule) {
    return false;
  }
  if (rule.streetIds?.includes(store.streetId)) {
    return true;
  }
  if (rule.categoryRegex?.test(store.category)) {
    return true;
  }
  if (rule.taglineRegex?.test(store.tagline)) {
    return true;
  }
  return false;
}

export function MinimapPanel() {
  const isOpen = useSessionStore((state) => state.isMinimapOpen);
  const toggleMinimap = useSessionStore((state) => state.toggleMinimap);
  const townStores = useSessionStore((state) => state.townStores);
  const districtOnlineCounts = useSessionStore((state) => state.districtOnlineCounts);
  const playerPos = useHudStore((state) => state.playerPos);

  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const filteredStores = useMemo(() => {
    const q = query.trim().toLowerCase();
    return townStores.filter((store) => {
      if (selectedTag && !matchesProfileTag(store, selectedTag)) {
        return false;
      }
      if (!q) {
        return true;
      }
      return `${store.name} ${store.category} ${store.tagline}`.toLowerCase().includes(q);
    });
  }, [townStores, query, selectedTag]);

  const handleTeleportDistrict = (districtId: DistrictId) => {
    socketClient.teleportToDistrict(districtId);
  };

  const handleGoToStore = (streetId: string, lotIndex: number | null, slug: string) => {
    if (lotIndex !== null) {
      void socketClient.teleportLot({ streetId, lotIndex });
      return;
    }
    void socketClient.teleportLot({ storeSlug: slug });
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={toggleMinimap}
        aria-label="Abrir minimapa da metrópole"
        className="pointer-events-auto fixed bottom-20 left-3 z-30 rounded-full border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 text-xs font-semibold text-slate-100 shadow-lg backdrop-blur-sm transition hover:border-sky-400"
      >
        Mapa
      </button>
    );
  }

  const playerPctX = Math.min(98, Math.max(2, (playerPos.x / BLOCK0_WIDTH_PX) * 100));
  const playerPctY = Math.min(98, Math.max(2, (playerPos.y / BLOCK0_HEIGHT_PX) * 100));

  return (
    <aside
      aria-label="Minimapa e rotas da metrópole"
      className="pointer-events-auto fixed bottom-20 left-3 z-30 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-700/85 bg-slate-950/92 p-3 text-xs text-slate-100 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-white">Metrópole · 4 Distritos</span>
        <button
          type="button"
          onClick={toggleMinimap}
          aria-label="Recolher minimapa"
          className="rounded-lg px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          Recolher
        </button>
      </div>

      {/* Planta interativa dos 4 distritos + Praça Central */}
      <div className="relative mt-2 h-36 w-full overflow-hidden rounded-xl border border-slate-800 bg-[#1a2230]">
        {/* Boulevard Corporativo */}
        <div
          className="pointer-events-none absolute top-[18%] bottom-[18%] bg-slate-700/70"
          style={{ left: '47%', width: '6%' }}
        />
        <div
          className="pointer-events-none absolute right-[2%] left-[2%] bg-slate-700/70"
          style={{ top: '20%', height: '8%' }}
        />
        <div
          className="pointer-events-none absolute right-[2%] left-[2%] bg-slate-700/70"
          style={{ top: '72%', height: '8%' }}
        />

        {BLOCK0_LAYOUT.districts.map((district) => {
          const left = (district.bounds.x / BLOCK0_WIDTH_PX) * 100;
          const top = (district.bounds.y / BLOCK0_HEIGHT_PX) * 100;
          const width = (district.bounds.width / BLOCK0_WIDTH_PX) * 100;
          const height = (district.bounds.height / BLOCK0_HEIGHT_PX) * 100;
          const online = districtOnlineCounts[district.id] ?? 0;
          const isPlaza = district.id === 'praca-central';

          return (
            <button
              key={district.id}
              type="button"
              onClick={() => handleTeleportDistrict(district.id)}
              style={{
                left: `${left}%`,
                top: `${top}%`,
                width: `${width}%`,
                height: `${height}%`,
              }}
              className={`absolute flex flex-col items-center justify-center rounded-md border p-0.5 text-[9px] font-bold transition ${
                isPlaza
                  ? 'border-emerald-400/70 bg-emerald-950/75 text-emerald-200 hover:bg-emerald-900/90'
                  : 'border-sky-400/40 bg-slate-900/70 text-slate-100 hover:border-sky-300 hover:bg-sky-950/80'
              }`}
              title={`Ir para ${district.name}`}
            >
              <span className="truncate leading-tight">{DISTRICT_SHORT_LABELS[district.id]}</span>
              {online > 0 ? (
                <span className="mt-0.5 rounded-full bg-emerald-500/25 px-1 text-[8px] text-emerald-200">
                  {online} online
                </span>
              ) : null}
            </button>
          );
        })}

        {/* Marcadores das lojas */}
        {townStores.map((store) => {
          const lot = ALL_LOTS.find(
            (l) => l.streetId === store.streetId && l.lotIndex === store.lotIndex,
          );
          if (!lot) return null;
          const pt = getLotDoorStandPoint(lot);
          const lx = (pt.x / BLOCK0_WIDTH_PX) * 100;
          const ly = (pt.y / BLOCK0_HEIGHT_PX) * 100;
          return (
            <span
              key={store.slug}
              className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80"
              style={{ left: `${lx}%`, top: `${ly}%`, backgroundColor: store.accentColor }}
              title={store.name}
            />
          );
        })}

        {/* Posição atual do jogador */}
        <span
          className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-sky-400 opacity-75"
          style={{ left: `${playerPctX}%`, top: `${playerPctY}%` }}
        />
        <span
          className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-950 bg-white"
          style={{ left: `${playerPctX}%`, top: `${playerPctY}%` }}
        />
      </div>

      {/* Busca rápida + Rotas por perfil */}
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar loja ou categoria..."
        aria-label="Buscar loja no minimapa"
        className="mt-2.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-white placeholder-slate-400 focus:border-sky-400 focus:outline-none"
      />

      <div className="mt-2 flex flex-wrap gap-1">
        {STORE_PROFILE_TAGS.map((tag) => {
          const active = selectedTag === tag;
          return (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(active ? null : tag)}
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                active
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
              }`}
            >
              {tag}
            </button>
          );
        })}
      </div>

      {/* Resultados rápidos para teleporte */}
      {query.trim() || selectedTag ? (
        <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto border-t border-slate-800 pt-2">
          {filteredStores.length === 0 ? (
            <li className="text-[11px] text-slate-400">Nenhuma loja encontrada.</li>
          ) : (
            filteredStores.slice(0, 6).map((store) => (
              <li
                key={store.slug}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 px-2 py-1"
              >
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold text-white">{store.name}</p>
                  <p className="truncate text-[10px] text-slate-400">{store.streetName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleGoToStore(store.streetId, store.lotIndex, store.slug)}
                  className="shrink-0 rounded-md bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-slate-950 hover:bg-sky-400"
                >
                  Ir até a loja
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </aside>
  );
}
