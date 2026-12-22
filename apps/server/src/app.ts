import { randomBytes } from 'node:crypto';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import {
  type HealthResponse,
  LOGO_MAX_BYTES,
  STREET_1_ID,
  STREET_1_LOT_COUNT,
  STREET_1_NAME,
} from '@saas-town/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { type AuthRepository, createSqliteAuthRepository } from './db/authRepository.js';
import { createDatabase } from './db/client.js';
import {
  createSqliteInteractionRepository,
  type InteractionRepository,
} from './db/interactionRepository.js';
import { createSqlitePlazaRepository, type PlazaRepository } from './db/plazaRepository.js';
import { createSqliteSafetyRepository, type SafetyRepository } from './db/safetyRepository.js';
import { runSeed } from './db/seed.js';
import { createSqliteStoreRepository, type StoreRepository } from './db/storeRepository.js';
import { attachSocketServer, type RealtimeController } from './realtime/socketServer.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerFounderRoutes } from './routes/founder.js';
import { registerInteractionsRoutes } from './routes/interactions.js';
import { registerOpenGraphRoutes } from './routes/openGraph.js';
import { registerPlazaRoutes } from './routes/plaza.js';
import { registerSafetyRoutes } from './routes/safety.js';
import { registerStoresRoutes } from './routes/stores.js';
import { registerVoiceRoutes } from './routes/voice.js';
import { bootstrapAdminFromEnv } from './services/authService.js';
import { createEmailService, type EmailService } from './services/emailService.js';
import { DEFAULT_UPLOADS_DIR } from './services/logoService.js';

const DEFAULT_WEB_URL = 'http://localhost:5173';
const DEFAULT_LOOPBACK_WEB_URL = 'http://127.0.0.1:5173';

export interface BuildAppOptions {
  storeRepo?: StoreRepository;
  safetyRepo?: SafetyRepository;
  authRepo?: AuthRepository;
  interactionRepo?: InteractionRepository;
  plazaRepo?: PlazaRepository;
  emailService?: EmailService;
  databasePath?: string;
  uploadsDir?: string;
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
  authRepo: AuthRepository;
  interactionRepo: InteractionRepository;
  plazaRepo: PlazaRepository;
  emailService: EmailService;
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
  const uploadsDir = options.uploadsDir ?? process.env.UPLOADS_DIR ?? DEFAULT_UPLOADS_DIR;
  const allowedOrigins = buildAllowedOrigins(webUrl);

  await app.register(cors, {
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(normalizeOrigin(origin))) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin not allowed by CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await app.register(cookie, {
    secret: process.env.COOKIE_SECRET?.trim() || randomBytes(32).toString('hex'),
  });

  await app.register(multipart, {
    limits: {
      files: 1,
      fileSize: LOGO_MAX_BYTES * 4,
    },
  });

  let storeRepo: StoreRepository;
  let safetyRepo: SafetyRepository;
  let authRepo: AuthRepository;
  let interactionRepo: InteractionRepository;
  let plazaRepo: PlazaRepository;
  let closeDb: (() => void) | null = null;

  if (
    options.storeRepo &&
    options.safetyRepo &&
    options.authRepo &&
    options.interactionRepo &&
    options.plazaRepo
  ) {
    storeRepo = options.storeRepo;
    safetyRepo = options.safetyRepo;
    authRepo = options.authRepo;
    interactionRepo = options.interactionRepo;
    plazaRepo = options.plazaRepo;
  } else {
    const dbClient = createDatabase(options.databasePath);
    storeRepo = options.storeRepo ?? createSqliteStoreRepository(dbClient.db);
    safetyRepo = options.safetyRepo ?? createSqliteSafetyRepository(dbClient.db);
    authRepo = options.authRepo ?? createSqliteAuthRepository(dbClient.db);
    interactionRepo = options.interactionRepo ?? createSqliteInteractionRepository(dbClient.db);
    plazaRepo = options.plazaRepo ?? createSqlitePlazaRepository(dbClient.db);
    closeDb = dbClient.close;
  }

  const emailService = options.emailService ?? createEmailService();

  if (options.seedOnStart !== false) {
    await runSeed(storeRepo, plazaRepo);
    await bootstrapAdminFromEnv(authRepo);
  }

  const realtime =
    options.enableRealtime === false
      ? null
      : attachSocketServer(app, {
          allowedOrigins,
          storeRepo,
          safetyRepo,
          authRepo,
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

  registerAuthRoutes(app, {
    authRepo,
    storeRepo,
    emailService,
    webUrl,
    onStoreRemoved: realtime ? (payload) => realtime.emitStoreRemoved(payload) : undefined,
  });
  registerStoresRoutes(app, storeRepo);
  registerFounderRoutes(app, {
    authRepo,
    storeRepo,
    uploadsDir,
    onStoreUpdated: realtime ? (store) => realtime.emitStoreUpdated(store) : undefined,
    onStoreRemoved: realtime ? (payload) => realtime.emitStoreRemoved(payload) : undefined,
  });
  registerInteractionsRoutes(app, {
    authRepo,
    storeRepo,
    interactionRepo,
    emailService,
  });
  registerAdminRoutes(app, {
    authRepo,
    storeRepo,
    safetyRepo,
    interactionRepo,
    plazaRepo,
    onStoreCreated: realtime ? (store) => realtime.emitStoreCreated(store) : undefined,
    onStoreUpdated: realtime ? (store) => realtime.emitStoreUpdated(store) : undefined,
    onStoreRemoved: realtime ? (payload) => realtime.emitStoreRemoved(payload) : undefined,
  });
  registerPlazaRoutes(app, {
    authRepo,
    plazaRepo,
  });
  registerVoiceRoutes(app);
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
    authRepo,
    interactionRepo,
    plazaRepo,
    emailService,
    realtime,
  };
}
