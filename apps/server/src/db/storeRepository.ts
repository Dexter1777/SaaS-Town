import {
  type ActiveBillboardSlot,
  type AdminStoreAction,
  type AdminStoreReviewItem,
  ALL_LOTS,
  ALL_STREETS,
  type CreateStoreInput,
  type DemoStoreSeed,
  type DistrictId,
  EXPANSION_FREE_LOTS_THRESHOLD,
  type FacadeStyle,
  type FeatureFlags,
  type FounderStoreRecord,
  type HealthResponse,
  INITIAL_LOTS_PER_STREET,
  isStoreRecentlyApproved,
  isValidProductStage,
  MAX_LOTS_PER_STREET,
  type ProductStage,
  type PublicStoreDetail,
  type PublicStoreSummary,
  STREET_1_ID,
  STREET_1_LOT_COUNT,
  STREET_1_NAME,
  type StorePendingChanges,
  type StoreStatus,
  type TownBlockRecord,
  type UpdateStoreInput,
} from '@saas-town/shared';
import { and, asc, count, eq, ne, type SQL, sql } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { saasStores, storeRecommendations, townBlocks, users } from './schema.js';

export type PublicDemoStoreSummary = HealthResponse['demoStores'][number];

export interface StoreCounts {
  total: number;
  demo: number;
}

export interface ListPublicStoresFilters {
  q?: string;
  streetId?: string;
}

export interface TownLotState {
  streetId: string;
  lotIndex: number;
  blockIndex: number;
  status: 'demo' | 'approved' | 'pending' | 'free' | 'locked';
  store: PublicStoreSummary | null;
}

export interface TownStateResponse {
  street: {
    id: string;
    name: string;
    lotCount: number;
  };
  streets: typeof ALL_STREETS;
  lots: TownLotState[];
  unlockedBlocks: TownBlockRecord[];
  billboards: ActiveBillboardSlot[];
  districtOnlineCounts: Record<DistrictId, number>;
  features?: FeatureFlags;
}

export interface BillboardStoreCandidate {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  accentColor: string;
  outdoorTagline: string | null;
  isNew: boolean;
  verifiedRecommendations: number;
}

export interface ExpansionUnlockResult {
  unlocked: boolean;
  block?: TownBlockRecord;
  newLotIndices: number[];
}

export type { AdminStoreAction };

export class StoreConstraintError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 409) {
    super(message);
    this.name = 'StoreConstraintError';
    this.statusCode = statusCode;
  }
}

export interface StoreRepository {
  listDemoStores(): Promise<PublicDemoStoreSummary[]>;
  listPublicStores(filters?: ListPublicStoresFilters): Promise<PublicStoreSummary[]>;
  getPublicStoreBySlug(slug: string): Promise<PublicStoreDetail | null>;
  getPublicStoreById(id: number): Promise<PublicStoreDetail | null>;
  listUnlockedBlocks(): Promise<TownBlockRecord[]>;
  checkAndUnlockExpansionBlock(streetId: string): Promise<ExpansionUnlockResult>;
  listStoresForBillboards(): Promise<BillboardStoreCandidate[]>;
  getTownState(runtime?: {
    billboards?: ActiveBillboardSlot[];
    districtOnlineCounts?: Record<DistrictId, number>;
    features?: FeatureFlags;
  }): Promise<TownStateResponse>;
  findStoreByIdOrSlug(idOrSlug: string): Promise<FounderStoreRecord | null>;
  listFounderStores(ownerId: string): Promise<FounderStoreRecord[]>;
  createFounderStore(
    ownerId: string,
    maxStoresLimit: number,
    input: CreateStoreInput,
  ): Promise<FounderStoreRecord>;
  updateFounderStore(
    storeId: number,
    ownerId: string,
    patch: UpdateStoreInput,
  ): Promise<{ store: FounderStoreRecord; pendingReview: boolean; liveChanged: boolean }>;
  setStoreLogo(
    storeId: number,
    ownerId: string,
    logoUrl: string,
  ): Promise<{ store: FounderStoreRecord; pendingReview: boolean }>;
  deactivateStore(
    storeId: number,
    ownerId: string,
  ): Promise<{ slug: string; streetId: string; lotIndex: number | null } | null>;
  listAdminStores(): Promise<AdminStoreReviewItem[]>;
  applyAdminStoreAction(
    storeId: number,
    action: AdminStoreAction,
  ): Promise<{
    store: FounderStoreRecord;
    publicStore: PublicStoreDetail | null;
    event: 'created' | 'updated' | 'removed' | null;
  } | null>;
  countStores(): Promise<StoreCounts>;
  upsertDemoSeeds(seeds: readonly DemoStoreSeed[]): Promise<number>;
}

/**
 * Selecao ESTRITAMENTE publica (Regra 3):
 * NUNCA inclui `couponCode`, `ownerId`, `pendingChangesJson`, leads ou e-mails.
 */
