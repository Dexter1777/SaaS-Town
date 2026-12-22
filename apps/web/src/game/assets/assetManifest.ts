import type { AssetLogicalId, Direction } from '@saas-town/shared';

export const TILESET_META = {
  key: 'tileset-urban-16',
  url: '/assets/tileset-urban-16.png',
  tileWidth: 16,
  tileHeight: 16,
  margin: 1,
  spacing: 2,
  columns: 4,
  rows: 4,
} as const;

export const TILE_INDICES = {
  grass_base: 0,
  grass_flower: 1,
  sidewalk_light: 2,
  sidewalk_curb_south: 3,
  sidewalk_curb_north: 4,
  asphalt_base: 5,
  asphalt_dash_h: 6,
  crosswalk_stripe: 7,
  brick_wall_main: 8,
  brick_wall_dark: 9,
  brick_window: 10,
  roof_slate: 11,
  roof_trim_teal: 12,
  storefront_glass: 13,
  free_lot_grass: 14,
  parking_mark: 15,
} as const;

export interface AvatarDirectionAnimation {
  readonly row: number;
  readonly idleFrame: number;
  readonly walkFrames: readonly [number, number, number, number];
}

export const AVATAR_SHEET_META: {
  readonly key: 'avatar_base';
  readonly url: '/assets/sprites/avatar_base.png';
  readonly frameWidth: 16;
  readonly frameHeight: 32;
  readonly animations: Record<Direction, AvatarDirectionAnimation>;
} = {
  key: 'avatar_base',
  url: '/assets/sprites/avatar_base.png',
  frameWidth: 16,
  frameHeight: 32,
  animations: {
    down: { row: 0, idleFrame: 0, walkFrames: [0, 1, 2, 3] },
    up: { row: 1, idleFrame: 4, walkFrames: [4, 5, 6, 7] },
    left: { row: 2, idleFrame: 8, walkFrames: [8, 9, 10, 11] },
    right: { row: 3, idleFrame: 12, walkFrames: [12, 13, 14, 15] },
  },
} as const;

export interface AssetManifestEntry {
  id: AssetLogicalId;
  key: string;
  kind: 'tile' | 'image' | 'spritesheet';
  url: string;
  width: number;
  height: number;
  originX: number;
  originY: number;
  depthRule: 'ground' | 'y-sort' | 'overhead';
  tileIndex?: number;
  provisional: true;
}

export const ASSET_MANIFEST: Record<AssetLogicalId, AssetManifestEntry> = {
  brick_wall: {
    id: 'brick_wall',
    key: 'prop-brick-wall',
    kind: 'image',
    url: '/assets/props/brick_wall.png',
    width: 112,
    height: 112,
    originX: 0,
    originY: 0,
    depthRule: 'y-sort',
    provisional: true,
  },
  awning: {
    id: 'awning',
    key: 'prop-awning',
    kind: 'image',
    url: '/assets/props/awning.png',
    width: 96,
    height: 16,
    originX: 0.5,
    originY: 0,
    depthRule: 'y-sort',
    provisional: true,
  },
  glass_door: {
    id: 'glass_door',
    key: 'prop-glass-door',
    kind: 'image',
    url: '/assets/props/glass_door.png',
    width: 32,
    height: 32,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  streetlamp: {
    id: 'streetlamp',
    key: 'prop-streetlamp',
    kind: 'image',
    url: '/assets/props/streetlamp.png',
    width: 16,
    height: 48,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  billboard_street: {
    id: 'billboard_street',
    key: 'prop-billboard-street',
    kind: 'image',
    url: '/assets/props/billboard_street.png',
    width: 48,
    height: 48,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  billboard_roof: {
    id: 'billboard_roof',
    key: 'prop-billboard-roof',
    kind: 'image',
    url: '/assets/props/billboard_roof.png',
    width: 64,
    height: 32,
    originX: 0.5,
    originY: 1,
    depthRule: 'overhead',
    provisional: true,
  },
  car_red: {
    id: 'car_red',
    key: 'prop-car-red',
    kind: 'image',
    url: '/assets/props/car_red.png',
    width: 64,
    height: 32,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  bus_stop: {
    id: 'bus_stop',
    key: 'prop-bus-stop',
    kind: 'image',
    url: '/assets/props/bus_stop.png',
    width: 64,
    height: 48,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  avatar_base: {
    id: 'avatar_base',
    key: AVATAR_SHEET_META.key,
    kind: 'spritesheet',
    url: AVATAR_SHEET_META.url,
    width: AVATAR_SHEET_META.frameWidth,
    height: AVATAR_SHEET_META.frameHeight,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  sidewalk: {
    id: 'sidewalk',
    key: TILESET_META.key,
    kind: 'tile',
    url: TILESET_META.url,
    width: TILESET_META.tileWidth,
    height: TILESET_META.tileHeight,
    originX: 0,
    originY: 0,
    depthRule: 'ground',
    tileIndex: TILE_INDICES.sidewalk_light,
    provisional: true,
  },
  asphalt: {
    id: 'asphalt',
    key: TILESET_META.key,
    kind: 'tile',
    url: TILESET_META.url,
    width: TILESET_META.tileWidth,
    height: TILESET_META.tileHeight,
    originX: 0,
    originY: 0,
    depthRule: 'ground',
    tileIndex: TILE_INDICES.asphalt_base,
    provisional: true,
  },
  crosswalk: {
    id: 'crosswalk',
    key: TILESET_META.key,
    kind: 'tile',
    url: TILESET_META.url,
    width: TILESET_META.tileWidth,
    height: TILESET_META.tileHeight,
    originX: 0,
    originY: 0,
    depthRule: 'ground',
    tileIndex: TILE_INDICES.crosswalk_stripe,
    provisional: true,
  },
  tree: {
    id: 'tree',
    key: 'prop-tree',
    kind: 'image',
    url: '/assets/props/tree.png',
    width: 32,
    height: 48,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  cafe_table: {
    id: 'cafe_table',
    key: 'prop-cafe-table',
    kind: 'image',
    url: '/assets/props/cafe_table.png',
    width: 32,
    height: 32,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  free_lot_sign: {
    id: 'free_lot_sign',
    key: 'prop-free-lot-sign',
    kind: 'image',
    url: '/assets/props/free_lot_sign.png',
    width: 48,
    height: 32,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
};

export const REQUIRED_ASSET_IDS: readonly AssetLogicalId[] = [
  'brick_wall',
  'awning',
  'glass_door',
  'streetlamp',
  'billboard_street',
  'billboard_roof',
  'car_red',
  'bus_stop',
  'avatar_base',
  'sidewalk',
  'asphalt',
  'crosswalk',
  'tree',
  'cafe_table',
  'free_lot_sign',
] as const;

export function getAssetEntry(id: AssetLogicalId): AssetManifestEntry {
  return ASSET_MANIFEST[id];
}

export function isManifestComplete(): boolean {
  return REQUIRED_ASSET_IDS.every((id) => {
    const entry = ASSET_MANIFEST[id];
    return Boolean(entry && entry.id === id && entry.url.startsWith('/assets/'));
  });
}
