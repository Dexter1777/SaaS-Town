import {
  COMMUNITY_TOPICS,
  FIRST_VISIT_MATCH_LIMIT,
  HELP_REQUEST_KINDS,
  PLAZA_EVENT_DESC_MAX,
  PLAZA_EVENT_TITLE_MAX,
  PLAZA_REPLY_MAX,
  PLAZA_REQUEST_DESC_MAX,
  PLAZA_REQUEST_TITLE_MAX,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthRepository } from '../db/authRepository.js';
import type { CommunityRepository } from '../db/communityRepository.js';
import { PlazaConstraintError, type PlazaRepository } from '../db/plazaRepository.js';
import type { SafetyRepository } from '../db/safetyRepository.js';
import { getSessionUser, requireAdmin, requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../services/rateLimit.js';

const requestsQuerySchema = z.object({
  category: z.string().trim().max(40).optional(),
  kind: z.enum(HELP_REQUEST_KINDS).optional(),
  topic: z.enum(COMMUNITY_TOPICS).optional(),
  unanswered: z.enum(['true', 'false']).optional(),
});

const matchedQuerySchema = z.object({
  intent: z.string().trim().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(FIRST_VISIT_MATCH_LIMIT).optional(),
});

const createRequestSchema = z.object({
  title: z.string().trim().min(3).max(PLAZA_REQUEST_TITLE_MAX),
  description: z.string().trim().min(5).max(PLAZA_REQUEST_DESC_MAX),
  category: z.string().trim().max(40).nullable().optional(),
  kind: z.enum(HELP_REQUEST_KINDS).optional(),
  topic: z.enum(COMMUNITY_TOPICS).optional(),
});

const markHelpfulSchema = z.object({
  replyId: z.string().trim().min(1).max(128),
});

const updateStatusSchema = z.object({
  status: z.enum(['open', 'resolved']),
});

const createReplySchema = z.object({
  message: z.string().trim().min(2).max(PLAZA_REPLY_MAX),
  storeId: z.string().trim().max(80).nullable().optional(),
});

const createEventSchema = z.object({
  title: z.string().trim().min(3).max(PLAZA_EVENT_TITLE_MAX),
  description: z.string().trim().min(5).max(PLAZA_EVENT_DESC_MAX),
  category: z.string().trim().max(40).nullable().optional(),
  startsAt: z.string().trim().min(8).max(64),
  recurrence: z.string().trim().max(80).nullable().optional(),
});

const idParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

export interface PlazaRoutesOptions {
  authRepo: AuthRepository;
  plazaRepo: PlazaRepository;
  communityRepo?: CommunityRepository;
  safetyRepo?: SafetyRepository;
  onHelpfulCountChanged?: (userId: string) => Promise<void> | void;
  onRequestsChanged?: () => void;
  onRequestCreated?: (
    request: Awaited<ReturnType<PlazaRepository['createRequest']>>,
  ) => Promise<void> | void;
  onReplyCreated?: (input: {
    request: NonNullable<Awaited<ReturnType<PlazaRepository['findRequestById']>>>;
    reply: Awaited<ReturnType<PlazaRepository['createReply']>>;
  }) => Promise<void> | void;
}

export function registerPlazaRoutes(app: FastifyInstance, options: PlazaRoutesOptions): void {
  const {
    authRepo,
    plazaRepo,
    communityRepo,
    safetyRepo,
    onHelpfulCountChanged,
    onRequestsChanged,
    onRequestCreated,
    onReplyCreated,
  } = options;
  const writeLimiter = createRateLimiter({ max: 15, windowMs: 60_000 });
  const matchedLimiter = createRateLimiter({ max: 60, windowMs: 60_000 });

  app.get('/api/plaza/requests/matched', async (request, reply) => {
    const user = await getSessionUser(request, authRepo);
    if (!matchedLimiter.check(`plaza-matched:${user?.id ?? request.ip}`).allowed) {
      return reply.code(429).send({ error: 'Muitas consultas seguidas. Aguarde um instante.' });
    }

    const parsed = matchedQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Parâmetros inválidos.' });
    }

    const topics =
      user && communityRepo ? await communityRepo.getUserTopics(user.id) : { offer: [], need: [] };
    const blockedRelated =
      user && safetyRepo ? await safetyRepo.listBlockedRelatedKeys(user.id) : [];

    return plazaRepo.listMatchedRequests({
      callerUserId: user?.id ?? null,
      offerTopics: topics.offer,
      needTopics: topics.need,
      intent: parsed.data.intent ?? user?.intentTag ?? null,
      limit: parsed.data.limit ?? FIRST_VISIT_MATCH_LIMIT,
      excludedAuthorIds: new Set(blockedRelated),
    });
  });

  app.get('/api/plaza/requests', async (request, reply) => {
    const parsed = requestsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Filtros do mural invalidos.' });
    }
    const requests = await plazaRepo.listRequests({
      category: parsed.data.category,
      kind: parsed.data.kind,
      topic: parsed.data.topic,
      unanswered: parsed.data.unanswered === 'true',
    });
    return { requests };
  });

  app.post('/api/plaza/requests', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const limit = writeLimiter.check(`plaza-req:${user.id}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitos pedidos seguidos. Aguarde um instante.' });
    }

    const parsed = createRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados do pedido invalidos.' });
    }

    const created = await plazaRepo.createRequest(user.id, parsed.data);
    await onRequestCreated?.(created);
    return reply.code(201).send({ request: created });
  });

  app.post('/api/plaza/requests/:id/replies', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const limit = writeLimiter.check(`plaza-reply:${user.id}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitas respostas seguidas. Aguarde um instante.' });
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de pedido invalido.' });
    }

    const parsed = createReplySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados da resposta invalidos.' });
    }

    try {
      const created = await plazaRepo.createReply(params.data.id, user.id, parsed.data);
      const parentRequest = await plazaRepo.findRequestById(params.data.id);
      if (parentRequest) {
        await onReplyCreated?.({ request: parentRequest, reply: created });
      }
      onRequestsChanged?.();
      return reply.code(201).send({ reply: created });
    } catch (error) {
      if (error instanceof PlazaConstraintError) {
        return reply.code(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.post('/api/plaza/requests/:id/helpful', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const limit = writeLimiter.check(`plaza-helpful:${user.id}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitas acoes seguidas. Aguarde um instante.' });
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de pedido invalido.' });
    }

    const parsed = markHelpfulSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Informe replyId valido.' });
    }

    try {
      const result = await plazaRepo.markReplyHelpful(params.data.id, parsed.data.replyId, user.id);
      if (
        result.previousHelpfulAuthorId &&
        result.previousHelpfulAuthorId !== result.helpfulAuthorId
      ) {
        await onHelpfulCountChanged?.(result.previousHelpfulAuthorId);
      }
      await onHelpfulCountChanged?.(result.helpfulAuthorId);
      return { request: result.request };
    } catch (error) {
      if (error instanceof PlazaConstraintError) {
        return reply.code(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.patch('/api/plaza/requests/:id/status', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const limit = writeLimiter.check(`plaza-status:${user.id}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitas acoes seguidas. Aguarde um instante.' });
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de pedido invalido.' });
    }

    const parsed = updateStatusSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Status invalido (use open ou resolved).' });
    }

    try {
      const updated = await plazaRepo.updateRequestStatus(
        params.data.id,
        parsed.data.status,
        user.id,
        user.role,
      );
      onRequestsChanged?.();
      return { request: updated };
    } catch (error) {
      if (error instanceof PlazaConstraintError) {
        return reply.code(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.get('/api/plaza/events', async () => {
    const events = await plazaRepo.listEvents();
    return { events };
  });

  app.post('/api/plaza/events', async (request, reply) => {
    const admin = await requireAdmin(request, reply, authRepo);
    if (!admin) {
      return;
    }

    const parsed = createEventSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados do evento invalidos.' });
    }

    const event = await plazaRepo.createEvent(admin.id, parsed.data);
    return reply.code(201).send({ event });
  });

  app.delete('/api/plaza/events/:id', async (request, reply) => {
    const admin = await requireAdmin(request, reply, authRepo);
    if (!admin) {
      return;
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de evento invalido.' });
    }

    const deleted = await plazaRepo.deleteEvent(params.data.id);
    if (!deleted) {
      return reply.code(404).send({ error: 'Evento nao encontrado.' });
    }
    return { ok: true };
  });
}
