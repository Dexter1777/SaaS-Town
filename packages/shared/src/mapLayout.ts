import {
  BLOCK0_HEIGHT_PX,
  BLOCK0_HEIGHT_TILES,
  BLOCK0_WIDTH_PX,
  BLOCK0_WIDTH_TILES,
  PLAYER_HITBOX,
  STREET_1_ID,
  STREET_1_NAME,
  STREET_2_ID,
  STREET_3_ID,
  STREET_4_ID,
  TILE_SIZE,
} from './constants.js';
import type {
  BillboardSlotDefinition,
  BlockCollisionMap,
  BlockPropPlacement,
  DistrictDefinition,
  DistrictId,
  FacadeStyle,
  LotDefinition,
  NamedCollider,
  PlazaHotspot,
  Point,
  Rect,
  Size,
} from './types.js';

const WORLD_BOUNDS: Rect = {
  x: 0,
  y: 0,
  width: BLOCK0_WIDTH_PX,
  height: BLOCK0_HEIGHT_PX,
};

export interface ExpansionBlockDefinition {
  streetId: string;
  blockIndex: number;
  barrierRect: Rect;
  label: string;
  prop: BlockPropPlacement;
}

export interface UnlockedBlockRef {
  streetId: string;
  blockIndex: number;
}

function makeFreeExpansionLots(
  streetId: string,
  xs: readonly number[],
  y: number,
  facadeStyle: FacadeStyle,
): LotDefinition[] {
  return xs.map((x, idx) => ({
    lotIndex: 6 + idx,
    streetId,
    blockIndex: 1,
    bounds: { x, y, width: 112, height: 96 },
    collider: { x, y: y + 12, width: 112, height: 68 },
    status: 'free' as const,
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle,
  }));
}

/**
 * 6 lotes iniciais da Rua 1 (`Vendas & Marketing`), lado norte da calçada comercial.
 * Coordenadas preservadas 100% idênticas à Fase 1–3 (`x: 0..768, y: 0..448`).
 */
