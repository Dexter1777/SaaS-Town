import {
  INTERIOR_HEIGHT_PX,
  INTERIOR_HEIGHT_TILES,
  INTERIOR_WIDTH_PX,
  INTERIOR_WIDTH_TILES,
  PHASE1_INTERIOR_STORE_SLUG,
  SLUG_REGEX,
  STREET_ROOM_ID,
  TILE_SIZE,
} from './constants.js';
import { BLOCK0_LAYOUT } from './mapLayout.js';
import type {
  InteriorHotspot,
  NamedCollider,
  Point,
  Rect,
  RoomId,
  StoreInteriorLayout,
} from './types.js';

const INTERIOR_WORLD_BOUNDS: Rect = {
  x: 0,
  y: 0,
  width: INTERIOR_WIDTH_PX,
  height: INTERIOR_HEIGHT_PX,
};

const FLOWCRM_HOTSPOTS: readonly InteriorHotspot[] = [
  {
    id: 'hotspot-feature-board',
    kind: 'feature_board',
    label: 'O que agrega',
    rect: { x: 40, y: 128, width: 80, height: 20 },
    interactX: 80,
    interactY: 156,
  },
  {
    id: 'hotspot-kiosk-demo',
    kind: 'kiosk_demo',
    label: 'Ver Demo',
    rect: { x: 152, y: 192, width: 32, height: 32 },
    interactX: 168,
    interactY: 236,
  },
  {
    id: 'hotspot-kiosk-value',
    kind: 'kiosk_value',
    label: 'Principais Recursos',
    rect: { x: 224, y: 192, width: 32, height: 32 },
    interactX: 240,
    interactY: 236,
  },
  {
    id: 'hotspot-kiosk-coupon',
    kind: 'kiosk_coupon',
    label: 'Benefício / Cupom',
    rect: { x: 296, y: 192, width: 32, height: 32 },
    interactX: 312,
    interactY: 236,
  },
  {
    id: 'hotspot-reception',
    kind: 'reception',
    label: 'Balcão 24/7',
    rect: { x: 360, y: 160, width: 72, height: 32 },
    interactX: 396,
    interactY: 204,
  },
  {
    id: 'hotspot-office-table',
    kind: 'office_table',
    label: 'Mesa do Escritório',
    rect: { x: 192, y: 56, width: 96, height: 32 },
    interactX: 240,
    interactY: 102,
  },
  {
    id: 'hotspot-exit',
    kind: 'exit',
    label: 'Sair para a Rua',
    rect: { x: 208, y: 288, width: 64, height: 24 },
    interactX: 240,
    interactY: 300,
  },
];

const FLOWCRM_COLLIDERS: readonly NamedCollider[] = [
  // Paredes externas (16 px nas bordas esquerda, direita e topo; fachada frontal com vão central 208..272)
  {
    id: 'interior-border-top',
    kind: 'interior_wall',
    rect: { x: 0, y: 0, width: INTERIOR_WIDTH_PX, height: 16 },
  },
  {
    id: 'interior-border-left',
    kind: 'interior_wall',
    rect: { x: 0, y: 0, width: 16, height: INTERIOR_HEIGHT_PX },
  },
  {
    id: 'interior-border-right',
    kind: 'interior_wall',
    rect: { x: INTERIOR_WIDTH_PX - 16, y: 0, width: 16, height: INTERIOR_HEIGHT_PX },
  },
  {
    id: 'interior-front-glass-left',
    kind: 'glass_partition',
    rect: { x: 0, y: 304, width: 208, height: 16 },
  },
  {
    id: 'interior-front-glass-right',
    kind: 'glass_partition',
    rect: { x: 272, y: 304, width: 208, height: 16 },
  },
  // Divisória de vidro entre Showroom e Escritório (passagem aberta no centro x: 208..272)
  {
    id: 'glass-partition-left',
    kind: 'glass_partition',
    rect: { x: 16, y: 112, width: 192, height: 16 },
  },
  {
    id: 'glass-partition-right',
    kind: 'glass_partition',
    rect: { x: 272, y: 112, width: 192, height: 16 },
  },
  // Escritório (fundo com carpete)
  {
    id: 'office-meeting-table',
    kind: 'office_table',
    rect: { x: 192, y: 56, width: 96, height: 32 },
  },
  {
    id: 'office-founder-desk',
    kind: 'office_desk',
    rect: { x: 336, y: 40, width: 80, height: 24 },
  },
  // Showroom (piso de madeira)
  {
    id: 'lounge-sofa-left',
    kind: 'lounge_sofa',
    rect: { x: 24, y: 224, width: 48, height: 64 },
  },
  {
    id: 'demo-kiosk-1',
    kind: 'demo_kiosk',
    rect: { x: 152, y: 192, width: 32, height: 32 },
  },
  {
    id: 'demo-kiosk-2',
    kind: 'demo_kiosk',
    rect: { x: 224, y: 192, width: 32, height: 32 },
  },
  {
    id: 'demo-kiosk-3',
    kind: 'demo_kiosk',
    rect: { x: 296, y: 192, width: 32, height: 32 },
  },
  {
    id: 'reception-desk-right',
    kind: 'reception_desk',
    rect: { x: 360, y: 160, width: 72, height: 32 },
  },
];

