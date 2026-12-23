import {
  buildEventIcs,
  COMMUNITY_TOPICS,
  EVENT_DEFAULT_DURATION_MINUTES,
  EVENT_FORMATS,
  EVENT_MAX_DURATION_MINUTES,
  EVENT_MIN_DURATION_MINUTES,
  EVENT_TIMEZONE,
  EVENT_VENUE_KINDS,
  FIRST_VISIT_MATCH_LIMIT,
  HELP_REQUEST_KINDS,
  isSafeHttpUrl,
  normalizeEventStartsAtIso,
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
import type { StoreRepository } from '../db/storeRepository.js';
import { getSessionUser, requireAuth } from '../middleware/auth.js';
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
  format: z.enum(EVENT_FORMATS).optional(),
  topic: z.enum(COMMUNITY_TOPICS).nullable().optional(),
  startsAt: z.string().trim().min(8).max(64),
  durationMinutes: z
    .number()
    .int()
    .min(EVENT_MIN_DURATION_MINUTES)
    .max(EVENT_MAX_DURATION_MINUTES)
    .optional(),
  timezone: z.string().trim().min(3).max(64).optional(),
  recurrence: z.string().trim().max(80).nullable().optional(),
  venueKind: z.enum(EVENT_VENUE_KINDS).optional(),
  venueStoreSlug: z.string().trim().max(80).nullable().optional(),
  externalUrl: z.string().trim().max(500).nullable().optional(),
});

const eventRsvpSchema = z.object({
  attending: z.boolean(),
  reminderEnabled: z.boolean().optional(),
});

const idParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

export interface PlazaRoutesOptions {
  authRepo: AuthRepository;
  plazaRepo: PlazaRepository;
  storeRepo?: StoreRepository;
  communityRepo?: CommunityRepository;
  safetyRepo?: SafetyRepository;
  webUrl?: string;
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
    storeRepo,
    communityRepo,
    safetyRepo,
    webUrl = 'http://localhost:5173',
    onHelpfulCountChanged,
    onRequestsChanged,
    onRequestCreated,
    onReplyCreated,
  } = options;
  const writeLimiter = createRateLimiter({ max: 15, windowMs: 60_000 });
  const matchedLimiter = createRateLimiter({ max: 60, windowMs: 60_000 });
  const eventWriteLimiter = createRateLimiter({ max: 10, windowMs: 60_000 });
  const rsvpLimiter = createRateLimiter({ max: 30, windowMs: 60_000 });
  const icsLimiter = createRateLimiter({ max: 60, windowMs: 60_000 });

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

  app.get('/api/plaza/events', async (request) => {
    const user = await getSessionUser(request, authRepo);
    const events = await plazaRepo.listEvents(user?.id ?? null);
    return { events };
  });

  app.post('/api/plaza/events', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    if (user.role !== 'admin' && !user.isHost) {
      return reply.code(403).send({
        error: 'Apenas administradores ou anfitriões podem agendar encontros.',
      });
    }

    if (!eventWriteLimiter.check(`event-create:${user.id}`).allowed) {
      return reply.code(429).send({ error: 'Muitos eventos criados em pouco tempo.' });
    }

    const parsed = createEventSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados do evento inválidos.' });
    }

    const normalizedStartsAt = normalizeEventStartsAtIso(parsed.data.startsAt);
    if (!normalizedStartsAt) {
      return reply.code(400).send({ error: 'Data/hora de início inválida.' });
    }

    const externalUrl = parsed.data.externalUrl?.trim() || null;
    if (externalUrl && !isSafeHttpUrl(externalUrl)) {
      return reply.code(400).send({
        error: 'Link externo inválido. Use uma URL http:// ou https://.',
      });
    }

    const venueKind = parsed.data.venueKind ?? 'plaza_mesa_1';
    let venueStoreSlug: string | null = null;
    if (venueKind === 'store_office') {
      const slug = parsed.data.venueStoreSlug?.trim().toLowerCase() ?? '';
      if (!slug) {
        return reply.code(400).send({
          error: 'Selecione a loja aprovada para encontros em escritório.',
        });
      }
      if (storeRepo) {
        const store = await storeRepo.getPublicStoreBySlug(slug);
        if (!store) {
          return reply.code(400).send({ error: 'Loja não encontrada ou ainda não aprovada.' });
        }
      }
      venueStoreSlug = slug;
    }

    const event = await plazaRepo.createEvent(user.id, {
      ...parsed.data,
      startsAt: normalizedStartsAt,
      durationMinutes: parsed.data.durationMinutes ?? EVENT_DEFAULT_DURATION_MINUTES,
      timezone: parsed.data.timezone ?? EVENT_TIMEZONE,
      venueKind,
      venueStoreSlug,
      externalUrl,
    });
    return reply.code(201).send({ event });
  });

  app.post('/api/plaza/events/:id/rsvp', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    if (!rsvpLimiter.check(`event-rsvp:${user.id}`).allowed) {
      return reply.code(429).send({ error: 'Muitas ações seguidas. Aguarde um instante.' });
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de evento inválido.' });
    }

    const parsed = eventRsvpSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de RSVP inválidos.' });
    }

    const updated = await plazaRepo.setEventRsvp(
      params.data.id,
      user.id,
      parsed.data.attending,
      parsed.data.reminderEnabled ?? true,
    );
    if (!updated) {
      return reply.code(404).send({ error: 'Evento não encontrado.' });
    }

    return { event: updated };
  });

  app.get('/api/plaza/events/:id/ics', async (request, reply) => {
    if (!icsLimiter.check(`event-ics:${request.ip}`).allowed) {
      return reply.code(429).send({ error: 'Muitos downloads seguidos. Aguarde um instante.' });
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de evento inválido.' });
    }

    const event = await plazaRepo.findEventById(params.data.id);
    if (!event) {
      return reply.code(404).send({ error: 'Evento não encontrado.' });
    }

    const safeFileId = event.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const icsContent = buildEventIcs(event, webUrl);
    reply.header('Content-Type', 'text/calendar; charset=utf-8');
    reply.header(
      'Content-Disposition',
      `attachment; filename="saas-town-evento-${safeFileId || 'encontro'}.ics"`,
    );
    return reply.send(icsContent);
  });

  app.delete('/api/plaza/events/:id', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de evento inválido.' });
    }

    const existing = await plazaRepo.findEventById(params.data.id);
    if (!existing) {
      return reply.code(404).send({ error: 'Evento não encontrado.' });
    }

    if (user.role !== 'admin' && existing.createdBy !== user.id) {
      return reply.code(403).send({
        error: 'Apenas administradores ou o criador do encontro podem excluí-lo.',
      });
    }

    const deleted = await plazaRepo.deleteEvent(params.data.id);
    if (!deleted) {
      return reply.code(404).send({ error: 'Evento não encontrado.' });
    }
    return { ok: true };
  });
}