const PUBLIC_STORE_COLUMNS = {
  id: saasStores.id,
  slug: saasStores.slug,
  name: saasStores.name,
  tagline: saasStores.tagline,
  description: saasStores.description,
  highlightsJson: saasStores.highlightsJson,
  streetId: saasStores.streetId,
  streetName: saasStores.streetName,
  lotIndex: saasStores.lotIndex,
  category: saasStores.category,
  websiteUrl: saasStores.websiteUrl,
  demoUrl: saasStores.demoUrl,
  accentColor: saasStores.accentColor,
  logoUrl: saasStores.logoUrl,
  outdoorTagline: saasStores.outdoorTagline,
  profileTagsJson: saasStores.profileTagsJson,
  isDemo: saasStores.isDemo,
  couponDescription: saasStores.couponDescription,
  hasInterior: saasStores.hasInterior,
  facadeStyle: saasStores.facadeStyle,
  productStage: saasStores.productStage,
  whatILearned: saasStores.whatILearned,
  whereImStuck: saasStores.whereImStuck,
  partnershipOffer: saasStores.partnershipOffer,
  partnershipSeek: saasStores.partnershipSeek,
  approvedAt: saasStores.approvedAt,
};

function normalizeProductStage(raw: string | null | undefined): ProductStage | null {
  return raw && isValidProductStage(raw) ? raw : null;
}

function normalizeOptionalText(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

function normalizeFacadeStyle(raw: string | null | undefined): FacadeStyle {
  return raw === 'corporate_tower' ? 'corporate_tower' : 'brick';
}

function parseStringArray(raw: string | null | undefined): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function parsePendingChanges(raw: string | null | undefined): StorePendingChanges | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as StorePendingChanges;
  } catch {
    return null;
  }
}

function resolveStreetName(streetId: string): string | null {
  const street = ALL_STREETS.find((item) => item.id === streetId);
  return street ? street.name : null;
}

