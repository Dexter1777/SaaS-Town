import type { AssetLogicalId, AvatarSkinId, Direction } from '@saas-town/shared';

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

export const INTERIOR_TILESET_META = {
  key: 'tileset-interior-16',
  url: '/assets/tileset-interior-16.png',
  tileWidth: 16,
  tileHeight: 16,
  margin: 1,
  spacing: 2,
  columns: 4,
  rows: 2,
} as const;

export const INTERIOR_TILE_INDICES = {
  interior_wood: 0,
  interior_wood_alt: 1,
  interior_carpet: 2,
  interior_carpet_alt: 3,
  interior_wall: 4,
  interior_wall_base: 5,
  front_glass_window: 6,
  exit_mat: 7,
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

export interface AvatarSkinSheetMeta {
  readonly key: string;
  readonly url: string;
  readonly frameWidth: 16;
  readonly frameHeight: 32;
  readonly label: string;
  readonly swatch: string;
}

export const AVATAR_SKIN_SHEETS: Record<AvatarSkinId, AvatarSkinSheetMeta> = {
  indigo: {
    key: 'avatar_indigo',
    url: '/assets/sprites/avatar_indigo.png',
    frameWidth: 16,
    frameHeight: 32,
    label: 'Índigo',
    swatch: '#4f46e5',
  },
  emerald: {
    key: 'avatar_emerald',
    url: '/assets/sprites/avatar_emerald.png',
    frameWidth: 16,
    frameHeight: 32,
    label: 'Esmeralda',
    swatch: '#10b981',
  },
  coral: {
    key: 'avatar_coral',
    url: '/assets/sprites/avatar_coral.png',
    frameWidth: 16,
    frameHeight: 32,
    label: 'Coral',
    swatch: '#f97316',
  },
  amber: {
    key: 'avatar_amber',
    url: '/assets/sprites/avatar_amber.png',
    frameWidth: 16,
    frameHeight: 32,
    label: 'Âmbar',
    swatch: '#eab308',
  },
  sky: {
    key: 'avatar_sky',
    url: '/assets/sprites/avatar_sky.png',
    frameWidth: 16,
    frameHeight: 32,
    label: 'Céu',
    swatch: '#0ea5e9',
  },
  plum: {
    key: 'avatar_plum',
    url: '/assets/sprites/avatar_plum.png',
    frameWidth: 16,
    frameHeight: 32,
    label: 'Ameixa',
    swatch: '#9333ea',
  },
};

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
  interior_wood: {
    id: 'interior_wood',
    key: INTERIOR_TILESET_META.key,
    kind: 'tile',
    url: INTERIOR_TILESET_META.url,
    width: INTERIOR_TILESET_META.tileWidth,
    height: INTERIOR_TILESET_META.tileHeight,
    originX: 0,
    originY: 0,
    depthRule: 'ground',
    tileIndex: INTERIOR_TILE_INDICES.interior_wood,
    provisional: true,
  },
  interior_carpet: {
    id: 'interior_carpet',
    key: INTERIOR_TILESET_META.key,
    kind: 'tile',
    url: INTERIOR_TILESET_META.url,
    width: INTERIOR_TILESET_META.tileWidth,
    height: INTERIOR_TILESET_META.tileHeight,
    originX: 0,
    originY: 0,
    depthRule: 'ground',
    tileIndex: INTERIOR_TILE_INDICES.interior_carpet,
    provisional: true,
  },
  interior_wall: {
    id: 'interior_wall',
    key: INTERIOR_TILESET_META.key,
    kind: 'tile',
    url: INTERIOR_TILESET_META.url,
    width: INTERIOR_TILESET_META.tileWidth,
    height: INTERIOR_TILESET_META.tileHeight,
    originX: 0,
    originY: 0,
    depthRule: 'ground',
    tileIndex: INTERIOR_TILE_INDICES.interior_wall,
    provisional: true,
  },
  glass_partition: {
    id: 'glass_partition',
    key: 'prop-glass-partition',
    kind: 'image',
    url: '/assets/props/glass_partition.png',
    width: 32,
    height: 32,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  demo_kiosk: {
    id: 'demo_kiosk',
    key: 'prop-demo-kiosk',
    kind: 'image',
    url: '/assets/props/demo_kiosk.png',
    width: 32,
    height: 32,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  feature_board: {
    id: 'feature_board',
    key: 'prop-feature-board',
    kind: 'image',
    url: '/assets/props/feature_board.png',
    width: 80,
    height: 32,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  reception_desk: {
    id: 'reception_desk',
    key: 'prop-reception-desk',
    kind: 'image',
    url: '/assets/props/reception_desk.png',
    width: 80,
    height: 32,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  lounge_sofa: {
    id: 'lounge_sofa',
    key: 'prop-lounge-sofa',
    kind: 'image',
    url: '/assets/props/lounge_sofa.png',
    width: 48,
    height: 64,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  office_table: {
    id: 'office_table',
    key: 'prop-office-table',
    kind: 'image',
    url: '/assets/props/office_table.png',
    width: 96,
    height: 48,
    originX: 0.5,
    originY: 1,
    depthRule: 'y-sort',
    provisional: true,
  },
  office_desk: {
    id: 'office_desk',
    key: 'prop-office-desk',
    kind: 'image',
    url: '/assets/props/office_desk.png',
    width: 80,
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
  'interior_wood',
  'interior_carpet',
  'interior_wall',
  'glass_partition',
  'demo_kiosk',
  'feature_board',
  'reception_desk',
  'lounge_sofa',
  'office_table',
  'office_desk',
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
