import type {
  DemoStoreSeed,
  HealthResponse,
  PublicStoreDetail,
  PublicStoreSummary,
} from '@saas-town/shared';
import { and, asc, count, eq, type SQL } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { saasStores } from './schema.js';

export type PublicDemoStoreSummary = HealthResponse['demoStores'][number];

export interface StoreCounts {
  total: number;
  demo: number;
}

export interface ListPublicStoresFilters {
  q?: string;
  streetId?: string;
}

export interface StoreRepository {
  listDemoStores(): Promise<PublicDemoStoreSummary[]>;
  listPublicStores(filters?: ListPublicStoresFilters): Promise<PublicStoreSummary[]>;
  getPublicStoreBySlug(slug: string): Promise<PublicStoreDetail | null>;
  countStores(): Promise<StoreCounts>;
  upsertDemoSeeds(seeds: readonly DemoStoreSeed[]): Promise<number>;
}

const PUBLIC_STORE_COLUMNS = {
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
  isDemo: saasStores.isDemo,
  couponDescription: saasStores.couponDescription,
  hasInterior: saasStores.hasInterior,
};

function parseHighlights(raw: string): string[] {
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

function toPublicStoreDto(row: {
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
  isDemo: boolean;
  couponDescription: string | null;
  hasInterior: boolean;
}): PublicStoreSummary {
  return {
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    highlights: parseHighlights(row.highlightsJson),
    streetId: row.streetId,
    streetName: row.streetName,
    lotIndex: row.lotIndex,
    category: row.category,
    websiteUrl: row.websiteUrl,
    demoUrl: row.demoUrl,
    accentColor: row.accentColor,
    isDemo: row.isDemo,
    couponDescription: row.couponDescription,
    hasInterior: row.hasInterior,
  };
}

export function createSqliteStoreRepository(db: AppDatabase): StoreRepository {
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

      const dtos = rows.map(toPublicStoreDto);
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
        return store.highlights.some((item) => item.toLowerCase().includes(query));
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

      return row ? toPublicStoreDto(row) : null;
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
      db.transaction((tx) => {
        for (const seed of seeds) {
          const highlightsJson = JSON.stringify(seed.highlights);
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
              isDemo: true,
              couponDescription: seed.couponDescription,
              hasInterior: seed.hasInterior,
              status: 'approved',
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
                isDemo: true,
                couponDescription: seed.couponDescription,
                hasInterior: seed.hasInterior,
                status: 'approved',
              },
            })
            .run();
        }
      });

      return seeds.length;
    },
  };
}
