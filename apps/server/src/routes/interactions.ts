import {
  ANALYTICS_RATE_LIMIT_PER_MIN,
  DEFAULT_FEATURE_FLAGS,
  type FeatureFlags,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthRepository } from '../db/authRepository.js';
import type { InteractionRepository } from '../db/interactionRepository.js';
import type { StoreRepository } from '../db/storeRepository.js';
import { getSessionUser, requireAuth } from '../middleware/auth.js';
import type { EmailService } from '../services/emailService.js';
import { hashClientIp, resolveActorIdentity } from '../services/guestIdentity.js';
import { createRateLimiter } from '../services/rateLimit.js';

const idParamsSchema = z.object({
  id: z.string().trim().min(1).max(80),
});

const createQuestionLeadSchema = z.object({
  kind: z.enum(['question', 'lead']),
  message: z.string().trim().min(3).max(1000),
  shareEmail: z.boolean().optional(),
});

const answerQuestionSchema = z.object({
  answer: z.string().trim().min(1).max(1500).optional(),
  status: z.enum(['open', 'answered', 'handled']).optional(),
  isHidden: z.boolean().optional(),
});

const analyticsEventSchema = z.object({
  eventType: z.enum(['visit', 'outdoor_click', 'demo_click', 'website_click', 'coupon_claim']),
  actorKey: z.string().trim().max(128).optional(),
});

export interface InteractionsRoutesOptions {
  authRepo: AuthRepository;
  storeRepo: StoreRepository;
  interactionRepo: InteractionRepository;
  emailService: EmailService;
  cookieSecret: string;
  features?: FeatureFlags;
  onStoreQuestionCreated?: (input: {
    storeId: number;
    storeSlug: string;
    storeName: string;
    storeOwnerId: string | null;
    questionId: string;
    authorId: string;
    authorName: string;
    message: string;
  }) => Promise<void> | void;
  onStoreQuestionAnswered?: (input: {
    questionId: string;
    questionAuthorId: string;
    storeOwnerId: string | null;
    storeName: string;
    storeSlug: string | null;
    answer: string;
  }) => Promise<void> | void;
}