export const STREET_1_LOTS: readonly LotDefinition[] = [
  {
    lotIndex: 0,
    streetId: STREET_1_ID,
    blockIndex: 0,
    bounds: { x: 32, y: 64, width: 112, height: 112 },
    collider: { x: 32, y: 64, width: 112, height: 96 },
    doorRect: { x: 76, y: 152, width: 24, height: 24 },
    status: 'demo',
    label: 'FlowCRM',
    storeSlug: 'flowcrm',
    accentColor: '#3b82f6',
    hasRooftopBillboard: true,
    facadeStyle: 'brick',
  },
  {
    lotIndex: 1,
    streetId: STREET_1_ID,
    blockIndex: 0,
    bounds: { x: 144, y: 64, width: 112, height: 112 },
    collider: { x: 144, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle: 'brick',
  },
  {
    lotIndex: 2,
    streetId: STREET_1_ID,
    blockIndex: 0,
    bounds: { x: 256, y: 64, width: 112, height: 112 },
    collider: { x: 256, y: 64, width: 112, height: 96 },
    doorRect: { x: 300, y: 152, width: 24, height: 24 },
    status: 'demo',
    label: 'MailSpark',
    storeSlug: 'mailspark',
    accentColor: '#f97316',
    facadeStyle: 'brick',
  },
  {
    lotIndex: 3,
    streetId: STREET_1_ID,
    blockIndex: 0,
    bounds: { x: 400, y: 64, width: 112, height: 112 },
    collider: { x: 400, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle: 'brick',
  },
  {
    lotIndex: 4,
    streetId: STREET_1_ID,
    blockIndex: 0,
    bounds: { x: 512, y: 64, width: 112, height: 112 },
    collider: { x: 512, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle: 'brick',
  },
  {
    lotIndex: 5,
    streetId: STREET_1_ID,
    blockIndex: 0,
    bounds: { x: 624, y: 64, width: 112, height: 112 },
    collider: { x: 624, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle: 'brick',
  },
];

/**
 * 6 lotes iniciais da Rua 2 (`IA & Dados`), nordeste da metrópole.
 */
export const STREET_2_LOTS: readonly LotDefinition[] = [
  {
    lotIndex: 0,
    streetId: STREET_2_ID,
    blockIndex: 0,
    bounds: { x: 992, y: 64, width: 112, height: 112 },
    collider: { x: 992, y: 64, width: 112, height: 96 },
    doorRect: { x: 1036, y: 152, width: 24, height: 24 },
    status: 'demo',
    label: 'MetricPulse',
    storeSlug: 'metricpulse',
    accentColor: '#10b981',
    hasRooftopBillboard: true,
    facadeStyle: 'corporate_tower',
  },
  {
    lotIndex: 1,
    streetId: STREET_2_ID,
    blockIndex: 0,
    bounds: { x: 1104, y: 64, width: 112, height: 112 },
    collider: { x: 1104, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle: 'corporate_tower',
  },
  {
    lotIndex: 2,
    streetId: STREET_2_ID,
    blockIndex: 0,
    bounds: { x: 1216, y: 64, width: 112, height: 112 },
    collider: { x: 1216, y: 64, width: 112, height: 96 },
    doorRect: { x: 1260, y: 152, width: 24, height: 24 },
    status: 'demo',
    label: 'SyncAI',
    storeSlug: 'syncai',
    accentColor: '#8b5cf6',
    facadeStyle: 'corporate_tower',
  },
  {
    lotIndex: 3,
    streetId: STREET_2_ID,
    blockIndex: 0,
    bounds: { x: 1360, y: 64, width: 112, height: 112 },
    collider: { x: 1360, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle: 'corporate_tower',
  },
  {
    lotIndex: 4,
    streetId: STREET_2_ID,
    blockIndex: 0,
    bounds: { x: 1472, y: 64, width: 112, height: 112 },
    collider: { x: 1472, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle: 'corporate_tower',
  },
  {
    lotIndex: 5,
    streetId: STREET_2_ID,
    blockIndex: 0,
    bounds: { x: 1584, y: 64, width: 112, height: 112 },
    collider: { x: 1584, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle: 'corporate_tower',
  },
];

/**
 * 6 lotes iniciais da Rua 3 (`Dev & Produto`), sudoeste da metrópole.
 */
export const STREET_3_LOTS: readonly LotDefinition[] = [32, 144, 256, 400, 512, 624].map(
  (x, idx) => ({
    lotIndex: idx,
    streetId: STREET_3_ID,
    blockIndex: 0,
    bounds: { x, y: 784, width: 112, height: 112 },
    collider: { x, y: 800, width: 112, height: 76 },
    status: 'free' as const,
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle: 'brick' as const,
  }),
);

/**
 * 6 lotes iniciais da Rua 4 (`Finanças & Ops`), sudeste da metrópole.
 */
export const STREET_4_LOTS: readonly LotDefinition[] = [992, 1104, 1216, 1360, 1472, 1584].map(
  (x, idx) => ({
    lotIndex: idx,
    streetId: STREET_4_ID,
    blockIndex: 0,
    bounds: { x, y: 784, width: 112, height: 112 },
    collider: { x, y: 800, width: 112, height: 76 },
    status: 'free' as const,
    label: 'Lote Livre +',
    accentColor: '#64748b',
    facadeStyle: 'corporate_tower' as const,
  }),
);

/**
 * 4 blocos de expansão pré-alocados (`blockIndex: 1`, `lotIndex 6..9` por rua — 16 lotes extras).
 * Iniciam bloqueados com `expansion_barrier` e são destravados automaticamente quando a rua
 * fica com `<= EXPANSION_FREE_LOTS_THRESHOLD` lotes livres.
 */
export const EXPANSION_BLOCKS: readonly ExpansionBlockDefinition[] = [
  {
    streetId: STREET_1_ID,
    blockIndex: 1,
    barrierRect: { x: 160, y: 656, width: 448, height: 96 },
    label: 'Expansão Vendas & Mkt',
    prop: {
      id: `expansion-barrier-${STREET_1_ID}-1`,
      assetId: 'expansion_barrier',
      x: 384,
      y: 752,
      label: 'Expansão Vendas & Mkt',
      collider: { x: 160, y: 656, width: 448, height: 96 },
    },
  },
  {
    streetId: STREET_2_ID,
    blockIndex: 1,
    barrierRect: { x: 1056, y: 496, width: 448, height: 96 },
    label: 'Expansão IA & Dados',
    prop: {
      id: `expansion-barrier-${STREET_2_ID}-1`,
      assetId: 'expansion_barrier',
      x: 1280,
      y: 592,
      label: 'Expansão IA & Dados',
      collider: { x: 1056, y: 496, width: 448, height: 96 },
    },
  },
  {
    streetId: STREET_3_ID,
    blockIndex: 1,
    barrierRect: { x: 160, y: 1168, width: 448, height: 96 },
    label: 'Expansão Dev & Prod',
    prop: {
      id: `expansion-barrier-${STREET_3_ID}-1`,
      assetId: 'expansion_barrier',
      x: 384,
      y: 1264,
      label: 'Expansão Dev & Prod',
      collider: { x: 160, y: 1168, width: 448, height: 96 },
    },
  },
  {
    streetId: STREET_4_ID,
    blockIndex: 1,
    barrierRect: { x: 1056, y: 1168, width: 448, height: 96 },
    label: 'Expansão Finanças',
    prop: {
      id: `expansion-barrier-${STREET_4_ID}-1`,
      assetId: 'expansion_barrier',
      x: 1280,
      y: 1264,
      label: 'Expansão Finanças',
      collider: { x: 1056, y: 1168, width: 448, height: 96 },
    },
  },
];

const EXPANSION_LOTS: readonly LotDefinition[] = [
  ...makeFreeExpansionLots(STREET_1_ID, [160, 272, 384, 496], 656, 'brick'),
  ...makeFreeExpansionLots(STREET_2_ID, [1056, 1168, 1280, 1392], 496, 'corporate_tower'),
  ...makeFreeExpansionLots(STREET_3_ID, [160, 272, 384, 496], 1168, 'brick'),
  ...makeFreeExpansionLots(STREET_4_ID, [1056, 1168, 1280, 1392], 1168, 'corporate_tower'),
];

export const ALL_LOTS: readonly LotDefinition[] = [
  ...STREET_1_LOTS,
  ...STREET_2_LOTS,
  ...STREET_3_LOTS,
  ...STREET_4_LOTS,
  ...EXPANSION_LOTS,
];

const BLOCK0_PROPS: readonly BlockPropPlacement[] = [
  // === RUA 1 — Vendas & Marketing (coordenadas originais preservadas) ===
  {
    id: 'lamp-n-1',
    assetId: 'streetlamp',
    x: 62,
    y: 246,
    collider: { x: 58, y: 238, width: 8, height: 8 },
  },
  {
    id: 'lamp-n-2',
    assetId: 'streetlamp',
    x: 250,
    y: 246,
    collider: { x: 246, y: 238, width: 8, height: 8 },
  },
  {
    id: 'lamp-n-3',
    assetId: 'streetlamp',
    x: 506,
    y: 246,
    collider: { x: 502, y: 238, width: 8, height: 8 },
  },
  {
    id: 'lamp-n-4',
    assetId: 'streetlamp',
    x: 714,
    y: 246,
    collider: { x: 710, y: 238, width: 8, height: 8 },
  },
  {
    id: 'lamp-s-1',
    assetId: 'streetlamp',
    x: 144,
    y: 388,
    collider: { x: 140, y: 380, width: 8, height: 8 },
  },
  {
    id: 'lamp-s-2',
    assetId: 'streetlamp',
    x: 432,
    y: 388,
    collider: { x: 428, y: 380, width: 8, height: 8 },
  },
  {
    id: 'lamp-s-3',
    assetId: 'streetlamp',
    x: 672,
    y: 388,
    collider: { x: 668, y: 380, width: 8, height: 8 },
  },
  {
    id: 'billboard-street-north',
    assetId: 'billboard_street',
    x: 210,
    y: 242,
    label: 'SaaS Town',
    collider: { x: 196, y: 232, width: 28, height: 10 },
  },
  {
    id: 'billboard-street-south',
    assetId: 'billboard_street',
    x: 302,
    y: 406,
    label: 'Espaço Livre',
    collider: { x: 288, y: 396, width: 28, height: 10 },
  },
  {
    id: 'billboard-roof-flowcrm',
    assetId: 'billboard_roof',
    x: 88,
    y: 78,
    label: 'FlowCRM',
  },
  {
    id: 'cafe-table-flowcrm',
    assetId: 'cafe_table',
    x: 122,
    y: 216,
    collider: { x: 112, y: 204, width: 20, height: 12 },
  },
  {
    id: 'car-red-west',
    assetId: 'car_red',
    x: 132,
    y: 314,
    collider: { x: 104, y: 292, width: 56, height: 22 },
  },
  {
    id: 'car-red-east',
    assetId: 'car_red',
    x: 596,
    y: 340,
    collider: { x: 568, y: 318, width: 56, height: 22 },
  },
  {
    id: 'bus-stop-main',
    assetId: 'bus_stop',
    x: 496,
    y: 400,
    label: 'Parada SaaS',
    collider: { x: 472, y: 386, width: 48, height: 14 },
  },
  {
    id: 'tree-s-1',
    assetId: 'tree',
    x: 68,
    y: 416,
    collider: { x: 60, y: 406, width: 16, height: 10 },
  },
  {
    id: 'tree-s-2',
    assetId: 'tree',
    x: 604,
    y: 416,
    collider: { x: 596, y: 406, width: 16, height: 10 },
  },
  {
    id: 'tree-n-east',
    assetId: 'tree',
    x: 742,
    y: 216,
    collider: { x: 734, y: 206, width: 16, height: 10 },
  },

  // === PRAÇA CENTRAL (coordenadas originais preservadas) ===
  {
    id: 'plaza-fountain',
    assetId: 'fountain',
    x: 384,
    y: 556,
    label: 'Fonte Central',
    collider: { x: 356, y: 532, width: 56, height: 24 },
  },
  {
    id: 'plaza-bench-west',
    assetId: 'park_bench',
    x: 272,
    y: 504,
    collider: { x: 252, y: 492, width: 40, height: 12 },
  },
  {
    id: 'plaza-bench-east',
    assetId: 'park_bench',
    x: 496,
    y: 504,
    collider: { x: 476, y: 492, width: 40, height: 12 },
  },
  {
    id: 'plaza-voice-mesa-1',
    assetId: 'voice_table',
    x: 240,
    y: 576,
    label: 'Mesa de Voz 1',
    collider: { x: 224, y: 558, width: 32, height: 18 },
  },
  {
    id: 'plaza-voice-mesa-2',
    assetId: 'voice_table',
    x: 528,
    y: 576,
    label: 'Mesa de Voz 2',
    collider: { x: 512, y: 558, width: 32, height: 18 },
  },
  {
    id: 'plaza-request-board',
    assetId: 'request_board',
    x: 176,
    y: 492,
    label: 'Estou procurando...',
    collider: { x: 152, y: 476, width: 48, height: 16 },
  },
  {
    id: 'plaza-events-board',
    assetId: 'events_board',
    x: 592,
    y: 492,
    label: 'Eventos',
    collider: { x: 568, y: 476, width: 48, height: 16 },
  },

  // === RUA 2 — IA & Dados (Nordeste) ===
  {
    id: 'lamp-r2-n-1',
    assetId: 'streetlamp',
    x: 1022,
    y: 246,
    collider: { x: 1018, y: 238, width: 8, height: 8 },
  },
  {
    id: 'lamp-r2-n-2',
    assetId: 'streetlamp',
    x: 1210,
    y: 246,
    collider: { x: 1206, y: 238, width: 8, height: 8 },
  },
  {
    id: 'lamp-r2-n-3',
    assetId: 'streetlamp',
    x: 1466,
    y: 246,
    collider: { x: 1462, y: 238, width: 8, height: 8 },
  },
  {
    id: 'lamp-r2-n-4',
    assetId: 'streetlamp',
    x: 1674,
    y: 246,
    collider: { x: 1670, y: 238, width: 8, height: 8 },
  },
  {
    id: 'lamp-r2-s-1',
    assetId: 'streetlamp',
    x: 1104,
    y: 388,
    collider: { x: 1100, y: 380, width: 8, height: 8 },
  },
  {
    id: 'lamp-r2-s-2',
    assetId: 'streetlamp',
    x: 1392,
    y: 388,
    collider: { x: 1388, y: 380, width: 8, height: 8 },
  },
  {
    id: 'lamp-r2-s-3',
    assetId: 'streetlamp',
    x: 1632,
    y: 388,
    collider: { x: 1628, y: 380, width: 8, height: 8 },
  },
  {
    id: 'billboard-rua2-north',
    assetId: 'billboard_street',
    x: 1170,
    y: 242,
    label: 'IA & Dados',
    collider: { x: 1156, y: 232, width: 28, height: 10 },
  },
  {
    id: 'billboard-rua2-south',
    assetId: 'billboard_street',
    x: 1262,
    y: 406,
    label: 'Destaque SaaS',
    collider: { x: 1248, y: 396, width: 28, height: 10 },
  },
  {
    id: 'billboard-roof-metricpulse',
    assetId: 'billboard_roof',
    x: 1048,
    y: 78,
    label: 'MetricPulse',
  },
  {
    id: 'car-red-r2-west',
    assetId: 'car_red',
    x: 1092,
    y: 314,
    collider: { x: 1064, y: 292, width: 56, height: 22 },
  },
  {
    id: 'car-red-r2-east',
    assetId: 'car_red',
    x: 1556,
    y: 340,
    collider: { x: 1528, y: 318, width: 56, height: 22 },
  },
  {
    id: 'bus-stop-rua2',
    assetId: 'bus_stop',
    x: 1456,
    y: 400,
    label: 'Parada IA',
    collider: { x: 1432, y: 386, width: 48, height: 14 },
  },
  {
    id: 'tree-r2-s-1',
    assetId: 'tree',
    x: 1028,
    y: 416,
    collider: { x: 1020, y: 406, width: 16, height: 10 },
  },
  {
    id: 'tree-r2-s-2',
    assetId: 'tree',
    x: 1564,
    y: 416,
    collider: { x: 1556, y: 406, width: 16, height: 10 },
  },
  {
    id: 'tree-r2-n-east',
    assetId: 'tree',
    x: 1694,
    y: 216,
    collider: { x: 1686, y: 206, width: 16, height: 10 },
  },

  // === RUA 3 — Dev & Produto (Sudoeste) ===
  {
    id: 'lamp-r3-n-1',
    assetId: 'streetlamp',
    x: 62,
    y: 966,
    collider: { x: 58, y: 958, width: 8, height: 8 },
  },
  {
    id: 'lamp-r3-n-2',
    assetId: 'streetlamp',
    x: 250,
    y: 966,
    collider: { x: 246, y: 958, width: 8, height: 8 },
  },
  {
    id: 'lamp-r3-n-3',
    assetId: 'streetlamp',
    x: 506,
    y: 966,
    collider: { x: 502, y: 958, width: 8, height: 8 },
  },
  {
    id: 'lamp-r3-n-4',
    assetId: 'streetlamp',
    x: 714,
    y: 966,
    collider: { x: 710, y: 958, width: 8, height: 8 },
  },
  {
    id: 'lamp-r3-s-1',
    assetId: 'streetlamp',
    x: 144,
    y: 1108,
    collider: { x: 140, y: 1100, width: 8, height: 8 },
  },
  {
    id: 'lamp-r3-s-2',
    assetId: 'streetlamp',
    x: 432,
    y: 1108,
    collider: { x: 428, y: 1100, width: 8, height: 8 },
  },
  {
    id: 'lamp-r3-s-3',
    assetId: 'streetlamp',
    x: 672,
    y: 1108,
    collider: { x: 668, y: 1100, width: 8, height: 8 },
  },
  {
    id: 'billboard-rua3-north',
    assetId: 'billboard_street',
    x: 210,
    y: 962,
    label: 'Dev & Produto',
    collider: { x: 196, y: 952, width: 28, height: 10 },
  },
  {
    id: 'car-red-r3-west',
    assetId: 'car_red',
    x: 132,
    y: 1034,
    collider: { x: 104, y: 1012, width: 56, height: 22 },
  },
  {
    id: 'car-red-r3-east',
    assetId: 'car_red',
    x: 596,
    y: 1060,
    collider: { x: 568, y: 1038, width: 56, height: 22 },
  },
  {
    id: 'bus-stop-rua3',
    assetId: 'bus_stop',
    x: 496,
    y: 1120,
    label: 'Parada Dev',
    collider: { x: 472, y: 1106, width: 48, height: 14 },
  },
  {
    id: 'tree-r3-s-1',
    assetId: 'tree',
    x: 68,
    y: 1136,
    collider: { x: 60, y: 1126, width: 16, height: 10 },
  },
  {
    id: 'tree-r3-s-2',
    assetId: 'tree',
    x: 604,
    y: 1136,
    collider: { x: 596, y: 1126, width: 16, height: 10 },
  },

  // === RUA 4 — Finanças & Ops (Sudeste) ===
  {
    id: 'lamp-r4-n-1',
    assetId: 'streetlamp',
    x: 1022,
    y: 966,
    collider: { x: 1018, y: 958, width: 8, height: 8 },
  },
  {
    id: 'lamp-r4-n-2',
    assetId: 'streetlamp',
    x: 1210,
    y: 966,
    collider: { x: 1206, y: 958, width: 8, height: 8 },
  },
  {
    id: 'lamp-r4-n-3',
    assetId: 'streetlamp',
    x: 1466,
    y: 966,
    collider: { x: 1462, y: 958, width: 8, height: 8 },
  },
  {
    id: 'lamp-r4-n-4',
    assetId: 'streetlamp',
    x: 1674,
    y: 966,
    collider: { x: 1670, y: 958, width: 8, height: 8 },
  },
  {
    id: 'lamp-r4-s-1',
    assetId: 'streetlamp',
    x: 1104,
    y: 1108,
    collider: { x: 1100, y: 1100, width: 8, height: 8 },
  },
  {
    id: 'lamp-r4-s-2',
    assetId: 'streetlamp',
    x: 1392,
    y: 1108,
    collider: { x: 1388, y: 1100, width: 8, height: 8 },
  },
  {
    id: 'lamp-r4-s-3',
    assetId: 'streetlamp',
    x: 1632,
    y: 1108,
    collider: { x: 1628, y: 1100, width: 8, height: 8 },
  },
  {
    id: 'billboard-rua4-north',
    assetId: 'billboard_street',
    x: 1170,
    y: 962,
    label: 'Finanças & Ops',
    collider: { x: 1156, y: 952, width: 28, height: 10 },
  },
  {
    id: 'car-red-r4-west',
    assetId: 'car_red',
    x: 1092,
    y: 1034,
    collider: { x: 1064, y: 1012, width: 56, height: 22 },
  },
  {
    id: 'car-red-r4-east',
    assetId: 'car_red',
    x: 1556,
    y: 1060,
    collider: { x: 1528, y: 1038, width: 56, height: 22 },
  },
  {
    id: 'bus-stop-rua4',
    assetId: 'bus_stop',
    x: 1456,
    y: 1120,
    label: 'Parada Finanças',
    collider: { x: 1432, y: 1106, width: 48, height: 14 },
  },
  {
    id: 'tree-r4-s-1',
    assetId: 'tree',
    x: 1028,
    y: 1136,
    collider: { x: 1020, y: 1126, width: 16, height: 10 },
  },
  {
    id: 'tree-r4-s-2',
    assetId: 'tree',
    x: 1564,
    y: 1136,
    collider: { x: 1556, y: 1126, width: 16, height: 10 },
  },

  // === BOULEVARD CORPORATIVO & TORRES ICÔNICAS ===
  {
    id: 'tower-boulevard-north',
    assetId: 'corporate_tower_tall',
    x: 864,
    y: 170,
    label: 'SaaS Tower',
    collider: { x: 792, y: 64, width: 144, height: 106 },
  },
  {
    id: 'billboard-tower-boulevard',
    assetId: 'billboard_tower',
    x: 864,
    y: 90,
    label: 'Metrópole SaaS',
  },
  {
    id: 'tower-plaza-west',
    assetId: 'corporate_tower',
    x: 64,
    y: 580,
    collider: { x: 32, y: 500, width: 64, height: 80 },
  },
  {
    id: 'tower-plaza-east',
    assetId: 'corporate_tower',
    x: 712,
    y: 580,
    collider: { x: 680, y: 500, width: 64, height: 80 },
  },
  {
    id: 'tower-east-terrace-west',
    assetId: 'corporate_tower_tall',
    x: 1000,
    y: 740,
    label: 'Torre Leste',
    collider: { x: 968, y: 652, width: 64, height: 88 },
  },
  {
    id: 'billboard-tower-east-plaza',
    assetId: 'billboard_tower',
    x: 1000,
    y: 668,
    label: 'Anuncie Aqui',
  },
  {
    id: 'tower-east-terrace-east',
    assetId: 'corporate_tower_tall',
    x: 1624,
    y: 740,
    collider: { x: 1592, y: 652, width: 64, height: 88 },
  },
  {
    id: 'tree-east-terrace-1',
    assetId: 'tree',
    x: 1240,
    y: 720,
    collider: { x: 1232, y: 710, width: 16, height: 10 },
  },
  {
    id: 'tree-east-terrace-2',
    assetId: 'tree',
    x: 1420,
    y: 720,
    collider: { x: 1412, y: 710, width: 16, height: 10 },
  },
];

const PLAZA_RECT: Rect = { x: 112, y: 448, width: 544, height: 192 };

const PLAZA_HOTSPOTS: readonly PlazaHotspot[] = [
  {
    id: 'mesa-1',
    kind: 'voice_table',
    label: 'Mesa de Voz 1',
    rect: { x: 208, y: 546, width: 64, height: 56 },
    interactX: 240,
    interactY: 594,
    voiceRoomId: 'voice:plaza:mesa-1',
  },
  {
    id: 'mesa-2',
    kind: 'voice_table',
    label: 'Mesa de Voz 2',
    rect: { x: 496, y: 546, width: 64, height: 56 },
    interactX: 528,
    interactY: 594,
    voiceRoomId: 'voice:plaza:mesa-2',
  },
  {
    id: 'request-board',
    kind: 'request_board',
    label: 'Estou procurando...',
    rect: { x: 144, y: 468, width: 64, height: 56 },
    interactX: 176,
    interactY: 512,
  },
  {
    id: 'events-board',
    kind: 'events_board',
    label: 'Eventos',
    rect: { x: 560, y: 468, width: 64, height: 56 },
    interactX: 592,
    interactY: 512,
  },
];

const DISTRICTS: readonly DistrictDefinition[] = [
  {
    id: 'praca-central',
    name: 'Praça Central',
    bounds: { ...PLAZA_RECT },
    fastTravelPoint: { x: 384, y: 608 },
  },
  {
    id: 'vendas-marketing',
    name: 'Vendas & Marketing',
    bounds: { x: 0, y: 0, width: 864, height: 768 },
    fastTravelPoint: { x: 384, y: 208 },
  },
  {
    id: 'ia-dados',
    name: 'IA & Dados',
    bounds: { x: 864, y: 0, width: 864, height: 768 },
    fastTravelPoint: { x: 1344, y: 208 },
  },
  {
    id: 'dev-produto',
    name: 'Dev & Produto',
    bounds: { x: 0, y: 768, width: 864, height: 576 },
    fastTravelPoint: { x: 384, y: 928 },
  },
  {
    id: 'financas-ops',
    name: 'Finanças & Ops',
    bounds: { x: 864, y: 768, width: 864, height: 576 },
    fastTravelPoint: { x: 1344, y: 928 },
  },
];

const ROAD_BANDS: readonly Rect[] = [
  { x: 16, y: 256, width: 1696, height: 112 },
  { x: 16, y: 976, width: 1696, height: 112 },
  { x: 816, y: 256, width: 96, height: 832 },
];

const SIDEWALK_BANDS: readonly Rect[] = [
  { x: 16, y: 176, width: 1696, height: 80 },
  { x: 16, y: 368, width: 1696, height: 80 },
  { x: 16, y: 896, width: 1696, height: 80 },
  { x: 16, y: 1088, width: 1696, height: 80 },
  { x: 768, y: 176, width: 48, height: 992 },
  { x: 912, y: 176, width: 48, height: 992 },
];

const CROSSWALK_RECTS: readonly Rect[] = [
  { x: 352, y: 256, width: 64, height: 112 },
  { x: 1312, y: 256, width: 64, height: 112 },
  { x: 352, y: 976, width: 64, height: 112 },
  { x: 1312, y: 976, width: 64, height: 112 },
  { x: 816, y: 384, width: 96, height: 48 },
  { x: 816, y: 912, width: 96, height: 48 },
];

const BILLBOARD_SLOTS: readonly BillboardSlotDefinition[] = [
  { slotId: 'bb-rua1-north', x: 210, y: 242, kind: 'street', defaultLabel: 'SaaS Town' },
  { slotId: 'bb-rua1-south', x: 302, y: 406, kind: 'street', defaultLabel: 'Espaço Livre' },
  { slotId: 'bb-rua2-north', x: 1170, y: 242, kind: 'street', defaultLabel: 'IA & Dados' },
  { slotId: 'bb-rua2-south', x: 1262, y: 406, kind: 'street', defaultLabel: 'Destaque SaaS' },
  { slotId: 'bb-rua3-north', x: 210, y: 962, kind: 'street', defaultLabel: 'Dev & Produto' },
  { slotId: 'bb-rua4-north', x: 1170, y: 962, kind: 'street', defaultLabel: 'Finanças & Ops' },
  { slotId: 'bb-roof-flowcrm', x: 88, y: 78, kind: 'roof', defaultLabel: 'FlowCRM' },
  { slotId: 'bb-roof-metricpulse', x: 1048, y: 78, kind: 'roof', defaultLabel: 'MetricPulse' },
  { slotId: 'bb-tower-boulevard', x: 864, y: 90, kind: 'tower', defaultLabel: 'Metrópole SaaS' },
  { slotId: 'bb-tower-east-plaza', x: 1000, y: 668, kind: 'tower', defaultLabel: 'Anuncie Aqui' },
];

const PROP_COLLIDER_KINDS: Readonly<
  Partial<Record<BlockPropPlacement['assetId'], NamedCollider['kind']>>
> = {
  car_red: 'car',
  streetlamp: 'streetlamp',
  tree: 'streetlamp',
  bus_stop: 'bus_stop',
  cafe_table: 'cafe_table',
  fountain: 'fountain',
  park_bench: 'park_bench',
  voice_table: 'voice_table',
  request_board: 'plaza_board',
  events_board: 'plaza_board',
  corporate_tower: 'corporate_tower',
  corporate_tower_tall: 'corporate_tower',
  expansion_barrier: 'expansion_barrier',
};

const BORDER_AND_GATE_COLLIDERS: readonly NamedCollider[] = [
  {
    id: 'border-north',
    kind: 'border',
    rect: { x: 0, y: 0, width: BLOCK0_WIDTH_PX, height: 64 },
  },
  {
    id: 'border-west',
    kind: 'border',
    rect: { x: 0, y: 0, width: 16, height: BLOCK0_HEIGHT_PX },
  },
  {
    id: 'border-east',
    kind: 'border',
    rect: { x: BLOCK0_WIDTH_PX - 16, y: 0, width: 16, height: BLOCK0_HEIGHT_PX },
  },
  {
    id: 'border-south',
    kind: 'border',
    rect: { x: 0, y: BLOCK0_HEIGHT_PX - 16, width: BLOCK0_WIDTH_PX, height: 16 },
  },
  { id: 'alley-north-gate', kind: 'border', rect: { x: 368, y: 64, width: 32, height: 88 } },
  { id: 'alley-rua2-gate', kind: 'border', rect: { x: 1328, y: 64, width: 32, height: 88 } },
  { id: 'alley-rua3-gate', kind: 'border', rect: { x: 368, y: 784, width: 32, height: 88 } },
  { id: 'alley-rua4-gate', kind: 'border', rect: { x: 1328, y: 784, width: 32, height: 88 } },
];

const STATIC_PROP_COLLIDERS: readonly NamedCollider[] = BLOCK0_PROPS.flatMap((prop) => {
  if (!prop.collider) return [];
  const kind: NamedCollider['kind'] = PROP_COLLIDER_KINDS[prop.assetId] ?? 'billboard_street';
  return [{ id: prop.id, kind, rect: prop.collider }];
});

/**
 * Retorna os colisores ativos da metrópole considerando quais blocos de expansão já foram liberados.
 * Blocos ainda bloqueados emitem `expansion_barrier`; blocos liberados expõem os colisores dos lotes 6..9.
 */
export function getActiveColliders(
  unlockedBlocks: readonly UnlockedBlockRef[] = [],
): NamedCollider[] {
  const unlockedKeys = new Set(unlockedBlocks.map((b) => `${b.streetId}:${b.blockIndex}`));

  const lotColliders: NamedCollider[] = [];
  for (const lot of ALL_LOTS) {
    if (lot.blockIndex > 0 && !unlockedKeys.has(`${lot.streetId}:${lot.blockIndex}`)) {
      continue;
    }
    lotColliders.push({
      id:
        lot.streetId === STREET_1_ID && lot.blockIndex === 0
          ? `lot-${lot.lotIndex}`
          : `lot-${lot.streetId}-${lot.lotIndex}`,
      kind: lot.status === 'free' ? 'free_lot' : 'building',
      rect: lot.collider,
    });
  }

  const barrierColliders: NamedCollider[] = [];
  for (const block of EXPANSION_BLOCKS) {
    if (unlockedKeys.has(`${block.streetId}:${block.blockIndex}`)) {
      continue;
    }
    barrierColliders.push({
      id: `expansion-barrier-${block.streetId}-${block.blockIndex}`,
      kind: 'expansion_barrier',
      rect: block.barrierRect,
    });
  }

  return [
    ...BORDER_AND_GATE_COLLIDERS,
    ...lotColliders,
    ...STATIC_PROP_COLLIDERS,
    ...barrierColliders,
  ];
}

export const BLOCK0_LAYOUT: BlockCollisionMap = {
  streetId: STREET_1_ID,
  streetName: STREET_1_NAME,
  blockIndex: 0,
  widthTiles: BLOCK0_WIDTH_TILES,
  heightTiles: BLOCK0_HEIGHT_TILES,
  tileSize: TILE_SIZE,
  worldBounds: WORLD_BOUNDS,
  spawn: { x: 384, y: 208 },
  northSidewalkBand: { x: 16, y: 176, width: 736, height: 80 },
  roadBand: { x: 16, y: 256, width: 736, height: 112 },
  crosswalkRect: { x: 352, y: 256, width: 64, height: 112 },
  southSidewalkBand: { x: 16, y: 368, width: 736, height: 80 },
  plazaRect: { ...PLAZA_RECT },
  plazaHotspots: PLAZA_HOTSPOTS.map((h) => ({ ...h, rect: { ...h.rect } })),
  districts: DISTRICTS.map((d) => ({
    ...d,
    bounds: { ...d.bounds },
    fastTravelPoint: { ...d.fastTravelPoint },
  })),
  roadBands: ROAD_BANDS.map((r) => ({ ...r })),
  sidewalkBands: SIDEWALK_BANDS.map((r) => ({ ...r })),
  crosswalkRects: CROSSWALK_RECTS.map((r) => ({ ...r })),
  billboardSlots: BILLBOARD_SLOTS.map((s) => ({ ...s })),
  lots: [...ALL_LOTS],
  props: [...BLOCK0_PROPS],
  colliders: getActiveColliders([]),
};

function pointInRect(point: Point, rect: Rect): boolean {
  return (
    point.x >= rect.x &&
    point.x < rect.x + rect.width &&
    point.y >= rect.y &&
    point.y < rect.y + rect.height
  );
}

/**
 * Identifica em qual distrito da metrópole um ponto do mundo se encontra.
 * Verifica `praca-central` primeiro antes dos quadrantes das 4 ruas.
 */
export function getDistrictAtPoint(point: Point): DistrictId {
  for (const district of DISTRICTS) {
    if (pointInRect(point, district.bounds)) {
      return district.id;
    }
  }
  return 'vendas-marketing';
}

/**
 * Calcula um ponto caminhável imediatamente em frente à porta (ou centro frontal) de um lote.
 */
export function getLotDoorStandPoint(lot: LotDefinition): Point {
  if (lot.doorRect) {
    return {
      x: lot.doorRect.x + lot.doorRect.width / 2,
      y: lot.doorRect.y + lot.doorRect.height + 16,
    };
  }
  return {
    x: lot.bounds.x + lot.bounds.width / 2,
    y: lot.bounds.y + lot.bounds.height + 16,
  };
}

/**
 * Converte a posição (x, y) ancorada no centro dos pés do avatar
 * para o retângulo de colisão no plano do solo.
 */
export function getFootHitbox(position: Point, hitbox: Size = PLAYER_HITBOX): Rect {
  return {
    x: position.x - hitbox.width / 2,
    y: position.y - hitbox.height,
    width: hitbox.width,
    height: hitbox.height,
  };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function clampPositionToBounds(
  position: Point,
  bounds: Rect = WORLD_BOUNDS,
  hitbox: Size = PLAYER_HITBOX,
): Point {
  const minX = bounds.x + hitbox.width / 2;
  const maxX = bounds.x + bounds.width - hitbox.width / 2;
  const minY = bounds.y + hitbox.height;
  const maxY = bounds.y + bounds.height;

  return {
    x: Math.min(maxX, Math.max(minX, position.x)),
    y: Math.min(maxY, Math.max(minY, position.y)),
  };
}

/**
 * Resolve movimento separadamente nos eixos X e Y para permitir deslizar
 * suavemente em paredes e quinas sem travar o avatar.
 */
export function resolveMovementCollision(
  current: Point,
  desired: Point,
  solids: readonly Rect[],
  bounds: Rect = WORLD_BOUNDS,
  hitbox: Size = PLAYER_HITBOX,
): Point {
  const clampedDesired = clampPositionToBounds(desired, bounds, hitbox);

  let resolvedX = current.x;
  const tryX: Point = { x: clampedDesired.x, y: current.y };
  const boxX = getFootHitbox(tryX, hitbox);
  if (!solids.some((solid) => rectsOverlap(boxX, solid))) {
    resolvedX = clampedDesired.x;
  }

  let resolvedY = current.y;
  const tryY: Point = { x: resolvedX, y: clampedDesired.y };
  const boxY = getFootHitbox(tryY, hitbox);
  if (!solids.some((solid) => rectsOverlap(boxY, solid))) {
    resolvedY = clampedDesired.y;
  }

  return { x: resolvedX, y: resolvedY };
}