function parseNumericStoreId(idOrSlug: string): number | null {
  if (!/^\d+$/.test(idOrSlug.trim())) {
    return null;
  }
  const value = Number.parseInt(idOrSlug.trim(), 10);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function toPublicStoreDto(
  row: {
    id: number;
    slug: string;
    name: string;
    tagline: string;
    description: string;
    highlightsJson: string;
    streetId: string;
    streetName: string;
    lotIndex: number | null;
    category: string;
    websiteUrl: string;
    demoUrl: string | null;
    accentColor: string;
    logoUrl: string | null;
    outdoorTagline: string | null;
    profileTagsJson: string;
    isDemo: boolean;
    couponDescription: string | null;
    hasInterior: boolean;
    facadeStyle: string;
    productStage: string | null;
    whatILearned: string | null;
    whereImStuck: string | null;
    partnershipOffer: string | null;
    partnershipSeek: string | null;
    approvedAt: string | null;
  },
  recommendationsCount = 0,
): PublicStoreSummary {
  return {
    id: String(row.id),
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    highlights: parseStringArray(row.highlightsJson),
    streetId: row.streetId,
    streetName: row.streetName,
    lotIndex: row.lotIndex,
    category: row.category,
    websiteUrl: row.websiteUrl,
    demoUrl: row.demoUrl,
    accentColor: row.accentColor,
    logoUrl: row.logoUrl,
    outdoorTagline: row.outdoorTagline,
    profileTags: parseStringArray(row.profileTagsJson),
    isDemo: row.isDemo,
    couponDescription: row.couponDescription,
    hasInterior: row.hasInterior,
    facadeStyle: normalizeFacadeStyle(row.facadeStyle),
    productStage: normalizeProductStage(row.productStage),
    whatILearned: row.whatILearned,
    whereImStuck: row.whereImStuck,
    partnershipOffer: row.partnershipOffer,
    partnershipSeek: row.partnershipSeek,
    approvedAt: row.approvedAt,
    isNew: !row.isDemo && isStoreRecentlyApproved(row.approvedAt),
    recommendationsCount,
  };
}

function toFounderStoreRecord(row: typeof saasStores.$inferSelect): FounderStoreRecord {
  return {
    id: String(row.id),
    ownerId: row.ownerId ?? '',
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    highlights: parseStringArray(row.highlightsJson),
    streetId: row.streetId,
    streetName: row.streetName,
    lotIndex: row.lotIndex,
    category: row.category,
    websiteUrl: row.websiteUrl,
    demoUrl: row.demoUrl,
    accentColor: row.accentColor,
    logoUrl: row.logoUrl,
    outdoorTagline: row.outdoorTagline,
    profileTags: parseStringArray(row.profileTagsJson),
    couponCode: row.couponCode,
    couponDescription: row.couponDescription,
    status: row.status as StoreStatus,
    isDemo: row.isDemo,
    hasInterior: row.hasInterior,
    facadeStyle: normalizeFacadeStyle(row.facadeStyle),
    productStage: normalizeProductStage(row.productStage),
    whatILearned: row.whatILearned,
    whereImStuck: row.whereImStuck,
    partnershipOffer: row.partnershipOffer,
    partnershipSeek: row.partnershipSeek,
    pendingChanges: parsePendingChanges(row.pendingChangesJson),
    approvedAt: row.approvedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function getRecommendationsCountMap(db: AppDatabase): Map<number, number> {
  const rows = db
    .select({
      storeId: storeRecommendations.storeId,
      total: sql<number>`count(*)`,
    })
    .from(storeRecommendations)
    .groupBy(storeRecommendations.storeId)
    .all();

  const map = new Map<number, number>();
  for (const row of rows) {
    map.set(row.storeId, Number(row.total));
  }
  return map;
}

const EMPTY_DISTRICT_COUNTS: Record<DistrictId, number> = {
  'vendas-marketing': 0,
  'ia-dados': 0,
  'dev-produto': 0,
  'financas-ops': 0,
  'praca-central': 0,
};

export function createSqliteStoreRepository(db: AppDatabase): StoreRepository {
  const readUnlockedBlocks = (): TownBlockRecord[] => {
    const rows = db
      .select({
        streetId: townBlocks.streetId,
        blockIndex: townBlocks.blockIndex,
        unlockedAt: townBlocks.unlockedAt,
      })
      .from(townBlocks)
      .orderBy(asc(townBlocks.streetId), asc(townBlocks.blockIndex))
      .all();
    return rows;
  };

  return {
    async listDemoStores(): Promise<PublicDemoStoreSummary[]> {
      const rows = db
        .select({
          slug: saasStores.slug,
          name: saasStores.name,
          tagline: saasStores.tagline,
          streetId: saasStores.streetId,
          lotIndex: saasStores.lotIndex,
          accentColor: saasStores.accentColor,
        })
        .from(saasStores)
        .where(eq(saasStores.isDemo, true))
        .orderBy(asc(saasStores.id))
        .all();

      return rows.map((row) => ({
        slug: row.slug,
        name: row.name,
        tagline: row.tagline,
        streetId: row.streetId,
        lotIndex: row.lotIndex,
        isDemo: true as const,
        accentColor: row.accentColor,
      }));
    },

    async listPublicStores(filters: ListPublicStoresFilters = {}): Promise<PublicStoreSummary[]> {
      const conditions: SQL[] = [eq(saasStores.status, 'approved')];
      const streetId = filters.streetId?.trim();
      if (streetId) {
        conditions.push(eq(saasStores.streetId, streetId));
      }

      const rows = db
        .select(PUBLIC_STORE_COLUMNS)
        .from(saasStores)
        .where(and(...conditions))
        .orderBy(asc(saasStores.id))
        .all();

      const recMap = getRecommendationsCountMap(db);
      const dtos = rows.map((row) => toPublicStoreDto(row, recMap.get(row.id) ?? 0));
      const query = filters.q?.trim().toLowerCase();
      if (!query) {
        return dtos;
      }

      return dtos.filter((store) => {
        if (
          store.name.toLowerCase().includes(query) ||
          store.tagline.toLowerCase().includes(query) ||
          store.description.toLowerCase().includes(query) ||
          store.category.toLowerCase().includes(query) ||
          store.slug.toLowerCase().includes(query)
        ) {
          return true;
        }
        return (
          store.highlights.some((item) => item.toLowerCase().includes(query)) ||
          (store.profileTags?.some((tag) => tag.toLowerCase().includes(query)) ?? false)
        );
      });
    },

    async getPublicStoreBySlug(slug: string): Promise<PublicStoreDetail | null> {
      const normalized = slug.trim().toLowerCase();
      if (!normalized) {
        return null;
      }

      const row = db
        .select(PUBLIC_STORE_COLUMNS)
        .from(saasStores)
        .where(and(eq(saasStores.slug, normalized), eq(saasStores.status, 'approved')))
        .get();

      if (!row) {
        return null;
      }
      const recRow = db
        .select({ total: sql<number>`count(*)` })
        .from(storeRecommendations)
        .where(eq(storeRecommendations.storeId, row.id))
        .get();
      return toPublicStoreDto(row, Number(recRow?.total ?? 0));
    },

    async getPublicStoreById(id: number): Promise<PublicStoreDetail | null> {
      const row = db
        .select(PUBLIC_STORE_COLUMNS)
        .from(saasStores)
        .where(and(eq(saasStores.id, id), eq(saasStores.status, 'approved')))
        .get();

      if (!row) {
        return null;
      }
      const recRow = db
        .select({ total: sql<number>`count(*)` })
        .from(storeRecommendations)
        .where(eq(storeRecommendations.storeId, row.id))
        .get();
      return toPublicStoreDto(row, Number(recRow?.total ?? 0));
    },

    async listUnlockedBlocks(): Promise<TownBlockRecord[]> {
      return readUnlockedBlocks();
    },

    async checkAndUnlockExpansionBlock(streetId: string): Promise<ExpansionUnlockResult> {
      if (!resolveStreetName(streetId)) {
        return { unlocked: false, newLotIndices: [] };
      }

      const existingBlock = db
        .select({ id: townBlocks.id })
        .from(townBlocks)
        .where(and(eq(townBlocks.streetId, streetId), eq(townBlocks.blockIndex, 1)))
        .get();

      if (existingBlock) {
        return { unlocked: false, newLotIndices: [] };
      }

      const occupiedRow = db
        .select({ total: sql<number>`count(*)` })
        .from(saasStores)
        .where(and(eq(saasStores.streetId, streetId), ne(saasStores.status, 'inactive')))
        .get();

      const occupiedCount = Number(occupiedRow?.total ?? 0);
      const freeLots = INITIAL_LOTS_PER_STREET - occupiedCount;

      if (freeLots > EXPANSION_FREE_LOTS_THRESHOLD) {
        return { unlocked: false, newLotIndices: [] };
      }

      const unlockedAt = new Date().toISOString();
      const inserted = db
        .insert(townBlocks)
        .values({
          id: `${streetId}:1`,
          streetId,
          blockIndex: 1,
          unlockedAt,
        })
        .onConflictDoNothing()
        .run();

      if (inserted.changes === 0) {
        return { unlocked: false, newLotIndices: [] };
      }

      return {
        unlocked: true,
        block: {
          streetId,
          blockIndex: 1,
          unlockedAt,
        },
        newLotIndices: [6, 7, 8, 9],
      };
    },

    async listStoresForBillboards(): Promise<BillboardStoreCandidate[]> {
      const storeRows = db
        .select({
          id: saasStores.id,
          slug: saasStores.slug,
          name: saasStores.name,
          tagline: saasStores.tagline,
          accentColor: saasStores.accentColor,
          outdoorTagline: saasStores.outdoorTagline,
          isDemo: saasStores.isDemo,
          approvedAt: saasStores.approvedAt,
        })
        .from(saasStores)
        .where(eq(saasStores.status, 'approved'))
        .orderBy(asc(saasStores.id))
        .all();

      // Contar APENAS recomendacoes de usuarios com email verificado
      const verifiedRecRows = db
        .select({
          storeId: storeRecommendations.storeId,
          total: sql<number>`count(*)`,
        })
        .from(storeRecommendations)
        .innerJoin(users, eq(storeRecommendations.userId, users.id))
        .where(sql`${users.emailVerifiedAt} IS NOT NULL`)
        .groupBy(storeRecommendations.storeId)
        .all();

      const verifiedMap = new Map<number, number>();
      for (const row of verifiedRecRows) {
        verifiedMap.set(row.storeId, Number(row.total));
      }

      return storeRows.map((row) => ({
        id: String(row.id),
        slug: row.slug,
        name: row.name,
        tagline: row.tagline,
        accentColor: row.accentColor,
        outdoorTagline: row.outdoorTagline,
        isNew: !row.isDemo && isStoreRecentlyApproved(row.approvedAt),
        verifiedRecommendations: verifiedMap.get(row.id) ?? 0,
      }));
    },

    async getTownState(runtime = {}): Promise<TownStateResponse> {
      const unlockedBlocks = readUnlockedBlocks();
      const unlockedKeys = new Set(unlockedBlocks.map((b) => `${b.streetId}:${b.blockIndex}`));

      const activeRows = db
        .select({
          ...PUBLIC_STORE_COLUMNS,
          status: saasStores.status,
        })
        .from(saasStores)
        .where(ne(saasStores.status, 'inactive'))
        .orderBy(asc(saasStores.streetId), asc(saasStores.lotIndex))
        .all();

      const recMap = getRecommendationsCountMap(db);
      const byStreetAndLot = new Map<string, (typeof activeRows)[number]>();
      for (const row of activeRows) {
        if (row.lotIndex !== null) {
          byStreetAndLot.set(`${row.streetId}:${row.lotIndex}`, row);
        }
      }

      const lots: TownLotState[] = ALL_LOTS.map((lotDef) => {
        const isUnlocked =
          lotDef.blockIndex === 0 || unlockedKeys.has(`${lotDef.streetId}:${lotDef.blockIndex}`);
        if (!isUnlocked) {
          return {
            streetId: lotDef.streetId,
            lotIndex: lotDef.lotIndex,
            blockIndex: lotDef.blockIndex,
            status: 'locked' as const,
            store: null,
          };
        }

        const row = byStreetAndLot.get(`${lotDef.streetId}:${lotDef.lotIndex}`);
        if (!row) {
          return {
            streetId: lotDef.streetId,
            lotIndex: lotDef.lotIndex,
            blockIndex: lotDef.blockIndex,
            status: 'free' as const,
            store: null,
          };
        }
        if (row.status === 'pending' || row.status === 'hidden') {
          return {
            streetId: lotDef.streetId,
            lotIndex: lotDef.lotIndex,
            blockIndex: lotDef.blockIndex,
            status: 'pending' as const,
            store: null,
          };
        }
        if (row.status === 'approved') {
          return {
            streetId: lotDef.streetId,
            lotIndex: lotDef.lotIndex,
            blockIndex: lotDef.blockIndex,
            status: row.isDemo ? ('demo' as const) : ('approved' as const),
            store: toPublicStoreDto(row, recMap.get(row.id) ?? 0),
          };
        }
        return {
          streetId: lotDef.streetId,
          lotIndex: lotDef.lotIndex,
          blockIndex: lotDef.blockIndex,
          status: 'free' as const,
          store: null,
        };
      });

      return {
        street: {
          id: STREET_1_ID,
          name: STREET_1_NAME,
          lotCount: STREET_1_LOT_COUNT,
        },
        streets: ALL_STREETS,
        lots,
        unlockedBlocks,
        billboards: runtime.billboards ?? [],
        districtOnlineCounts: runtime.districtOnlineCounts ?? { ...EMPTY_DISTRICT_COUNTS },
        ...(runtime.features ? { features: runtime.features } : {}),
      };
    },

    async findStoreByIdOrSlug(idOrSlug: string): Promise<FounderStoreRecord | null> {
      const numericId = parseNumericStoreId(idOrSlug);
      const row =
        numericId !== null
          ? db.select().from(saasStores).where(eq(saasStores.id, numericId)).get()
          : db
              .select()
              .from(saasStores)
              .where(eq(saasStores.slug, idOrSlug.trim().toLowerCase()))
              .get();

      return row ? toFounderStoreRecord(row) : null;
    },

    async listFounderStores(ownerId: string): Promise<FounderStoreRecord[]> {
      const rows = db
        .select()
        .from(saasStores)
        .where(eq(saasStores.ownerId, ownerId))
        .orderBy(asc(saasStores.createdAt))
        .all();

      return rows.map(toFounderStoreRecord);
    },

    async createFounderStore(ownerId, maxStoresLimit, input) {
      const streetName = resolveStreetName(input.streetId);
      if (!streetName) {
        throw new StoreConstraintError('Rua invalida.', 400);
      }

      if (input.lotIndex < 0 || input.lotIndex >= MAX_LOTS_PER_STREET) {
        throw new StoreConstraintError('Indice de lote invalido.', 400);
      }

      const blockIndex = input.lotIndex >= INITIAL_LOTS_PER_STREET ? 1 : 0;
      const slug = input.slug.trim().toLowerCase();
      const now = new Date().toISOString();

      let createdRow: typeof saasStores.$inferSelect | undefined;
      db.transaction((tx) => {
        if (blockIndex > 0) {
          const unlocked = tx
            .select({ id: townBlocks.id })
            .from(townBlocks)
            .where(
              and(eq(townBlocks.streetId, input.streetId), eq(townBlocks.blockIndex, blockIndex)),
            )
            .get();
          if (!unlocked) {
            throw new StoreConstraintError('Este bloco de expansao ainda esta bloqueado.', 409);
          }
        }

        const countRow = tx
          .select({ value: count() })
          .from(saasStores)
          .where(and(eq(saasStores.ownerId, ownerId), ne(saasStores.status, 'inactive')))
          .get();

        if ((countRow?.value ?? 0) >= maxStoresLimit) {
          throw new StoreConstraintError(
            `Limite de ${maxStoresLimit} lojas ativas por conta atingido.`,
            409,
          );
        }

        const existingSlug = tx
          .select({ id: saasStores.id })
          .from(saasStores)
          .where(eq(saasStores.slug, slug))
          .get();
        if (existingSlug) {
          throw new StoreConstraintError('Ja existe uma loja com este slug.', 409);
        }

        const occupiedLot = tx
          .select({ id: saasStores.id })
          .from(saasStores)
          .where(
            and(
              eq(saasStores.streetId, input.streetId),
              eq(saasStores.lotIndex, input.lotIndex),
              ne(saasStores.status, 'inactive'),
            ),
          )
          .get();
        if (occupiedLot) {
          throw new StoreConstraintError('Este lote ja esta ocupado ou reservado.', 409);
        }

        const result = tx
          .insert(saasStores)
          .values({
            ownerId,
            slug,
            name: input.name.trim(),
            tagline: input.tagline.trim(),
            description: input.description.trim(),
            highlightsJson: JSON.stringify(input.highlights ?? []),
            streetId: input.streetId,
            streetName,
            lotIndex: input.lotIndex,
            category: input.category.trim(),
            websiteUrl: input.websiteUrl.trim(),
            demoUrl: input.demoUrl?.trim() || null,
            accentColor: input.accentColor.trim(),
            logoUrl: null,
            outdoorTagline: input.outdoorTagline?.trim() || null,
            profileTagsJson: JSON.stringify(input.profileTags ?? []),
            couponCode: input.couponCode?.trim() || null,
            couponDescription: input.couponDescription?.trim() || null,
            isDemo: false,
            hasInterior: true,
            facadeStyle: normalizeFacadeStyle(input.facadeStyle),
            productStage: normalizeProductStage(input.productStage),
            whatILearned: normalizeOptionalText(input.whatILearned),
            whereImStuck: normalizeOptionalText(input.whereImStuck),
            partnershipOffer: normalizeOptionalText(input.partnershipOffer),
            partnershipSeek: normalizeOptionalText(input.partnershipSeek),
            pendingChangesJson: null,
            status: 'pending',
            approvedAt: null,
            createdAt: now,
            updatedAt: now,
          })
          .run();

        createdRow = tx
          .select()
          .from(saasStores)
          .where(eq(saasStores.id, Number(result.lastInsertRowid)))
          .get();
      });

      if (!createdRow) {
        throw new Error('Failed to create store');
      }
      return toFounderStoreRecord(createdRow);
    },

    async updateFounderStore(storeId, ownerId, patch) {
      const existing = db.select().from(saasStores).where(eq(saasStores.id, storeId)).get();
      if (!existing) {
        throw new StoreConstraintError('Loja nao encontrada.', 404);
      }
      if (existing.ownerId !== ownerId) {
        throw new StoreConstraintError('Voce nao tem permissao para editar esta loja.', 403);
      }
      if (existing.status === 'inactive') {
        throw new StoreConstraintError('Loja inativa nao pode ser editada.', 400);
      }

      const isApproved = existing.status === 'approved';
      const currentPending = parsePendingChanges(existing.pendingChangesJson) ?? {};
      const nextPending: StorePendingChanges = { ...currentPending };
      let pendingReview = false;
      let liveChanged = false;

      const setValues: Partial<typeof saasStores.$inferInsert> = {
        updatedAt: new Date().toISOString(),
      };

      if (patch.name !== undefined && patch.name.trim() !== existing.name) {
        if (isApproved) {
          nextPending.name = patch.name.trim();
          pendingReview = true;
        } else {
          setValues.name = patch.name.trim();
        }
      }
      if (patch.websiteUrl !== undefined && patch.websiteUrl.trim() !== existing.websiteUrl) {
        if (isApproved) {
          nextPending.websiteUrl = patch.websiteUrl.trim();
          pendingReview = true;
        } else {
          setValues.websiteUrl = patch.websiteUrl.trim();
        }
      }
      if (patch.demoUrl !== undefined) {
        const normalizedDemo = patch.demoUrl?.trim() || null;
        if (normalizedDemo !== existing.demoUrl) {
          if (isApproved) {
            nextPending.demoUrl = normalizedDemo;
            pendingReview = true;
          } else {
            setValues.demoUrl = normalizedDemo;
          }
        }
      }

      if (patch.tagline !== undefined) {
        setValues.tagline = patch.tagline.trim();
        liveChanged = true;
      }
      if (patch.description !== undefined) {
        setValues.description = patch.description.trim();
        liveChanged = true;
      }
      if (patch.highlights !== undefined) {
        setValues.highlightsJson = JSON.stringify(patch.highlights);
        liveChanged = true;
      }
      if (patch.category !== undefined) {
        setValues.category = patch.category.trim();
        liveChanged = true;
      }
      if (patch.accentColor !== undefined) {
        setValues.accentColor = patch.accentColor.trim();
        liveChanged = true;
      }
      if (patch.outdoorTagline !== undefined) {
        setValues.outdoorTagline = patch.outdoorTagline?.trim() || null;
        liveChanged = true;
      }
      if (patch.profileTags !== undefined) {
        setValues.profileTagsJson = JSON.stringify(patch.profileTags);
        liveChanged = true;
      }
      if (patch.couponCode !== undefined) {
        setValues.couponCode = patch.couponCode?.trim() || null;
      }
      if (patch.couponDescription !== undefined) {
        setValues.couponDescription = patch.couponDescription?.trim() || null;
        liveChanged = true;
      }
      if (patch.facadeStyle !== undefined) {
        setValues.facadeStyle = normalizeFacadeStyle(patch.facadeStyle);
        liveChanged = true;
      }

      if (patch.productStage !== undefined) {
        const nextStage = normalizeProductStage(patch.productStage);
        if (nextStage !== normalizeProductStage(existing.productStage)) {
          if (isApproved) {
            nextPending.productStage = nextStage;
            pendingReview = true;
          } else {
            setValues.productStage = nextStage;
          }
        }
      }
      if (patch.whatILearned !== undefined) {
        const nextVal = normalizeOptionalText(patch.whatILearned);
        if (nextVal !== existing.whatILearned) {
          if (isApproved) {
            nextPending.whatILearned = nextVal;
            pendingReview = true;
          } else {
            setValues.whatILearned = nextVal;
          }
        }
      }
      if (patch.whereImStuck !== undefined) {
        const nextVal = normalizeOptionalText(patch.whereImStuck);
        if (nextVal !== existing.whereImStuck) {
          if (isApproved) {
            nextPending.whereImStuck = nextVal;
            pendingReview = true;
          } else {
            setValues.whereImStuck = nextVal;
          }
        }
      }
      if (patch.partnershipOffer !== undefined) {
        const nextVal = normalizeOptionalText(patch.partnershipOffer);
        if (nextVal !== existing.partnershipOffer) {
          if (isApproved) {
            nextPending.partnershipOffer = nextVal;
            pendingReview = true;
          } else {
            setValues.partnershipOffer = nextVal;
          }
        }
      }
      if (patch.partnershipSeek !== undefined) {
        const nextVal = normalizeOptionalText(patch.partnershipSeek);
        if (nextVal !== existing.partnershipSeek) {
          if (isApproved) {
            nextPending.partnershipSeek = nextVal;
            pendingReview = true;
          } else {
            setValues.partnershipSeek = nextVal;
          }
        }
      }

      if (pendingReview) {
        setValues.pendingChangesJson = JSON.stringify(nextPending);
      }

      db.update(saasStores).set(setValues).where(eq(saasStores.id, storeId)).run();
      const updated = db.select().from(saasStores).where(eq(saasStores.id, storeId)).get();
      if (!updated) {
        throw new Error('Failed to reload updated store');
      }

      return {
        store: toFounderStoreRecord(updated),
        pendingReview,
        liveChanged: isApproved && liveChanged,
      };
    },

    async setStoreLogo(storeId, ownerId, logoUrl) {
      const existing = db.select().from(saasStores).where(eq(saasStores.id, storeId)).get();
      if (!existing) {
        throw new StoreConstraintError('Loja nao encontrada.', 404);
      }
      if (existing.ownerId !== ownerId) {
        throw new StoreConstraintError('Voce nao tem permissao para editar esta loja.', 403);
      }
      if (existing.status === 'inactive') {
        throw new StoreConstraintError('Loja inativa nao pode receber logo.', 400);
      }

      const now = new Date().toISOString();
      if (existing.status === 'approved') {
        const nextPending: StorePendingChanges = {
          ...(parsePendingChanges(existing.pendingChangesJson) ?? {}),
          logoUrl,
        };
        db.update(saasStores)
          .set({ pendingChangesJson: JSON.stringify(nextPending), updatedAt: now })
          .where(eq(saasStores.id, storeId))
          .run();

        const updated = db.select().from(saasStores).where(eq(saasStores.id, storeId)).get();
        if (!updated) throw new Error('Failed to reload store');
        return { store: toFounderStoreRecord(updated), pendingReview: true };
      }

      db.update(saasStores)
        .set({ logoUrl, updatedAt: now })
        .where(eq(saasStores.id, storeId))
        .run();

      const updated = db.select().from(saasStores).where(eq(saasStores.id, storeId)).get();
      if (!updated) throw new Error('Failed to reload store');
      return { store: toFounderStoreRecord(updated), pendingReview: false };
    },

    async deactivateStore(storeId, ownerId) {
      const existing = db.select().from(saasStores).where(eq(saasStores.id, storeId)).get();
      if (!existing) {
        return null;
      }
      if (existing.ownerId !== ownerId) {
        throw new StoreConstraintError('Voce nao tem permissao para desativar esta loja.', 403);
      }

      db.update(saasStores)
        .set({
          status: 'inactive',
          pendingChangesJson: null,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(saasStores.id, storeId))
        .run();

      return {
        slug: existing.slug,
        streetId: existing.streetId,
        lotIndex: existing.lotIndex,
      };
    },

    async listAdminStores() {
      const rows = db
        .select({
          store: saasStores,
          ownerEmail: users.email,
          ownerDisplayName: users.displayName,
        })
        .from(saasStores)
        .leftJoin(users, eq(saasStores.ownerId, users.id))
        .orderBy(asc(saasStores.id))
        .all();

      return rows.map(({ store, ownerEmail, ownerDisplayName }) => ({
        ...toFounderStoreRecord(store),
        ownerEmail: ownerEmail ?? (store.isDemo ? 'demo@saastown.local' : ''),
        ownerDisplayName: ownerDisplayName ?? (store.isDemo ? 'SaaS Town Demo' : 'Desconhecido'),
      }));
    },

    async applyAdminStoreAction(storeId, action) {
      const existing = db.select().from(saasStores).where(eq(saasStores.id, storeId)).get();
      if (!existing) {
        return null;
      }

      const now = new Date().toISOString();
      let event: 'created' | 'updated' | 'removed' | null = null;

      if (action === 'approve') {
        const wasFirstApproval = existing.status !== 'approved' && !existing.approvedAt;
        const pending = parsePendingChanges(existing.pendingChangesJson);
        const setValues: Partial<typeof saasStores.$inferInsert> = {
          status: 'approved',
          pendingChangesJson: null,
          updatedAt: now,
        };
        if (!existing.approvedAt && !existing.isDemo) {
          setValues.approvedAt = now;
        }
        if (pending?.name !== undefined) {
          setValues.name = pending.name;
        }
        if (pending?.logoUrl !== undefined) {
          setValues.logoUrl = pending.logoUrl;
        }
        if (pending?.websiteUrl !== undefined) {
          setValues.websiteUrl = pending.websiteUrl;
        }
        if (pending?.demoUrl !== undefined) {
          setValues.demoUrl = pending.demoUrl;
        }
        if (pending?.productStage !== undefined) {
          setValues.productStage = normalizeProductStage(pending.productStage);
        }
        if (pending?.whatILearned !== undefined) {
          setValues.whatILearned = normalizeOptionalText(pending.whatILearned);
        }
        if (pending?.whereImStuck !== undefined) {
          setValues.whereImStuck = normalizeOptionalText(pending.whereImStuck);
        }
        if (pending?.partnershipOffer !== undefined) {
          setValues.partnershipOffer = normalizeOptionalText(pending.partnershipOffer);
        }
        if (pending?.partnershipSeek !== undefined) {
          setValues.partnershipSeek = normalizeOptionalText(pending.partnershipSeek);
        }

        db.update(saasStores).set(setValues).where(eq(saasStores.id, storeId)).run();
        event = wasFirstApproval ? 'created' : 'updated';
      } else if (action === 'reject') {
        db.update(saasStores)
          .set({
            status: 'inactive',
            lotIndex: null,
            pendingChangesJson: null,
            updatedAt: now,
          })
          .where(eq(saasStores.id, storeId))
          .run();
        event = 'removed';
      } else if (action === 'reject_pending_changes') {
        db.update(saasStores)
          .set({ pendingChangesJson: null, updatedAt: now })
          .where(eq(saasStores.id, storeId))
          .run();
        event = null;
      } else if (action === 'hide') {
        db.update(saasStores)
          .set({ status: 'hidden', updatedAt: now })
          .where(eq(saasStores.id, storeId))
          .run();
        event = 'removed';
      } else if (action === 'deactivate') {
        db.update(saasStores)
          .set({ status: 'inactive', pendingChangesJson: null, updatedAt: now })
          .where(eq(saasStores.id, storeId))
          .run();
        event = 'removed';
      }

      const updated = db.select().from(saasStores).where(eq(saasStores.id, storeId)).get();
      if (!updated) {
        return null;
      }

      const publicStore =
        updated.status === 'approved' ? await this.getPublicStoreById(updated.id) : null;

      return {
        store: toFounderStoreRecord(updated),
        publicStore,
        event,
      };
    },

    async countStores(): Promise<StoreCounts> {
      const totalRow = db.select({ value: count() }).from(saasStores).get();
      const demoRow = db
        .select({ value: count() })
        .from(saasStores)
        .where(eq(saasStores.isDemo, true))
        .get();

      return {
        total: totalRow?.value ?? 0,
        demo: demoRow?.value ?? 0,
      };
    },

    async upsertDemoSeeds(seeds: readonly DemoStoreSeed[]): Promise<number> {
      const now = new Date().toISOString();
      db.transaction((tx) => {
        for (const seed of seeds) {
          const highlightsJson = JSON.stringify(seed.highlights);
          const facadeStyle = normalizeFacadeStyle(seed.facadeStyle);
          tx.insert(saasStores)
            .values({
              slug: seed.slug,
              name: seed.name,
              tagline: seed.tagline,
              description: seed.description,
              highlightsJson,
              streetId: seed.streetId,
              streetName: seed.streetName,
              lotIndex: seed.lotIndex,
              category: seed.category,
              websiteUrl: seed.websiteUrl,
              demoUrl: seed.demoUrl,
              accentColor: seed.accentColor,
              couponCode: null,
              couponDescription: seed.couponDescription,
              isDemo: true,
              hasInterior: seed.hasInterior,
              facadeStyle,
              status: 'approved',
              approvedAt: null,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: saasStores.slug,
              set: {
                name: seed.name,
                tagline: seed.tagline,
                description: seed.description,
                highlightsJson,
                streetId: seed.streetId,
                streetName: seed.streetName,
                lotIndex: seed.lotIndex,
                category: seed.category,
                websiteUrl: seed.websiteUrl,
                demoUrl: seed.demoUrl,
                accentColor: seed.accentColor,
                couponCode: null,
                couponDescription: seed.couponDescription,
                isDemo: true,
                hasInterior: seed.hasInterior,
                facadeStyle,
                status: 'approved',
                updatedAt: now,
              },
            })
            .run();
        }
      });

      return seeds.length;
    },
  };
}
