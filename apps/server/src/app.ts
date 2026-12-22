import cors from '@fastify/cors';
import {
  type HealthResponse,
  STREET_1_ID,
  STREET_1_LOT_COUNT,
  STREET_1_NAME,
} from '@saas-town/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { createDatabase } from './db/client.js';
import { createSqliteSafetyRepository, type SafetyRepository } from './db/safetyRepository.js';
import { runSeed } from './db/seed.js';
import { createSqliteStoreRepository, type StoreRepository } from './db/storeRepository.js';
import { attachSocketServer, type RealtimeController } from './realtime/socketServer.js';
import { registerOpenGraphRoutes } from './routes/openGraph.js';
import { registerSafetyRoutes } from './routes/safety.js';
import { registerStoresRoutes } from './routes/stores.js';

const DEFAULT_WEB_URL = 'http://localhost:5173';
const DEFAULT_LOOPBACK_WEB_URL = 'http://127.0.0.1:5173';

export interface BuildAppOptions {
  storeRepo?: StoreRepository;
  safetyRepo?: SafetyRepository;
  databasePath?: string;
  webUrl?: string;
  logger?: boolean;
  seedOnStart?: boolean;
  enableRealtime?: boolean;
  spaIndexHtmlPath?: string | null;
}

export interface BuiltAppContext {
  app: FastifyInstance;
  storeRepo: StoreRepository;
  safetyRepo: SafetyRepository;
  realtime: RealtimeController | null;
}

function normalizeOrigin(origin: string): string {
  return origin.replace(/\/+$/, '');
}

function buildAllowedOrigins(webUrl: string): Set<string> {
  return new Set<string>([
    normalizeOrigin(webUrl),
    normalizeOrigin(DEFAULT_WEB_URL),
    normalizeOrigin(DEFAULT_LOOPBACK_WEB_URL),
  ]);
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const ctx = await buildAppWithContext(options);
  return ctx.app;
}

export async function buildAppWithContext(options: BuildAppOptions = {}): Promise<BuiltAppContext> {
  const app = Fastify({
    logger: options.logger ?? false,
  });

  const webUrl = options.webUrl ?? process.env.WEB_URL ?? DEFAULT_WEB_URL;
  const allowedOrigins = buildAllowedOrigins(webUrl);

  await app.register(cors, {
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(normalizeOrigin(origin))) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin not allowed by CORS'), false);
    },
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  });

  let storeRepo: StoreRepository;
  let safetyRepo: SafetyRepository;
  let closeDb: (() => void) | null = null;

  if (options.storeRepo && options.safetyRepo) {
    storeRepo = options.storeRepo;
    safetyRepo = options.safetyRepo;
  } else {
    const dbClient = createDatabase(options.databasePath);
    storeRepo = options.storeRepo ?? createSqliteStoreRepository(dbClient.db);
    safetyRepo = options.safetyRepo ?? createSqliteSafetyRepository(dbClient.db);
    closeDb = dbClient.close;
  }

  if (options.seedOnStart !== false) {
    await runSeed(storeRepo);
  }

  const realtime =
    options.enableRealtime === false
      ? null
      : attachSocketServer(app, {
          allowedOrigins,
          storeRepo,
          safetyRepo,
        });

  app.addHook('onClose', async () => {
    if (realtime) {
      await realtime.close();
    }
    if (closeDb) {
      closeDb();
    }
  });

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

  registerStoresRoutes(app, storeRepo);
  registerSafetyRoutes(app, {
    safetyRepo,
    onBlockUpdated: realtime
      ? (actorA, actorB) => realtime.notifyBlockUpdated(actorA, actorB)
      : undefined,
  });
  registerOpenGraphRoutes(app, {
    storeRepo,
    webUrl,
    spaIndexHtmlPath: options.spaIndexHtmlPath,
  });

  return {
    app,
    storeRepo,
    safetyRepo,
    realtime,
  };
}
