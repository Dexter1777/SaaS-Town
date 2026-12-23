import type { CommunityTopic, StorePresentationFields } from './communityTypes.js';
import type { AVATAR_SKIN_IDS, STREET_ROOM_ID } from './constants.js';
import type { EmoteKind } from './livingCityTypes.js';
import type { VoiceRoomId } from './voiceTypes.js';

export type Direction = 'down' | 'up' | 'left' | 'right';

export type AssetLogicalId =
  | 'brick_wall'
  | 'awning'
  | 'glass_door'
  | 'streetlamp'
  | 'billboard_street'
  | 'billboard_roof'
  | 'car_red'
  | 'bus_stop'
  | 'avatar_base'
  | 'sidewalk'
  | 'asphalt'
  | 'crosswalk'
  | 'tree'
  | 'cafe_table'
  | 'free_lot_sign'
  | 'interior_wood'
  | 'interior_carpet'
  | 'interior_wall'
  | 'glass_partition'
  | 'demo_kiosk'
  | 'feature_board'
  | 'reception_desk'
  | 'lounge_sofa'
  | 'office_table'
  | 'office_desk'
  | 'plaza_cobble'
  | 'fountain'
  | 'park_bench'
  | 'voice_table'
  | 'request_board'
  | 'events_board'
  | 'corporate_tower'
  | 'corporate_tower_tall'
  | 'expansion_barrier'
  | 'billboard_tower';

export type FacadeStyle = 'brick' | 'corporate_tower';

export type DistrictId =
  'vendas-marketing' | 'ia-dados' | 'dev-produto' | 'financas-ops' | 'praca-central';

export interface DistrictDefinition {
  id: DistrictId;
  name: string;
  bounds: Rect;
  fastTravelPoint: Point;
}

export interface BillboardSlotDefinition {
  slotId: string;
  x: number;
  y: number;
  kind: 'street' | 'roof' | 'tower';
  defaultLabel: string;
}

export interface ActiveBillboardSlot extends BillboardSlotDefinition {
  storeId: string | null;
  storeSlug: string | null;
  storeName: string;
  accentColor: string;
  tagline: string;
  isNew: boolean;
  contentKind?: 'store' | 'unanswered_request';
  plazaRequestId?: string | null;
  plazaRequestTopic?: CommunityTopic | null;
  unansweredHours?: number | null;
}

export interface TownBlockRecord {
  streetId: string;
  blockIndex: number;
  unlockedAt: string;
}

export type AvatarSkinId = (typeof AVATAR_SKIN_IDS)[number];

export type RoomId = typeof STREET_ROOM_ID | `store:${string}`;

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Point, Size {}

export type LotStatus = 'demo' | 'free' | 'occupied' | 'pending';

export interface LotDefinition {
  lotIndex: number;
  streetId: string;
  blockIndex: number;
  bounds: Rect;
  collider: Rect;
  doorRect?: Rect;
  status: LotStatus;
  label: string;
  storeSlug?: string;
  accentColor: string;
  hasRooftopBillboard?: boolean;
  facadeStyle?: FacadeStyle;
}

export type PropColliderKind =
  | 'border'
  | 'building'
  | 'free_lot'
  | 'streetlamp'
  | 'car'
  | 'billboard_street'
  | 'bus_stop'
  | 'cafe_table'
  | 'interior_wall'
  | 'glass_partition'
  | 'demo_kiosk'
  | 'reception_desk'
  | 'lounge_sofa'
  | 'office_table'
  | 'office_desk'
  | 'fountain'
  | 'park_bench'
  | 'voice_table'
  | 'plaza_board'
  | 'corporate_tower'
  | 'expansion_barrier';

export interface NamedCollider {
  id: string;
  kind: PropColliderKind;
  rect: Rect;
}

export interface BlockPropPlacement {
  id: string;
  assetId: Extract<
    AssetLogicalId,
    | 'streetlamp'
    | 'billboard_street'
    | 'billboard_roof'
    | 'car_red'
    | 'bus_stop'
    | 'tree'
    | 'cafe_table'
    | 'fountain'
    | 'park_bench'
    | 'voice_table'
    | 'request_board'
    | 'events_board'
    | 'corporate_tower'
    | 'corporate_tower_tall'
    | 'expansion_barrier'
    | 'billboard_tower'
  >;
  /** Foot-center anchor in world pixels for Y-sorting (origin 0.5, 1). */
  x: number;
  y: number;
  label?: string;
  /** Optional collision rectangle at prop base. */
  collider?: Rect;
}

export type PlazaHotspotKind = 'voice_table' | 'request_board' | 'events_board';

export interface PlazaHotspot {
  id: string;
  kind: PlazaHotspotKind;
  label: string;
  rect: Rect;
  interactX: number;
  interactY: number;
  voiceRoomId?: VoiceRoomId;
}