export function registerInteractionsRoutes(
  app: FastifyInstance,
  options: InteractionsRoutesOptions,
): void {
  const {
    authRepo,
    storeRepo,
    interactionRepo,
    emailService,
    cookieSecret,
    onStoreQuestionCreated,
    onStoreQuestionAnswered,
  } = options;
  const features = options.features ?? DEFAULT_FEATURE_FLAGS;
  const actionRateLimiter = createRateLimiter({ max: 20, windowMs: 60_000 });
  const analyticsRateLimiter = createRateLimiter({
    max: ANALYTICS_RATE_LIMIT_PER_MIN,
    windowMs: 60_000,
  });

  app.get('/api/stores/:id/questions', async (request, reply) => {
    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (store?.status !== 'approved') {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    const questions = await interactionRepo.listPublicQuestions(Number.parseInt(store.id, 10));
    return { questions };
  });

  app.post('/api/stores/:id/questions', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const limit = actionRateLimiter.check(`ql:${user.id}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitos envios seguidos. Aguarde um instante.' });
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const parsed = createQuestionLeadSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Mensagem invalida (min. 3 caracteres).' });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (store?.status !== 'approved') {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    const isLead = parsed.data.kind === 'lead';
    if (isLead && !features.privateLeads) {
      return reply.code(403).send({
        error: 'Leads privados estao desativados neste modo da comunidade.',
      });
    }

    if (isLead && store.isDemo) {
      return reply.code(403).send({
        error: 'Loja demonstracao nao capta leads reais.',
      });
    }

    if (isLead && parsed.data.shareEmail !== true) {
      return reply.code(400).send({
        error: 'Para enviar um lead privado, confirme o compartilhamento do seu e-mail.',
      });
    }

    if (isLead) {
      await authRepo.recordConsent(user.id, 'lead_email_share');
    }

    const item = await interactionRepo.createQuestionOrLead({
      storeId: Number.parseInt(store.id, 10),
      authorId: user.id,
      kind: parsed.data.kind,
      message: parsed.data.message,
      shareEmail: isLead && parsed.data.shareEmail === true,
      contactEmail: isLead && parsed.data.shareEmail === true ? user.email : null,
    });

    if (isLead && store.ownerId) {
      const owner = await authRepo.findUserById(store.ownerId);
      if (owner) {
        await emailService.sendNewLeadEmail({
          to: owner.email,
          storeName: store.name,
          authorName: user.displayName,
          message: parsed.data.message,
          contactEmail: user.email,
          shareEmail: true,
        });
      }
    } else if (!isLead) {
      await onStoreQuestionCreated?.({
        storeId: Number.parseInt(store.id, 10),
        storeSlug: store.slug,
        storeName: store.name,
        storeOwnerId: store.ownerId || null,
        questionId: item.id,
        authorId: user.id,
        authorName: user.displayName,
        message: parsed.data.message,
      });
    }

    return reply.code(201).send({ item });
  });

  app.patch('/api/questions/:id/answer', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID invalido.' });
    }

    const parsed = answerQuestionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de resposta invalidos.' });
    }

    const existing = await interactionRepo.findQuestionLeadById(params.data.id);
    if (!existing) {
      return reply.code(404).send({ error: 'Item nao encontrado.' });
    }

    if (existing.ownerId !== user.id) {
      return reply.code(403).send({ error: 'Apenas o dono da loja pode responder este item.' });
    }

    const item = await interactionRepo.answerOrModerateItem(params.data.id, parsed.data);
    if (existing.kind === 'question' && parsed.data.answer && item?.answer) {
      await onStoreQuestionAnswered?.({
        questionId: existing.id,
        questionAuthorId: existing.authorId,
        storeOwnerId: existing.ownerId,
        storeName: existing.storeName ?? 'Loja',
        storeSlug: existing.storeSlug,
        answer: item.answer,
      });
    }
    return { item };
  });

  app.post('/api/stores/:id/coupon/claim', async (request, reply) => {
    if (!features.coupons) {
      return reply.code(403).send({
        error: 'Cupons estao desativados neste modo da comunidade.',
      });
    }

    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const limit = actionRateLimiter.check(`coupon:${user.id}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitas tentativas. Aguarde um instante.' });
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (store?.status !== 'approved') {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    if (store.isDemo) {
      return reply.code(403).send({
        error: 'Cupom indisponivel em loja demonstracao.',
      });
    }

    const claim = await interactionRepo.claimCoupon(Number.parseInt(store.id, 10), user.id);
    if (!claim) {
      return reply.code(404).send({ error: 'Esta loja nao possui cupom ativo.' });
    }

    return claim;
  });

  app.post('/api/stores/:id/recommend', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (store?.status !== 'approved') {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    return interactionRepo.toggleRecommend(Number.parseInt(store.id, 10), user.id);
  });

  app.post('/api/stores/:id/favorite', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (store?.status !== 'approved') {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    return interactionRepo.toggleFavorite(Number.parseInt(store.id, 10), user.id);
  });

  app.get('/api/stores/:id/interaction-state', async (request, reply) => {
    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (store?.status !== 'approved') {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    const user = await getSessionUser(request, authRepo);
    return interactionRepo.getInteractionState(Number.parseInt(store.id, 10), user?.id ?? null);
  });

  app.post('/api/stores/:id/analytics', async (request, reply) => {
    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const parsed = analyticsEventSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Evento de analytics invalido.' });
    }

    const identity = await resolveActorIdentity(request, reply, authRepo, cookieSecret, {
      autoMintGuest: false,
    });
    const actorKey =
      identity?.actorKey ?? `ip:${hashClientIp(request.ip, cookieSecret) ?? 'unknown'}`;

    const limit = analyticsRateLimiter.check(`${actorKey}:${request.ip}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitos eventos de analytics em pouco tempo.' });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (store?.status !== 'approved') {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    const recorded = await interactionRepo.recordAnalyticsEvent(
      Number.parseInt(store.id, 10),
      actorKey,
      parsed.data.eventType,
    );

    return { ok: true, recorded };
  });

  app.get('/api/stores/:id/dashboard', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (!store) {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    if (store.ownerId !== user.id) {
      return reply.code(403).send({ error: 'Apenas o dono da loja acessa o painel de metricas.' });
    }

    const storeId = Number.parseInt(store.id, 10);
    const [periods, inbox] = await Promise.all([
      interactionRepo.getDashboardMetrics(storeId),
      interactionRepo.listFounderInbox(storeId),
    ]);

    return {
      store,
      periods,
      inbox,
    };
  });
}
