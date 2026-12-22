import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { SafetyRepository } from '../db/safetyRepository.js';

const actorKeySchema = z.string().trim().min(1).max(128);

const blocksQuerySchema = z.object({
  actorKey: actorKeySchema,
});

const blockBodySchema = z.object({
  blockerKey: actorKeySchema,
  blockedKey: actorKeySchema,
});

const reportBodySchema = z.object({
  reporterKey: actorKeySchema,
  targetType: z.enum([
    'chat_message',
    'user',
    'store',
    'voice_call',
    'question',
    'plaza_request',
    'plaza_reply',
  ]),
  targetId: z.string().trim().min(1).max(200),
  contextSnapshot: z.string().max(2000).default(''),
  reason: z.string().trim().min(1).max(500),
});

const REPORT_WINDOW_MS = 60_000;
const REPORT_MAX_PER_WINDOW = 5;

export interface SafetyRoutesOptions {
  safetyRepo: SafetyRepository;
  onBlockUpdated?: (actorA: string, actorB: string) => Promise<void> | void;
}

export function registerSafetyRoutes(app: FastifyInstance, options: SafetyRoutesOptions): void {
  const { safetyRepo, onBlockUpdated } = options;
  const reportTimestamps = new Map<string, number[]>();

  const isReportRateLimited = (reporterKey: string): boolean => {
    const now = Date.now();
    const recent = (reportTimestamps.get(reporterKey) ?? []).filter(
      (ts) => now - ts < REPORT_WINDOW_MS,
    );
    if (recent.length >= REPORT_MAX_PER_WINDOW) {
      reportTimestamps.set(reporterKey, recent);
      return true;
    }
    recent.push(now);
    reportTimestamps.set(reporterKey, recent);
    return false;
  };

  app.get('/api/blocks', async (request, reply) => {
    const parsed = blocksQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'actorKey obrigatorio.' });
    }

    const blockedKeys = await safetyRepo.listBlockedKeys(parsed.data.actorKey);
    return {
      actorKey: parsed.data.actorKey,
      blockedKeys,
    };
  });

  app.post('/api/blocks', async (request, reply) => {
    const parsed = blockBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de bloqueio invalidos.' });
    }

    const { blockerKey, blockedKey } = parsed.data;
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
    const parsed = blockBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de desbloqueio invalidos.' });
    }

    const { blockerKey, blockedKey } = parsed.data;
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
    const parsed = reportBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de denuncia invalidos.' });
    }

    if (isReportRateLimited(parsed.data.reporterKey)) {
      return reply.code(429).send({
        error: 'Muitas denuncias enviadas em pouco tempo. Aguarde um instante.',
      });
    }

    const result = await safetyRepo.createReport(parsed.data);
    return reply.code(201).send({
      ok: true,
      id: result.id,
      createdAt: result.createdAt,
    });
  });
}
