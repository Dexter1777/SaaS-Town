import {
  PLAZA_EVENT_DESC_MAX,
  PLAZA_EVENT_TITLE_MAX,
  PLAZA_REPLY_MAX,
  PLAZA_REQUEST_DESC_MAX,
  PLAZA_REQUEST_TITLE_MAX,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthRepository } from '../db/authRepository.js';
import { PlazaConstraintError, type PlazaRepository } from '../db/plazaRepository.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../services/rateLimit.js';

const requestsQuerySchema = z.object({
  category: z.string().trim().max(40).optional(),
});

const createRequestSchema = z.object({
  title: z.string().trim().min(3).max(PLAZA_REQUEST_TITLE_MAX),
  description: z.string().trim().min(5).max(PLAZA_REQUEST_DESC_MAX),
  category: z.string().trim().max(40).nullable().optional(),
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
}

export function registerPlazaRoutes(app: FastifyInstance, options: PlazaRoutesOptions): void {
  const { authRepo, plazaRepo } = options;
  const writeLimiter = createRateLimiter({ max: 15, windowMs: 60_000 });

  app.get('/api/plaza/requests', async (request, reply) => {
    const parsed = requestsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Filtro de categoria invalido.' });
    }
    const requests = await plazaRepo.listRequests(parsed.data.category);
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
      return reply.code(201).send({ reply: created });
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
