import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PublicStoreDetail, PublicStoreSummary } from '@saas-town/shared';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { createDatabase } from '../db/client.js';
import { saasStores } from '../db/schema.js';
import { runSeed } from '../db/seed.js';
import { createSqliteStoreRepository } from '../db/storeRepository.js';

describe('stores REST API, Open Graph, and Phase 0->1 migration', () => {
  it('GET /api/stores supports search (?q=) and street filter (?streetId=) without private fields', async () => {
    const app = await buildApp({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
    });

    try {
      const allRes = await app.inject({ method: 'GET', url: '/api/stores' });
      expect(allRes.statusCode).toBe(200);
      const allBody = allRes.json<{ stores: PublicStoreSummary[] }>();
      const rawAll = JSON.stringify(allBody);

      expect(rawAll).not.toContain('coupon_code');
      expect(rawAll).not.toContain('couponCode');
      expect(rawAll).not.toContain('"email"');
      expect(rawAll).not.toContain('"leads"');

      expect(allBody.stores).toHaveLength(4);
      const flowcrm = allBody.stores.find((s) => s.slug === 'flowcrm');
      expect(flowcrm?.hasInterior).toBe(true);
      expect(flowcrm?.highlights).toHaveLength(3);
      expect(allBody.stores.filter((s) => s.hasInterior)).toHaveLength(4);

      const searchRes = await app.inject({ method: 'GET', url: '/api/stores?q=kanban' });
      expect(searchRes.statusCode).toBe(200);
      const searchBody = searchRes.json<{ stores: PublicStoreSummary[] }>();
      expect(searchBody.stores.map((s) => s.slug)).toEqual(['flowcrm']);

      const streetRes = await app.inject({
        method: 'GET',
        url: '/api/stores?streetId=ia-dados',
      });
      expect(streetRes.statusCode).toBe(200);
      const streetBody = streetRes.json<{ stores: PublicStoreSummary[] }>();
      expect(streetBody.stores.map((s) => s.slug).sort()).toEqual(['metricpulse', 'syncai']);
    } finally {
      await app.close();
    }
  });

  it('GET /api/stores/:slug returns public detail or 404 when missing', async () => {
    const app = await buildApp({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
    });

    try {
      const okRes = await app.inject({ method: 'GET', url: '/api/stores/flowcrm' });
      expect(okRes.statusCode).toBe(200);
      const store = okRes.json<PublicStoreDetail>();
      expect(store.slug).toBe('flowcrm');
      expect(store.hasInterior).toBe(true);
      expect(store.isDemo).toBe(true);
      expect(JSON.stringify(store)).not.toContain('coupon_code');
      expect(JSON.stringify(store)).not.toContain('couponCode');

      const missingRes = await app.inject({ method: 'GET', url: '/api/stores/nao-existe' });
      expect(missingRes.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('GET /loja/:slug returns OG meta tags, escapes HTML against XSS, and returns 404 for unknown slug', async () => {
    const client = createDatabase(':memory:');
    const storeRepo = createSqliteStoreRepository(client.db);

    const app = await buildApp({
      databasePath: ':memory:',
      storeRepo,
      safetyRepo: {
        createBlock: async () => {},
        deleteBlock: async () => false,
        listBlockedKeys: async () => [],
        listBlockedRelatedKeys: async () => [],
        isBlockedBetween: async () => false,
        createReport: async () => ({ id: 'r1', createdAt: new Date().toISOString() }),
        getReportById: async () => null,
        listReports: async () => [],
        updateReportStatus: async () => null,
        updateReportResolution: async () => null,
        createSanction: async () => {
          throw new Error('Not implemented in stub');
        },
        findActiveSanction: async () => null,
        listSanctions: async () => [],
        purgeExpiredIpHashes: async () => 0,
      },
      logger: false,
      enableRealtime: false,
      spaIndexHtmlPath: null,
    });

    try {
      const okRes = await app.inject({ method: 'GET', url: '/loja/flowcrm' });
      expect(okRes.statusCode).toBe(200);
      expect(okRes.headers['content-type']).toContain('text/html');
      expect(okRes.body).toContain('property="og:title"');
      expect(okRes.body).toContain('FlowCRM');
      expect(okRes.body).toContain('property="og:description"');
      expect(okRes.body).toContain('property="og:image"');
      expect(okRes.body).not.toContain('coupon_code');

      client.db
        .insert(saasStores)
        .values({
          slug: 'xss-test',
          name: '<script>alert("xss")</script>',
          tagline: 'Tagline "perigosa" & <b>bold</b>',
          description: 'Descricao segura',
          highlightsJson: '[]',
          streetId: 'vendas-marketing',
          streetName: 'Vendas & Marketing',
          lotIndex: null,
          category: 'Teste',
          websiteUrl: 'https://example.com/xss',
          demoUrl: null,
          accentColor: '#3b82f6',
          isDemo: true,
          couponDescription: null,
          hasInterior: false,
          status: 'approved',
        })
        .run();

      const xssRes = await app.inject({ method: 'GET', url: '/loja/xss-test' });
      expect(xssRes.statusCode).toBe(200);
      expect(xssRes.body).not.toContain('<script>alert("xss")</script>');
      expect(xssRes.body).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
      expect(xssRes.body).toContain('Tagline &quot;perigosa&quot; &amp; &lt;b&gt;bold&lt;/b&gt;');

      const missingRes = await app.inject({ method: 'GET', url: '/loja/nao-existe' });
      expect(missingRes.statusCode).toBe(404);
    } finally {
      await app.close();
      client.close();
    }
  });

  it('safely migrates a Phase 0 saas_stores SQLite file to Phase 1 schema', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'saas-town-migrate-'));
    const dbFile = join(dir, 'phase0.sqlite');

    try {
      const legacy = new Database(dbFile);
      legacy.exec(`
        CREATE TABLE saas_stores (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          tagline TEXT NOT NULL,
          description TEXT NOT NULL,
          street_id TEXT NOT NULL,
          street_name TEXT NOT NULL,
          lot_index INTEGER,
          category TEXT NOT NULL,
          website_url TEXT NOT NULL,
          accent_color TEXT NOT NULL,
          is_demo INTEGER NOT NULL DEFAULT 0,
          coupon_description TEXT,
          status TEXT NOT NULL DEFAULT 'approved',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      legacy.close();

      const upgraded = createDatabase(dbFile);
      try {
        const repo = createSqliteStoreRepository(upgraded.db);
        await runSeed(repo);
        const flowcrm = await repo.getPublicStoreBySlug('flowcrm');
        expect(flowcrm).not.toBeNull();
        expect(flowcrm?.hasInterior).toBe(true);
        expect(flowcrm?.highlights).toHaveLength(3);
      } finally {
        upgraded.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
