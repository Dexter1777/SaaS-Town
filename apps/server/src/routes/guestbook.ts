import { GUESTBOOK_MESSAGE_MAX, GUESTBOOK_MESSAGE_MIN } from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthRepository } from '../db/authRepository.js';
import type { GuestbookRepository } from '../db/guestbookRepository.js';
import type { SafetyRepository } from '../db/safetyRepository.js';
import type { StoreRepository } from '../db/storeRepository.js';
import { getSessionUser, requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../services/rateLimit.js';

const storeIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(80),
});

const entryParamsSchema = z.object({
  id: z.string().trim().min(1).max(80),
  entryId: z.string().trim().min(1).max(128),
});

const listQuerySchema = z.object({
  includeHidden: z.enum(['true', 'false']).optional(),
});

const createEntrySchema = z.object({
  message: z.string().trim().min(GUESTBOOK_MESSAGE_MIN).max(GUESTBOOK_MESSAGE_MAX),
});

const updateEntrySchema = z.object({
  isHidden: z.boolean(),
});

export interface GuestbookRoutesOptions {
  authRepo: AuthRepository;
  storeRepo: StoreRepository;
  guestbookRepo: GuestbookRepository;
  safetyRepo: SafetyRepository;
}

export function registerGuestbookRoutes(
  app: FastifyInstance,
  options: GuestbookRoutesOptions,
): void {
  const { authRepo, storeRepo, guestbookRepo, safetyRepo } = options;
  const readLimiter = createRateLimiter({ max: 60, windowMs: 60_000 });
  const createLimiter = createRateLimiter({ max: 10, windowMs: 60_000 });
  const modLimiter = createRateLimiter({ max: 30, windowMs: 60_000 });

  app.get('/api/stores/:id/guestbook', async (request, reply) => {
    const params = storeIdParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja inválido.' });
    }

    const query = listQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({ error: 'Parâmetros inválidos.' });
    }

    const user = await getSessionUser(request, authRepo);
    if (!readLimiter.check(`gb-read:${user?.id ?? request.ip}`).allowed) {
      return reply.code(429).send({ error: 'Muitas consultas seguidas. Aguarde um instante.' });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (store?.status !== 'approved') {
      return reply.code(404).send({ error: 'Loja não encontrada.' });
    }

    const canModerate = Boolean(user && (user.role === 'admin' || store.ownerId === user.id));
    const includeHidden = canModerate && query.data.includeHidden === 'true';
    const entries = await guestbookRepo.listEntries(Number.parseInt(store.id, 10), {
      includeHidden,
    });

    return { entries, canModerate };
  });

  app.post('/api/stores/:id/guestbook', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    if (!createLimiter.check(`gb-create:${user.id}`).allowed) {
      return reply.code(429).send({ error: 'Muitos recados seguidos. Aguarde um instante.' });
    }

    const params = storeIdParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja inválido.' });
    }

    const parsed = createEntrySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: `Recado inválido (use entre ${GUESTBOOK_MESSAGE_MIN} e ${GUESTBOOK_MESSAGE_MAX} caracteres).`,
      });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (store?.status !== 'approved') {
      return reply.code(404).send({ error: 'Loja não encontrada.' });
    }

    if (store.ownerId && store.ownerId !== user.id) {
      const blocked = await safetyRepo.isBlockedBetween(user.id, store.ownerId);
      if (blocked) {
        return reply.code(403).send({
          error: 'Não é possível deixar recado nesta loja devido a um bloqueio ativo.',
        });
      }
    }

    const entry = await guestbookRepo.createEntry(
      Number.parseInt(store.id, 10),
      user.id,
      parsed.data.message,
    );

    return reply.code(201).send({ entry });
  });

  app.patch('/api/stores/:id/guestbook/:entryId', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    if (!modLimiter.check(`gb-mod:${user.id}`).allowed) {
      return reply.code(429).send({ error: 'Muitas ações seguidas. Aguarde um instante.' });
    }

    const params = entryParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'Parâmetros inválidos.' });
    }

    const parsed = updateEntrySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados inválidos.' });
    }

    const store = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (!store) {
      return reply.code(404).send({ error: 'Loja não encontrada.' });
    }

    const canModerate = user.role === 'admin' || store.ownerId === user.id;
    if (!canModerate) {
      return reply.code(403).send({
        error: 'Apenas o dono da loja ou um admin pode moderar este livro de visitas.',
      });
    }

    const existing = await guestbookRepo.findEntryById(params.data.entryId);
    if (!existing || existing.storeId !== store.id) {
      return reply.code(404).send({ error: 'Recado não encontrado nesta loja.' });
    }

    const updated = await guestbookRepo.setEntryHidden(existing.id, parsed.data.isHidden);
    return { entry: updated };
  });
}
