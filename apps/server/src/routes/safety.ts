import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthRepository } from '../db/authRepository.js';
import type { SafetyRepository } from '../db/safetyRepository.js';
import type { BufferedChatMessage } from '../realtime/chatService.js';
import { resolveActorIdentity } from '../services/guestIdentity.js';

const actorKeySchema = z.string().trim().min(1).max(128);

const blockBodySchema = z.object({
  blockedKey: actorKeySchema,
});

const reportBodySchema = z.object({
  targetType: z.enum([
    'chat_message',
    'user',
    'store',
    'voice_call',
    'question',
    'plaza_request',
    'plaza_reply',
    'guestbook_entry',
  ]),
  targetId: z.string().trim().min(1).max(200),
  targetActorKey: z.string().trim().min(1).max(128).optional(),
  contextSnapshot: z.string().max(2000).optional().default(''),
  reason: z.string().trim().min(1).max(500),
});

const REPORT_WINDOW_MS = 60_000;
const REPORT_MAX_PER_WINDOW = 5;
const MISSING_CHAT_BUFFER_MARKER = '[mensagem não encontrada no buffer recente do servidor]';

export interface SafetyRoutesOptions {
  authRepo: AuthRepository;
  safetyRepo: SafetyRepository;
  cookieSecret: string;
  getChatMessageById?: (id: string) => BufferedChatMessage | undefined;
  onBlockUpdated?: (actorA: string, actorB: string) => Promise<void> | void;
}

export function registerSafetyRoutes(app: FastifyInstance, options: SafetyRoutesOptions): void {
  const { authRepo, safetyRepo, cookieSecret, getChatMessageById, onBlockUpdated } = options;
  const reportTimestamps = new Map<string, number[]>();

  const isReportRateLimited = (key: string): boolean => {
    const now = Date.now();
    const recent = (reportTimestamps.get(key) ?? []).filter((ts) => now - ts < REPORT_WINDOW_MS);
    if (recent.length >= REPORT_MAX_PER_WINDOW) {
      reportTimestamps.set(key, recent);
      return true;
    }
    recent.push(now);
    reportTimestamps.set(key, recent);
    return false;
  };

  app.get('/api/session/guest', async (request, reply) => {
    const identity = await resolveActorIdentity(request, reply, authRepo, cookieSecret, {
      autoMintGuest: true,
    });
    if (!identity) {
      return reply.code(500).send({ error: 'Falha ao emitir sessao.' });
    }

    const sanction = await safetyRepo.findActiveSanction({
      actorKey: identity.actorKey,
      userId: identity.user?.id ?? null,
      ipHash: identity.ipHash,
    });
    if (sanction) {
      return reply.code(403).send({
        error: 'Acesso suspenso pela moderacao.',
        reason: sanction.reason,
        expiresAt: sanction.expiresAt,
      });
    }

    return {
      actorKey: identity.actorKey,
      isAuthenticated: identity.isAuthenticated,
      banned: false,
    };
  });

  app.get('/api/blocks', async (request, reply) => {
    const identity = await resolveActorIdentity(request, reply, authRepo, cookieSecret, {
      autoMintGuest: false,
    });
    if (!identity) {
      return reply.code(401).send({ error: 'Sessao obrigatoria para consultar bloqueios.' });
    }

    const blockedKeys = await safetyRepo.listBlockedKeys(identity.actorKey);
    return {
      actorKey: identity.actorKey,
      blockedKeys,
    };
  });

  app.post('/api/blocks', async (request, reply) => {
    const identity = await resolveActorIdentity(request, reply, authRepo, cookieSecret, {
      autoMintGuest: false,
    });
    if (!identity) {
      return reply.code(401).send({ error: 'Sessao obrigatoria para bloquear usuarios.' });
    }

    const parsed = blockBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de bloqueio invalidos.' });
    }

    const blockerKey = identity.actorKey;
    const { blockedKey } = parsed.data;
    if (blockerKey === blockedKey) {
      return reply.code(400).send({ error: 'Nao e possivel bloquear a si mesmo.' });
    }

    await safetyRepo.createBlock(blockerKey, blockedKey);
    const blockedKeys = await safetyRepo.listBlockedKeys(blockerKey);

    if (onBlockUpdated) {
      await onBlockUpdated(blockerKey, blockedKey);
    }

    return reply.code(201).send({
      ok: true,
      blockedKeys,
    });
  });

  app.delete('/api/blocks', async (request, reply) => {
    const identity = await resolveActorIdentity(request, reply, authRepo, cookieSecret, {
      autoMintGuest: false,
    });
    if (!identity) {
      return reply.code(401).send({ error: 'Sessao obrigatoria para desbloquear usuarios.' });
    }

    const parsed = blockBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de desbloqueio invalidos.' });
    }

    const blockerKey = identity.actorKey;
    const { blockedKey } = parsed.data;
    await safetyRepo.deleteBlock(blockerKey, blockedKey);
    const blockedKeys = await safetyRepo.listBlockedKeys(blockerKey);

    if (onBlockUpdated) {
      await onBlockUpdated(blockerKey, blockedKey);
    }

    return {
      ok: true,
      blockedKeys,
    };
  });

  app.post('/api/reports', async (request, reply) => {
    const identity = await resolveActorIdentity(request, reply, authRepo, cookieSecret, {
      autoMintGuest: true,
    });
    if (!identity) {
      return reply.code(401).send({ error: 'Sessao obrigatoria para enviar denuncias.' });
    }

    const parsed = reportBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de denuncia invalidos.' });
    }

    if (isReportRateLimited(`${identity.actorKey}:${request.ip}`)) {
      return reply.code(429).send({
        error: 'Muitas denuncias enviadas em pouco tempo. Aguarde um instante.',
      });
    }

    let contextSnapshot = parsed.data.contextSnapshot;
    let targetActorKey: string | null = null;

    if (parsed.data.targetType === 'chat_message') {
      const buffered = getChatMessageById?.(parsed.data.targetId);
      if (buffered) {
        contextSnapshot = `${buffered.senderName} (${buffered.roomId}): ${buffered.text}`;
        targetActorKey = buffered.senderKey;
      } else {
        contextSnapshot = MISSING_CHAT_BUFFER_MARKER;
        targetActorKey = null;
      }
    } else if (parsed.data.targetType === 'user') {
      targetActorKey = parsed.data.targetId;
    } else if (parsed.data.targetType === 'voice_call') {
      targetActorKey = parsed.data.targetActorKey?.trim() || null;
    }

    const result = await safetyRepo.createReport({
      reporterKey: identity.actorKey,
      targetType: parsed.data.targetType,
      targetId: parsed.data.targetId,
      targetActorKey,
      contextSnapshot,
      reason: parsed.data.reason,
    });
    return reply.code(201).send({
      ok: true,
      id: result.id,
      createdAt: result.createdAt,
    });
  });
}
