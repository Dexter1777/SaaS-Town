import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { HealthResponse } from '@saas-town/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { createDatabase, type DatabaseClient } from '../db/client.js';
import { runSeed } from '../db/seed.js';
import { createSqliteStoreRepository } from '../db/storeRepository.js';

const EXPECTED_PUBLIC_STORE_KEYS = [
  'accentColor',
  'isDemo',
  'lotIndex',
  'name',
  'slug',
  'streetId',
  'tagline',
].sort();

describe('server seed and health endpoint', () => {
  const openClients: DatabaseClient[] = [];

  afterEach(() => {
    while (openClients.length > 0) {
      openClients.pop()?.close();
    }
  });

  it('runSeed is idempotent and yields exactly 4 demo stores', async () => {
    const client = createDatabase(':memory:');
    openClients.push(client);
    const repo = createSqliteStoreRepository(client.db);

    await runSeed(repo);
    await runSeed(repo);

    const counts = await repo.countStores();
    const demoStores = await repo.listDemoStores();

    expect(counts).toEqual({ total: 4, demo: 4 });
    expect(demoStores).toHaveLength(4);
    expect(demoStores.every((store) => store.isDemo === true)).toBe(true);
  });

  it('GET /api/health returns exact HealthResponse without private coupon fields', async () => {
    const app = await buildApp({
      databasePath: ':memory:',
      logger: false,
    });

    try {
      const response = await app.inject({
        method: 'GET',
        url: '/api/health',
      });

      expect(response.statusCode).toBe(200);

      const body = response.json<HealthResponse>();
      const rawBody = JSON.stringify(body);

      expect(rawBody).not.toContain('coupon_code');
      expect(rawBody).not.toContain('couponCode');

      expect(Object.keys(body).sort()).toEqual(
        ['demoStores', 'phase', 'status', 'stores', 'street', 'timestamp'].sort(),
      );
      expect(body.status).toBe('ok');
      expect(body.phase).toBe(0);
      expect(body.street).toEqual({
        id: 'vendas-marketing',
        name: 'Vendas & Marketing',
        lotCount: 6,
      });
      expect(body.stores).toEqual({
        total: 4,
        demo: 4,
      });
      expect(body.demoStores).toHaveLength(4);
      expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);

      for (const store of body.demoStores) {
        expect(store.isDemo).toBe(true);
        expect(Object.keys(store).sort()).toEqual(EXPECTED_PUBLIC_STORE_KEYS);
      }
    } finally {
      await app.close();
    }
  });

  it('serves SPA index.html and static JS assets with HTTP 200 in production mode', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const webAssetsDir = resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../web/dist/assets',
    );
    const jsAsset = readdirSync(webAssetsDir).find((name) => name.endsWith('.js'));
    expect(jsAsset).toBeTruthy();

    const app = await buildApp({
      databasePath: ':memory:',
      logger: false,
      enforceProductionEnv: false,
      enableRealtime: false,
      enableBillboardTimer: false,
      enableNotificationScheduler: false,
    });

    try {
      const rootRes = await app.inject({ method: 'GET', url: '/' });
      expect(rootRes.statusCode).toBe(200);
      expect(rootRes.headers['content-type']).toContain('text/html');
      expect(rootRes.body).toContain('<div id="root"></div>');

      const assetRes = await app.inject({
        method: 'GET',
        url: `/assets/${jsAsset}`,
        headers: {
          host: 'saas-town.onrender.com',
          origin: 'https://saas-town.onrender.com',
        },
      });
      expect(assetRes.statusCode).toBe(200);
      expect(assetRes.headers['content-type']).toContain('application/javascript');
      expect(assetRes.headers['access-control-allow-origin']).toBe(
        'https://saas-town.onrender.com',
      );

      const missingApiRes = await app.inject({ method: 'GET', url: '/api/does-not-exist' });
      expect(missingApiRes.statusCode).toBe(404);
    } finally {
      await app.close();
      if (prevNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prevNodeEnv;
      }
    }
  });
});
