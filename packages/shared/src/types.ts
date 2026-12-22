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
  | 'free_lot_sign';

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
  bounds: Rect;
  collider: Rect;
  doorRect?: Rect;
  status: LotStatus;
  label: string;
  storeSlug?: string;
  accentColor: string;
  hasRooftopBillboard?: boolean;
}

export type PropColliderKind =
  | 'border'
  | 'building'
  | 'free_lot'
  | 'streetlamp'
  | 'car'
  | 'billboard_street'
  | 'bus_stop'
  | 'cafe_table';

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
  >;
  /** Foot-center anchor in world pixels for Y-sorting (origin 0.5, 1). */
  x: number;
  y: number;
  label?: string;
  /** Optional collision rectangle at prop base. */
  collider?: Rect;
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
  lots: LotDefinition[];
  props: BlockPropPlacement[];
  colliders: NamedCollider[];
}

export interface DemoStoreSeed {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  streetId: string;
  streetName: string;
  lotIndex: number | null;
  category: string;
  websiteUrl: string;
  accentColor: string;
  isDemo: true;
  couponDescription: string | null;
}

export interface HealthResponse {
  status: 'ok';
  phase: 0;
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