/**
 * Cria o interior jogável padrão de uma loja SaaS (30×20 tiles = 480×320 px),
 * com Showroom frontal e Escritório ao fundo separados por divisória de vidro.
 */
export function createStoreInteriorLayout(storeSlug: string): StoreInteriorLayout {
  return {
    storeSlug,
    widthTiles: INTERIOR_WIDTH_TILES,
    heightTiles: INTERIOR_HEIGHT_TILES,
    tileSize: TILE_SIZE,
    worldBounds: { ...INTERIOR_WORLD_BOUNDS },
    spawn: { x: 240, y: 276 },
    showroomRect: { x: 16, y: 128, width: 448, height: 176 },
    officeRect: { x: 16, y: 16, width: 448, height: 96 },
    partitionY: 112,
    doorwayXRange: [208, 272],
    exitRect: { x: 208, y: 288, width: 64, height: 24 },
    hotspots: FLOWCRM_HOTSPOTS.map((hotspot) => ({
      ...hotspot,
      rect: { ...hotspot.rect },
    })),
    colliders: FLOWCRM_COLLIDERS.map((collider) => ({
      ...collider,
      rect: { ...collider.rect },
    })),
  };
}

/**
 * Interior jogável da loja demonstração FlowCRM (30×20 tiles = 480×320 px),
 * fiel ao conceito `docs/conceitos/flowcrm_saas_store_interior.jpg`.
 */
export const FLOWCRM_INTERIOR_LAYOUT: StoreInteriorLayout = createStoreInteriorLayout(
  PHASE1_INTERIOR_STORE_SLUG,
);

export interface RoomCollisionContext {
  roomId: RoomId;
  bounds: Rect;
  colliders: readonly NamedCollider[];
  spawn: Point;
}

export function getStoreInteriorLayout(storeSlug: string): StoreInteriorLayout | null {
  if (!SLUG_REGEX.test(storeSlug)) {
    return null;
  }
  if (storeSlug === FLOWCRM_INTERIOR_LAYOUT.storeSlug) {
    return FLOWCRM_INTERIOR_LAYOUT;
  }
  return createStoreInteriorLayout(storeSlug);
}

/**
 * Retorna o contexto canônico de colisão e spawn para cada sala suportada,
 * garantindo validação idêntica entre servidor e cliente.
 */
export function getRoomCollisionContext(roomId: RoomId): RoomCollisionContext | null {
  if (roomId === STREET_ROOM_ID) {
    return {
      roomId: STREET_ROOM_ID,
      bounds: BLOCK0_LAYOUT.worldBounds,
      colliders: BLOCK0_LAYOUT.colliders,
      spawn: BLOCK0_LAYOUT.spawn,
    };
  }

  if (roomId.startsWith('store:')) {
    const slug = roomId.slice('store:'.length);
    const interior = getStoreInteriorLayout(slug);
    if (!interior) {
      return null;
    }
    return {
      roomId,
      bounds: interior.worldBounds,
      colliders: interior.colliders,
      spawn: interior.spawn,
    };
  }

  return null;
}
