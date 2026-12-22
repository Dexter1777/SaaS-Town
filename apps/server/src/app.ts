import cors from '@fastify/cors';
import {
  type HealthResponse,
  STREET_1_ID,
  STREET_1_LOT_COUNT,
  STREET_1_NAME,
} from '@saas-town/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { createDatabase } from './db/client.js';
import { runSeed } from './db/seed.js';
import { createSqliteStoreRepository, type StoreRepository } from './db/storeRepository.js';

const DEFAULT_WEB_URL = 'http://localhost:5173';
const DEFAULT_LOOPBACK_WEB_URL = 'http://127.0.0.1:5173';

export interface BuildAppOptions {
  storeRepo?: StoreRepository;
  databasePath?: string;
  webUrl?: string;
  logger?: boolean;
  seedOnStart?: boolean;
}

function normalizeOrigin(origin: string): string {
  return origin.replace(/\/+$/, '');
}

function buildAllowedOrigins(webUrl: string): Set<string> {
  const origins = new Set<string>([
    normalizeOrigin(webUrl),
    normalizeOrigin(DEFAULT_WEB_URL),
    normalizeOrigin(DEFAULT_LOOPBACK_WEB_URL),
  ]);
  return origins;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false,
  });

  const allowedOrigins = buildAllowedOrigins(
    options.webUrl ?? process.env.WEB_URL ?? DEFAULT_WEB_URL,
  );

  await app.register(cors, {
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(normalizeOrigin(origin))) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin not allowed by CORS'), false);
    },
    methods: ['GET', 'OPTIONS'],
  });

  let storeRepo: StoreRepository;
  if (options.storeRepo) {
    storeRepo = options.storeRepo;
  } else {
    const dbClient = createDatabase(options.databasePath);
    storeRepo = createSqliteStoreRepository(dbClient.db);
    app.addHook('onClose', async () => {
      dbClient.close();
    });
  }

  if (options.seedOnStart !== false) {
    await runSeed(storeRepo);
  }

  app.get('/api/health', async (): Promise<HealthResponse> => {
    const [stores, demoStores] = await Promise.all([
      storeRepo.countStores(),
      storeRepo.listDemoStores(),
    ]);

    return {
      status: 'ok',
      phase: 0,
      street: {
        id: STREET_1_ID,
        name: STREET_1_NAME,
        lotCount: STREET_1_LOT_COUNT,
      },
      stores,
      demoStores,
      timestamp: new Date().toISOString(),
    };
  });

  return app;
}
