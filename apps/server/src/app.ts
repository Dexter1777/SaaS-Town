import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import {
  type FeatureFlags,
  type HealthResponse,
  LOGO_MAX_BYTES,
  STREET_1_ID,
  STREET_1_LOT_COUNT,
  STREET_1_NAME,
} from '@saas-town/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  assertProductionEnv,
  parseTrustProxy,
  readIpHashRetentionHours,
  resolveFeatureFlags,
} from './config/features.js';
import { type AuthRepository, createSqliteAuthRepository } from './db/authRepository.js';
import { createDatabase } from './db/client.js';
import {
  type CommunityRepository,
  createSqliteCommunityRepository,
} from './db/communityRepository.js';
import {
  createSqliteGuestbookRepository,
  type GuestbookRepository,
} from './db/guestbookRepository.js';
import {
  createSqliteInteractionRepository,
  type InteractionRepository,
} from './db/interactionRepository.js';
import {
  createSqliteNotificationRepository,
  type NotificationRepository,
} from './db/notificationRepository.js';
import { createSqlitePlazaRepository, type PlazaRepository } from './db/plazaRepository.js';
import { createSqliteSafetyRepository, type SafetyRepository } from './db/safetyRepository.js';
import { runSeed } from './db/seed.js';
import { createSqliteStoreRepository, type StoreRepository } from './db/storeRepository.js';
import { type BillboardService, createBillboardService } from './realtime/billboardService.js';
import { attachSocketServer, type RealtimeController } from './realtime/socketServer.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerBadgeRoutes } from './routes/badge.js';
import { registerCommunityRoutes } from './routes/community.js';
import { registerFounderRoutes } from './routes/founder.js';
import { registerGuestbookRoutes } from './routes/guestbook.js';
import { registerInteractionsRoutes } from './routes/interactions.js';
import { registerNotificationRoutes } from './routes/notifications.js';
import { registerOpenGraphRoutes } from './routes/openGraph.js';
import { registerPlazaRoutes } from './routes/plaza.js';
import { registerSafetyRoutes } from './routes/safety.js';
import { registerStoresRoutes } from './routes/stores.js';
import { registerVoiceRoutes } from './routes/voice.js';
import { bootstrapAdminFromEnv } from './services/authService.js';
import { createEmailService, type EmailService } from './services/emailService.js';
import { DEFAULT_UPLOADS_DIR } from './services/logoService.js';
import {
  createNotificationScheduler,
  type NotificationScheduler,
} from './services/notificationScheduler.js';
import {
  createNotificationService,
  type NotificationService,
} from './services/notificationService.js';

const DEFAULT_WEB_URL = 'http://localhost:5173';
const DEFAULT_LOOPBACK_WEB_URL = 'http://127.0.0.1:5173';

const STATIC_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

export interface BuildAppOptions {
  storeRepo?: StoreRepository;
  safetyRepo?: SafetyRepository;
  authRepo?: AuthRepository;
  interactionRepo?: InteractionRepository;
  plazaRepo?: PlazaRepository;
  communityRepo?: CommunityRepository;
  notificationRepo?: NotificationRepository;
  guestbookRepo?: GuestbookRepository;
  emailService?: EmailService;
  databasePath?: string;
  uploadsDir?: string;
  webUrl?: string;
  logger?: boolean;
  seedOnStart?: boolean;
  enableRealtime?: boolean;
  enableBillboardTimer?: boolean;
  enableNotificationScheduler?: boolean;
  spaIndexHtmlPath?: string | null;
  cookieSecret?: string;
  features?: Partial<FeatureFlags>;
  enforceProductionEnv?: boolean;
  ipHashRetentionHours?: number;
}

export interface BuiltAppContext {
  app: FastifyInstance;
  storeRepo: StoreRepository;
  safetyRepo: SafetyRepository;
  authRepo: AuthRepository;
  interactionRepo: InteractionRepository;
  plazaRepo: PlazaRepository;
  communityRepo: CommunityRepository;
  notificationRepo: NotificationRepository;
  guestbookRepo: GuestbookRepository;
  notificationService: NotificationService;
  notificationScheduler: NotificationScheduler;
  emailService: EmailService;
  billboardService: BillboardService;
  realtime: RealtimeController | null;
  features: FeatureFlags;
  cookieSecret: string;
}

