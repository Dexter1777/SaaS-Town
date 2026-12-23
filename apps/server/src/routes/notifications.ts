import { NOTIFICATIONS_MAX_LIMIT } from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthRepository } from '../db/authRepository.js';
import type { NotificationRepository } from '../db/notificationRepository.js';
import { requireAuth } from '../middleware/auth.js';
import { verifyUnsubscribeToken } from '../services/notificationService.js';
import { createRateLimiter } from '../services/rateLimit.js';

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(NOTIFICATIONS_MAX_LIMIT).optional(),
  unreadOnly: z.enum(['true', 'false']).optional(),
});

const idParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

const preferencesPatchSchema = z.object({
  emailPlazaReply: z.boolean().optional(),
  emailStoreQuestion: z.boolean().optional(),
  emailStoreQuestionAnswer: z.boolean().optional(),
  emailTopicDigest: z.boolean().optional(),
  emailWeeklyDigest: z.boolean().optional(),
  emailEventReminder: z.boolean().optional(),
});

const unsubscribeSchema = z.object({
  token: z.string().trim().min(16).max(512),
});

export interface NotificationRoutesOptions {
  authRepo: AuthRepository;
  notificationRepo: NotificationRepository;
  cookieSecret: string;
}

export function registerNotificationRoutes(
  app: FastifyInstance,
  options: NotificationRoutesOptions,
): void {
  const { authRepo, notificationRepo, cookieSecret } = options;
  const readLimiter = createRateLimiter({ max: 60, windowMs: 60_000 });
  const writeLimiter = createRateLimiter({ max: 30, windowMs: 60_000 });
  const unsubLimiter = createRateLimiter({ max: 30, windowMs: 60_000 });

  app.get('/api/notifications', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    if (!readLimiter.check(`notif-read:${user.id}`).allowed) {
      return reply.code(429).send({ error: 'Muitas consultas seguidas. Aguarde um instante.' });
    }

    const parsed = listQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Parâmetros de listagem inválidos.' });
    }

    const [items, unreadCount] = await Promise.all([
      notificationRepo.listNotifications(user.id, {
        limit: parsed.data.limit,
        unreadOnly: parsed.data.unreadOnly === 'true',
      }),
      notificationRepo.countUnread(user.id),
    ]);

    return { notifications: items, unreadCount };
  });

  app.post('/api/notifications/:id/read', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    if (!writeLimiter.check(`notif-write:${user.id}`).allowed) {
      return reply.code(429).send({ error: 'Muitas ações seguidas. Aguarde um instante.' });
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de notificação inválido.' });
    }

    const updated = await notificationRepo.markAsRead(user.id, params.data.id);
    if (!updated) {
      return reply.code(404).send({ error: 'Notificação não encontrada.' });
    }

    const unreadCount = await notificationRepo.countUnread(user.id);
    return { notification: updated, unreadCount };
  });

  app.post('/api/notifications/read-all', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    if (!writeLimiter.check(`notif-write:${user.id}`).allowed) {
      return reply.code(429).send({ error: 'Muitas ações seguidas. Aguarde um instante.' });
    }

    await notificationRepo.markAllAsRead(user.id);
    return { unreadCount: 0 };
  });

  app.get('/api/notifications/preferences', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    if (!readLimiter.check(`notif-prefs-read:${user.id}`).allowed) {
      return reply.code(429).send({ error: 'Muitas consultas seguidas. Aguarde um instante.' });
    }

    return notificationRepo.getPreferences(user.id);
  });

  app.put('/api/notifications/preferences', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    if (!writeLimiter.check(`notif-prefs-write:${user.id}`).allowed) {
      return reply.code(429).send({ error: 'Muitas atualizações seguidas. Aguarde um instante.' });
    }

    const parsed = preferencesPatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Preferências de notificação inválidas.' });
    }

    return notificationRepo.upsertPreferences(user.id, parsed.data);
  });

  const handleUnsubscribe = async (
    tokenRaw: unknown,
    ip: string,
    reply: Parameters<typeof requireAuth>[1],
  ) => {
    if (!unsubLimiter.check(`unsub:${ip}`).allowed) {
      return reply.code(429).send({ error: 'Muitas solicitações seguidas. Aguarde um instante.' });
    }

    const parsed = unsubscribeSchema.safeParse({ token: tokenRaw });
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Token de cancelamento ausente ou inválido.' });
    }

    const verified = verifyUnsubscribeToken(parsed.data.token, cookieSecret);
    if (!verified) {
      return reply.code(400).send({ error: 'Link de cancelamento inválido ou expirado.' });
    }

    const preferences = await notificationRepo.applyUnsubscribeScope(
      verified.userId,
      verified.scope,
    );
    return {
      ok: true as const,
      scope: verified.scope,
      preferences,
    };
  };

  app.get('/api/notifications/unsubscribe', async (request, reply) => {
    const query = request.query as { token?: unknown } | undefined;
    return handleUnsubscribe(query?.token, request.ip, reply);
  });

  app.post('/api/notifications/unsubscribe', async (request, reply) => {
    const body = request.body as { token?: unknown } | undefined;
    return handleUnsubscribe(body?.token, request.ip, reply);
  });
}