export interface BlockCollisionMap {
  streetId: string;
  streetName: string;
  blockIndex: number;
  widthTiles: number;
  heightTiles: number;
  tileSize: number;
  worldBounds: Rect;
  spawn: Point;
  northSidewalkBand: Rect;
  roadBand: Rect;
  crosswalkRect: Rect;
  southSidewalkBand: Rect;
  plazaRect: Rect;
  plazaHotspots: PlazaHotspot[];
  districts: DistrictDefinition[];
  roadBands: Rect[];
  sidewalkBands: Rect[];
  crosswalkRects: Rect[];
  billboardSlots: BillboardSlotDefinition[];
  lots: LotDefinition[];
  props: BlockPropPlacement[];
  colliders: NamedCollider[];
}

export interface PlayerProfile {
  actorKey: string;
  displayName: string;
  skin: AvatarSkinId;
  intentTag: string;
}

export interface FeatureFlags {
  streetVoice: boolean;
  coupons: boolean;
  privateLeads: boolean;
  conversionMetrics: boolean;
}

export type ModerationAction = 'kick' | 'suspend';

export interface ModerationSanctionItem {
  id: string;
  targetActorKey: string;
  targetUserId: string | null;
  action: ModerationAction;
  reason: string;
  expiresAt: string | null;
  createdBy: string;
  createdAt: string;
}

export interface PlayerSnapshot extends PlayerProfile {
  x: number;
  y: number;
  direction: Direction;
  isMoving: boolean;
  roomId: RoomId;
  /** Papel atribuído exclusivamente pelo servidor; nunca aceito do cliente. */
  serverRole?: 'admin' | 'member' | null;
  offerTopics?: CommunityTopic[];
  needTopics?: CommunityTopic[];
  helpfulRepliesCount?: number;
  /** Selo de anfitrião concedido exclusivamente por admin. */
  isHost?: boolean;
  activeEmote?: EmoteKind | null;
}

export interface ChatMessagePayload {
  id: string;
  senderKey: string;
  senderName: string;
  senderSkin: AvatarSkinId;
  roomId: RoomId;
  text: string;
  bubbleText: string;
  timestamp: string;
}

export type ReportTargetType =
  | 'chat_message'
  | 'user'
  | 'store'
  | 'voice_call'
  | 'question'
  | 'plaza_request'
  | 'plaza_reply'
  | 'guestbook_entry';

/**
 * DTOs públicos de loja (Regra 3):
 * Nunca expõem `couponCode`, `coupon_code`, leads ou e-mails.
 */
export interface PublicStoreSummary extends StorePresentationFields {
  id?: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  highlights: string[];
  streetId: string;
  streetName: string;
  lotIndex: number | null;
  category: string;
  websiteUrl: string;
  demoUrl: string | null;
  accentColor: string;
  logoUrl?: string | null;
  outdoorTagline?: string | null;
  profileTags?: string[];
  isDemo: boolean;
  couponDescription: string | null;
  hasInterior: boolean;
  facadeStyle?: FacadeStyle;
  approvedAt?: string | null;
  isNew?: boolean;
  recommendationsCount?: number;
}

export type PublicStoreDetail = PublicStoreSummary;

export interface DemoStoreSeed {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  highlights: readonly string[];
  streetId: string;
  streetName: string;
  lotIndex: number | null;
  category: string;
  websiteUrl: string;
  demoUrl: string | null;
  accentColor: string;
  isDemo: true;
  couponDescription: string | null;
  hasInterior: boolean;
  facadeStyle?: FacadeStyle;
}

export type InteriorHotspotKind =
  | 'kiosk_demo'
  | 'kiosk_value'
  | 'kiosk_coupon'
  | 'feature_board'
  | 'reception'
  | 'office_table'
  | 'exit';

export interface InteriorHotspot {
  id: string;
  kind: InteriorHotspotKind;
  label: string;
  rect: Rect;
  interactX: number;
  interactY: number;
}

export interface StoreInteriorLayout {
  storeSlug: string;
  widthTiles: number;
  heightTiles: number;
  tileSize: number;
  worldBounds: Rect;
  spawn: Point;
  showroomRect: Rect;
  officeRect: Rect;
  partitionY: number;
  doorwayXRange: [number, number];
  exitRect: Rect;
  hotspots: InteriorHotspot[];
  colliders: NamedCollider[];
}

export interface HealthResponse {
  status: 'ok';
  phase: number;
  street: {
    id: string;
    name: string;
    lotCount: number;
  };
  stores: {
    total: number;
    demo: number;
  };
  demoStores: Array<{
    slug: string;
    name: string;
    tagline: string;
    streetId: string;
    lotIndex: number | null;
    isDemo: true;
    accentColor: string;
  }>;
  timestamp: string;
}
