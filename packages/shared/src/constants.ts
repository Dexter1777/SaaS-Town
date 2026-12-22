export const TILE_SIZE = 16;

export const STREET_1_ID = 'vendas-marketing';
export const STREET_1_NAME = 'Vendas & Marketing';
export const STREET_1_LOT_COUNT = 6;

export const STREET_2_ID = 'ia-dados';
export const STREET_2_NAME = 'IA & Dados';

export const BLOCK0_WIDTH_TILES = 48;
export const BLOCK0_HEIGHT_TILES = 30;
export const BLOCK0_WIDTH_PX = BLOCK0_WIDTH_TILES * TILE_SIZE;
export const BLOCK0_HEIGHT_PX = BLOCK0_HEIGHT_TILES * TILE_SIZE;

export const PLAYER_SPEED_PX = 96;
export const PLAYER_MAX_SPEED_PX_PER_SEC = 144;
export const PLAYER_HITBOX = {
  width: 12,
  height: 8,
} as const;

export const CHAT_RADIUS_PX = 320;
export const CHAT_RATE_LIMIT_MS = 1000;
export const CHAT_MAX_LENGTH = 200;
export const CHAT_BUBBLE_MAX_LENGTH = 80;
export const CHAT_BUBBLE_DURATION_MS = 6000;

export const DISPLAY_NAME_MAX_LENGTH = 20;
export const INTENT_TAG_MAX_LENGTH = 32;

export const STREET_ROOM_ID = 'street:main' as const;

export const INTERIOR_WIDTH_TILES = 30;
export const INTERIOR_HEIGHT_TILES = 20;
export const INTERIOR_WIDTH_PX = INTERIOR_WIDTH_TILES * TILE_SIZE;
export const INTERIOR_HEIGHT_PX = INTERIOR_HEIGHT_TILES * TILE_SIZE;

export const AVATAR_SKIN_IDS = ['indigo', 'emerald', 'coral', 'amber', 'sky', 'plum'] as const;

export const INTENT_TAG_PRESETS = [
  'Visitante',
  'Procurando CRM',
  'Agência',
  'Dev/Parceiro',
  'Founder',
] as const;

export const PHASE1_INTERIOR_STORE_SLUG = 'flowcrm';
