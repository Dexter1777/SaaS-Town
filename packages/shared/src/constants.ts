export const TILE_SIZE = 16;

export const STREET_1_ID = 'vendas-marketing';
export const STREET_1_NAME = 'Vendas & Marketing';
export const STREET_1_LOT_COUNT = 6;

export const STREET_2_ID = 'ia-dados';
export const STREET_2_NAME = 'IA & Dados';

export const STREET_3_ID = 'dev-produto';
export const STREET_3_NAME = 'Dev & Produto';

export const STREET_4_ID = 'financas-ops';
export const STREET_4_NAME = 'Finanças & Ops';

export const ALL_STREETS = [
  { id: 'vendas-marketing', name: 'Vendas & Marketing', shortName: 'Vendas & Mkt' },
  { id: 'ia-dados', name: 'IA & Dados', shortName: 'IA & Dados' },
  { id: 'dev-produto', name: 'Dev & Produto', shortName: 'Dev & Prod' },
  { id: 'financas-ops', name: 'Finanças & Ops', shortName: 'Finanças' },
] as const;

export const INITIAL_LOTS_PER_STREET = 6;
export const EXPANSION_LOTS_PER_BLOCK = 4;
export const MAX_LOTS_PER_STREET = 10;
export const EXPANSION_FREE_LOTS_THRESHOLD = 1;

export const BILLBOARD_ROTATION_MS = 30_000;
export const BILLBOARD_NEW_STORE_WEIGHT = 3;

export const BLOCK0_WIDTH_TILES = 108;
export const BLOCK0_HEIGHT_TILES = 84;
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

export const CONSENT_POLICY_VERSION = 'v1.0-2026-12';
export const MAX_STORES_PER_ACCOUNT = 2;
export const NEW_STORE_BADGE_DAYS = 7;

export const LOGO_MAX_BYTES = 512 * 1024;
export const LOGO_MAX_DIMENSION = 256;

export const ANALYTICS_DEDUP_WINDOW_MS = 10 * 60 * 1000;

export const STORE_NAME_MAX_LENGTH = 48;
export const STORE_TAGLINE_MAX_LENGTH = 80;
export const STORE_OUTDOOR_MAX_LENGTH = 40;
export const STORE_HIGHLIGHTS_MAX_COUNT = 3;

export const STORE_PROFILE_TAGS = [
  'Agências',
  'E-commerce',
  'Solo Founders',
  'Vendas',
  'IA',
] as const;

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const VOICE_MAX_PARTICIPANTS = 5;
/** Distância máxima (px) de uma mesa de voz da praça antes da desconexão automática. */
export const VOICE_TABLE_MAX_DISTANCE_PX = 96;

export const PLAZA_REQUEST_TITLE_MAX = 80;
export const PLAZA_REQUEST_DESC_MAX = 500;
export const PLAZA_REPLY_MAX = 400;
export const PLAZA_EVENT_TITLE_MAX = 80;
export const PLAZA_EVENT_DESC_MAX = 500;

export const PLAZA_VOICE_TABLES = ['mesa-1', 'mesa-2'] as const;

export const GUEST_COOKIE_NAME = 'st_guest';
export const IP_HASH_RETENTION_HOURS_DEFAULT = 24;
export const CHAT_SERVER_BUFFER_MAX = 500;
export const VOICE_INVITE_RATE_LIMIT_MS = 5000;
export const TELEPORT_RATE_LIMIT_MS = 2000;
export const PROFILE_UPDATE_RATE_LIMIT_MS = 3000;
export const ANALYTICS_RATE_LIMIT_PER_MIN = 30;

export const DEFAULT_FEATURE_FLAGS = {
  streetVoice: false,
  coupons: false,
  privateLeads: false,
  conversionMetrics: false,
} as const;

export const COMMUNITY_TOPICS = [
  'marketing',
  'vendas',
  'seguranca',
  'produto',
  'codigo',
  'design',
  'juridico',
  'financas',
  'parcerias',
  'outros',
] as const;

export const COMMUNITY_TOPIC_LABELS: Record<(typeof COMMUNITY_TOPICS)[number], string> = {
  marketing: 'Marketing',
  vendas: 'Vendas',
  seguranca: 'Segurança',
  produto: 'Produto',
  codigo: 'Código',
  design: 'Design',
  juridico: 'Jurídico',
  financas: 'Finanças',
  parcerias: 'Parcerias',
  outros: 'Outros',
};

export const MAX_TOPICS_PER_KIND = 3;

export const HELP_REQUEST_KINDS = ['duvida', 'feedback', 'parceria', 'procurando'] as const;

export const HELP_REQUEST_KIND_LABELS: Record<(typeof HELP_REQUEST_KINDS)[number], string> = {
  duvida: 'Dúvida',
  feedback: 'Feedback',
  parceria: 'Parceria',
  procurando: 'Procurando',
};

export const PRODUCT_STAGES = ['ideia', 'mvp', 'beta', 'producao', 'escala'] as const;

export const PRODUCT_STAGE_LABELS: Record<(typeof PRODUCT_STAGES)[number], string> = {
  ideia: 'Ideia',
  mvp: 'MVP',
  beta: 'Beta',
  producao: 'Em produção',
  escala: 'Em escala',
};

export const STORE_PRESENTATION_LONG_MAX = 400;
export const STORE_PRESENTATION_PARTNERSHIP_MAX = 300;

export const UNANSWERED_BILLBOARD_HOURS = 48;
export const PLAZA_BILLBOARD_SLOT_ID = 'bb-tower-east-plaza';
export const NOTIFICATIONS_MAX_LIMIT = 50;
