import {
  BLOCK0_HEIGHT_PX,
  BLOCK0_HEIGHT_TILES,
  BLOCK0_WIDTH_PX,
  BLOCK0_WIDTH_TILES,
  PLAYER_HITBOX,
  STREET_1_ID,
  STREET_1_NAME,
  TILE_SIZE,
} from './constants.js';
import type {
  BlockCollisionMap,
  BlockPropPlacement,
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

/**
 * 6 lotes da Rua 1 (`Vendas & Marketing`), lado norte da calçada comercial.
 * Cada lote possui 7 tiles de largura (112 px) e há uma passagem central de 2 tiles (32 px)
 * alinhada à faixa de pedestres entre os lotes 2 e 3.
 */
const STREET_1_LOTS: readonly LotDefinition[] = [
  {
    lotIndex: 0,
    streetId: STREET_1_ID,
    bounds: { x: 32, y: 64, width: 112, height: 112 },
    collider: { x: 32, y: 64, width: 112, height: 96 },
    doorRect: { x: 76, y: 152, width: 24, height: 24 },
    status: 'demo',
    label: 'FlowCRM',
    storeSlug: 'flowcrm',
    accentColor: '#3b82f6',
    hasRooftopBillboard: true,
  },
  {
    lotIndex: 1,
    streetId: STREET_1_ID,
    bounds: { x: 144, y: 64, width: 112, height: 112 },
    collider: { x: 144, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
  },
  {
    lotIndex: 2,
    streetId: STREET_1_ID,
    bounds: { x: 256, y: 64, width: 112, height: 112 },
    collider: { x: 256, y: 64, width: 112, height: 96 },
    doorRect: { x: 300, y: 152, width: 24, height: 24 },
    status: 'demo',
    label: 'MailSpark',
    storeSlug: 'mailspark',
    accentColor: '#f97316',
  },
  {
    lotIndex: 3,
    streetId: STREET_1_ID,
    bounds: { x: 400, y: 64, width: 112, height: 112 },
    collider: { x: 400, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
  },
  {
    lotIndex: 4,
    streetId: STREET_1_ID,
    bounds: { x: 512, y: 64, width: 112, height: 112 },
    collider: { x: 512, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
  },
  {
    lotIndex: 5,
    streetId: STREET_1_ID,
    bounds: { x: 624, y: 64, width: 112, height: 112 },
    collider: { x: 624, y: 80, width: 112, height: 76 },
    status: 'free',
    label: 'Lote Livre +',
    accentColor: '#64748b',
  },
];

const BLOCK0_PROPS: readonly BlockPropPlacement[] = [
  // Postes da calçada norte (base fina para testar Y-sorting frente/atrás)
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
  // Postes da calçada sul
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
  // Outdoors de calçada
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
  // Outdoor de telhado acima da loja FlowCRM (sem colisão no solo)
  {
    id: 'billboard-roof-flowcrm',
    assetId: 'billboard_roof',
    x: 88,
    y: 78,
    label: 'FlowCRM',
  },
  // Mesinha de café na frente da FlowCRM
  {
    id: 'cafe-table-flowcrm',
    assetId: 'cafe_table',
    x: 122,
    y: 216,
    collider: { x: 112, y: 204, width: 20, height: 12 },
  },
  // Carros vermelhos estacionados fora da faixa de pedestres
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
  // Ponto de ônibus na calçada sul
  {
    id: 'bus-stop-main',
    assetId: 'bus_stop',
    x: 496,
    y: 400,
    label: 'Parada SaaS',
    collider: { x: 472, y: 386, width: 48, height: 14 },
  },
  // Árvores urbanas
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
  // Praça Central (ao sul da calçada sul)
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
};

function buildColliders(): NamedCollider[] {
  const borders: NamedCollider[] = [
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
      rect: { x: 0, y: 656, width: BLOCK0_WIDTH_PX, height: 16 },
    },
    { id: 'alley-north-gate', kind: 'border', rect: { x: 368, y: 64, width: 32, height: 88 } },
  ];

  const lotColliders: NamedCollider[] = STREET_1_LOTS.map((lot) => ({
    id: `lot-${lot.lotIndex}`,
    kind: lot.status === 'free' ? 'free_lot' : 'building',
    rect: lot.collider,
  }));

  const propColliders: NamedCollider[] = [];
  for (const prop of BLOCK0_PROPS) {
    if (!prop.collider) continue;
    const kind: NamedCollider['kind'] = PROP_COLLIDER_KINDS[prop.assetId] ?? 'billboard_street';

    propColliders.push({
      id: prop.id,
      kind,
      rect: prop.collider,
    });
  }

  return [...borders, ...lotColliders, ...propColliders];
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
  northSidewalkBand: { x: 16, y: 176, width: BLOCK0_WIDTH_PX - 32, height: 80 },
  roadBand: { x: 16, y: 256, width: BLOCK0_WIDTH_PX - 32, height: 112 },
  crosswalkRect: { x: 352, y: 256, width: 64, height: 112 },
  southSidewalkBand: { x: 16, y: 368, width: BLOCK0_WIDTH_PX - 32, height: 80 },
  plazaRect: { ...PLAZA_RECT },
  plazaHotspots: PLAZA_HOTSPOTS.map((h) => ({ ...h, rect: { ...h.rect } })),
  lots: [...STREET_1_LOTS],
  props: [...BLOCK0_PROPS],
  colliders: buildColliders(),
};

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