function normalizeOrigin(origin: string): string {
  return origin.trim().toLowerCase().replace(/\/+$/, '');
}

function extractRequestHost(headers: Record<string, unknown>): string | null {
  const raw = headers['x-forwarded-host'] ?? headers.host;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') {
    return null;
  }
  const first = value.split(',')[0]?.trim().toLowerCase();
  return first || null;
}

function buildAllowedOrigins(webUrl: string, env: NodeJS.ProcessEnv = process.env): Set<string> {
  const origins = new Set<string>([
    normalizeOrigin(webUrl),
    normalizeOrigin(DEFAULT_WEB_URL),
    normalizeOrigin(DEFAULT_LOOPBACK_WEB_URL),
  ]);
  const renderExternalUrl = env.RENDER_EXTERNAL_URL?.trim();
  if (renderExternalUrl) {
    origins.add(normalizeOrigin(renderExternalUrl));
  }
  return origins;
}

function resolveDefaultWebDistDir(): string | null {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const candidate = resolve(currentDir, '../../web/dist');
  return existsSync(resolve(candidate, 'index.html')) ? candidate : null;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const ctx = await buildAppWithContext(options);
  return ctx.app;
}

export async function buildAppWithContext(options: BuildAppOptions = {}): Promise<BuiltAppContext> {
  if (options.enforceProductionEnv !== false) {
    assertProductionEnv(process.env);
  }

  const cookieSecret =
    options.cookieSecret?.trim() ||
    process.env.COOKIE_SECRET?.trim() ||
    randomBytes(32).toString('hex');
  const features = resolveFeatureFlags(options.features, process.env);
  const ipHashRetentionHours =
    options.ipHashRetentionHours ?? readIpHashRetentionHours(process.env);

  const app = Fastify({
    logger: options.logger ?? false,
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  });

  const webUrl =
    options.webUrl?.trim() ||
    process.env.WEB_URL?.trim() ||
    process.env.RENDER_EXTERNAL_URL?.trim() ||
    DEFAULT_WEB_URL;
  const uploadsDir = options.uploadsDir ?? process.env.UPLOADS_DIR ?? DEFAULT_UPLOADS_DIR;
  const allowedOrigins = buildAllowedOrigins(webUrl);

  await app.register(cors, {
    delegator(request, callback) {
      const rawOrigin = request.headers.origin;
      const normalized = typeof rawOrigin === 'string' ? normalizeOrigin(rawOrigin) : null;
      const reqHost = extractRequestHost(request.headers as Record<string, unknown>);
      const isSameOrigin =
        normalized !== null &&
        reqHost !== null &&
        (normalized === `https://${reqHost}` || normalized === `http://${reqHost}`);
      const isAllowed = !normalized || allowedOrigins.has(normalized) || isSameOrigin;

      callback(null, {
        origin: isAllowed,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      });
    },
  });

  await app.register(cookie, {
    secret: cookieSecret,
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
  let communityRepo: CommunityRepository;
  let notificationRepo: NotificationRepository;
  let guestbookRepo: GuestbookRepository;
  let closeDb: (() => void) | null = null;

  if (
    options.storeRepo &&
    options.safetyRepo &&
    options.authRepo &&
    options.interactionRepo &&
    options.plazaRepo &&
    options.communityRepo &&
    options.notificationRepo &&
    options.guestbookRepo
  ) {
    storeRepo = options.storeRepo;
    safetyRepo = options.safetyRepo;
    authRepo = options.authRepo;
    interactionRepo = options.interactionRepo;
    plazaRepo = options.plazaRepo;
    communityRepo = options.communityRepo;
    notificationRepo = options.notificationRepo;
    guestbookRepo = options.guestbookRepo;
  } else {
    const dbClient = createDatabase(options.databasePath);
    storeRepo = options.storeRepo ?? createSqliteStoreRepository(dbClient.db);
    safetyRepo =
      options.safetyRepo ?? createSqliteSafetyRepository(dbClient.db, ipHashRetentionHours);
    authRepo = options.authRepo ?? createSqliteAuthRepository(dbClient.db);
    interactionRepo = options.interactionRepo ?? createSqliteInteractionRepository(dbClient.db);
    plazaRepo = options.plazaRepo ?? createSqlitePlazaRepository(dbClient.db);
    communityRepo = options.communityRepo ?? createSqliteCommunityRepository(dbClient.db);
    notificationRepo = options.notificationRepo ?? createSqliteNotificationRepository(dbClient.db);
    guestbookRepo = options.guestbookRepo ?? createSqliteGuestbookRepository(dbClient.db);
    closeDb = dbClient.close;
  }

  await safetyRepo.purgeExpiredIpHashes(ipHashRetentionHours);

  const emailService = options.emailService ?? createEmailService();

  if (options.seedOnStart !== false) {
    await runSeed(storeRepo, plazaRepo);
    await bootstrapAdminFromEnv(authRepo);
  }

  const initialUnlockedBlocks = await storeRepo.listUnlockedBlocks();

  const realtime =
    options.enableRealtime === false
      ? null
      : attachSocketServer(app, {
          allowedOrigins,
          storeRepo,
          safetyRepo,
          authRepo,
          communityRepo,
          cookieSecret,
          features,
          initialUnlockedBlocks,
        });

  const billboardService = createBillboardService({
    storeRepo,
    plazaRepo,
    onRotated: realtime ? (payload) => realtime.emitBillboardsRotated(payload) : undefined,
  });

  const notificationService = createNotificationService({
    notificationRepo,
    authRepo,
    safetyRepo,
    emailService,
    cookieSecret,
    webUrl,
    emitToUser: realtime
      ? (userId, payload) => {
          realtime.emitNotificationToUser(userId, payload);
        }
      : undefined,
  });

  const notificationScheduler = createNotificationScheduler({
    notificationRepo,
    notificationService,
    authRepo,
    communityRepo,
    plazaRepo,
    storeRepo,
    emailService,
    webUrl,
    emitToUser: realtime
      ? (userId, payload) => {
          realtime.emitNotificationToUser(userId, payload);
        }
      : undefined,
  });

  await billboardService.rotate();
  if (options.enableBillboardTimer !== false) {
    billboardService.start();
  }
  const shouldStartNotificationScheduler =
    options.enableNotificationScheduler ?? process.env.NODE_ENV !== 'test';
  if (shouldStartNotificationScheduler) {
    notificationScheduler.start();
  }

  app.addHook('onClose', async () => {
    notificationScheduler.stop();
    billboardService.stop();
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
  registerStoresRoutes(app, storeRepo, {
    features,
    getBillboards: () => billboardService.getActiveSlots(),
    getDistrictOnlineCounts: realtime ? () => realtime.getDistrictOnlineCounts() : undefined,
  });
  registerFounderRoutes(app, {
    authRepo,
    storeRepo,
    uploadsDir,
    onStoreUpdated: realtime ? (store) => realtime.emitStoreUpdated(store) : undefined,
    onStoreRemoved: realtime ? (payload) => realtime.emitStoreRemoved(payload) : undefined,
    onBlockUnlocked: realtime ? (payload) => realtime.emitBlockUnlocked(payload) : undefined,
  });
  registerInteractionsRoutes(app, {
    authRepo,
    storeRepo,
    interactionRepo,
    emailService,
    cookieSecret,
    features,
    onStoreQuestionCreated: (input) => notificationService.notifyStoreQuestion(input),
    onStoreQuestionAnswered: (input) => notificationService.notifyStoreQuestionAnswer(input),
  });
  registerAdminRoutes(app, {
    authRepo,
    storeRepo,
    safetyRepo,
    interactionRepo,
    plazaRepo,
    guestbookRepo,
    emailService,
    getActorIpHash: realtime ? (actorKey) => realtime.getActorIpHash(actorKey) : undefined,
    onModerateActor: realtime
      ? (actorKey, payload) => realtime.kickActorSockets(actorKey, payload)
      : undefined,
    onUserProfileUpdated: realtime
      ? (userId) => realtime.refreshUserCommunityProfile(userId)
      : undefined,
    onStoreCreated: realtime ? (store) => realtime.emitStoreCreated(store) : undefined,
    onStoreUpdated: realtime ? (store) => realtime.emitStoreUpdated(store) : undefined,
    onStoreRemoved: realtime ? (payload) => realtime.emitStoreRemoved(payload) : undefined,
    onBlockUnlocked: realtime ? (payload) => realtime.emitBlockUnlocked(payload) : undefined,
    onStoresChanged: () => {
      void billboardService.rotate();
    },
  });
  registerPlazaRoutes(app, {
    authRepo,
    plazaRepo,
    storeRepo,
    communityRepo,
    safetyRepo,
    webUrl,
    onHelpfulCountChanged: realtime
      ? (userId) => realtime.refreshUserCommunityProfile(userId)
      : undefined,
    onRequestsChanged: () => {
      void billboardService.rotate();
    },
    onRequestCreated: (req) => notificationService.notifyTopicNewRequest({ request: req }),
    onReplyCreated: ({ request, reply }) =>
      notificationService.notifyPlazaReply({ request, reply }),
  });
  registerGuestbookRoutes(app, {
    authRepo,
    storeRepo,
    guestbookRepo,
    safetyRepo,
  });
  registerNotificationRoutes(app, {
    authRepo,
    notificationRepo,
    cookieSecret,
  });
  registerCommunityRoutes(app, {
    authRepo,
    communityRepo,
    safetyRepo,
    cookieSecret,
    listOnlineAuthenticatedPlayers: realtime
      ? () => realtime.listOnlineAuthenticatedPlayers()
      : undefined,
    onUserTopicsUpdated: realtime
      ? (userId) => realtime.refreshUserCommunityProfile(userId)
      : undefined,
  });
  registerVoiceRoutes(app);
  registerBadgeRoutes(app, {
    storeRepo,
    getOfficePresence: (slug) => realtime?.getOfficePresence(slug),
  });
  registerSafetyRoutes(app, {
    authRepo,
    safetyRepo,
    cookieSecret,
    getChatMessageById: realtime ? (id) => realtime.getChatMessageById(id) : undefined,
    onBlockUpdated: realtime
      ? (actorA, actorB) => realtime.notifyBlockUpdated(actorA, actorB)
      : undefined,
  });
  registerOpenGraphRoutes(app, {
    storeRepo,
    webUrl,
    spaIndexHtmlPath: options.spaIndexHtmlPath,
  });

  // Em producao, serve assets estaticos e fallback SPA de apps/web/dist sem interferir em rotas da API
  const webDistDir = process.env.NODE_ENV === 'production' ? resolveDefaultWebDistDir() : null;
  if (webDistDir) {
    const indexHtmlPath = resolve(webDistDir, 'index.html');
    app.setNotFoundHandler((request, reply) => {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return reply.code(404).send({ error: 'Rota nao encontrada.' });
      }
      const pathname = request.url.split('?')[0] ?? '/';
      if (
        pathname.startsWith('/api/') ||
        pathname.startsWith('/uploads/') ||
        pathname.startsWith('/embed/') ||
        pathname.startsWith('/socket.io/')
      ) {
        return reply.code(404).send({ error: 'Rota nao encontrada.' });
      }

      const safeRelative = pathname.replace(/^\/+/, '');
      const candidate = resolve(webDistDir, safeRelative);
      if (
        safeRelative.length > 0 &&
        candidate.startsWith(`${webDistDir}${sep}`) &&
        existsSync(candidate) &&
        statSync(candidate).isFile()
      ) {
        const mime =
          STATIC_MIME_TYPES[extname(candidate).toLowerCase()] ?? 'application/octet-stream';
        return reply.code(200).type(mime).send(readFileSync(candidate));
      }

      return reply.code(200).type('text/html; charset=utf-8').send(readFileSync(indexHtmlPath));
    });
  }

  return {
    app,
    storeRepo,
    safetyRepo,
    authRepo,
    interactionRepo,
    plazaRepo,
    communityRepo,
    notificationRepo,
    guestbookRepo,
    notificationService,
    notificationScheduler,
    emailService,
    billboardService,
    realtime,
    features,
    cookieSecret,
  };
}
