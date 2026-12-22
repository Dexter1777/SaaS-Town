import type { DemoStoreSeed, HealthResponse } from '@saas-town/shared';
import { asc, count, eq } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { saasStores } from './schema.js';

export type PublicDemoStoreSummary = HealthResponse['demoStores'][number];

export interface StoreCounts {
  total: number;
  demo: number;
}

export interface StoreRepository {
  listDemoStores(): Promise<PublicDemoStoreSummary[]>;
  countStores(): Promise<StoreCounts>;
  upsertDemoSeeds(seeds: readonly DemoStoreSeed[]): Promise<number>;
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
          tx.insert(saasStores)
            .values({
              slug: seed.slug,
              name: seed.name,
              tagline: seed.tagline,
              description: seed.description,
              streetId: seed.streetId,
              streetName: seed.streetName,
              lotIndex: seed.lotIndex,
              category: seed.category,
              websiteUrl: seed.websiteUrl,
              accentColor: seed.accentColor,
              isDemo: true,
              couponDescription: seed.couponDescription,
              status: 'approved',
            })
            .onConflictDoUpdate({
              target: saasStores.slug,
              set: {
                name: seed.name,
                tagline: seed.tagline,
                description: seed.description,
                streetId: seed.streetId,
                streetName: seed.streetName,
                lotIndex: seed.lotIndex,
                category: seed.category,
                websiteUrl: seed.websiteUrl,
                accentColor: seed.accentColor,
                isDemo: true,
                couponDescription: seed.couponDescription,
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
