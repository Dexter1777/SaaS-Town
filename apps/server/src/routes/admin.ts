import type {
  BlockUnlockedPayload,
  ModerationKickedPayload,
  PublicStoreDetail,
  StoreRemovedPayload,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthRepository } from '../db/authRepository.js';
import type { GuestbookRepository } from '../db/guestbookRepository.js';
import type { InteractionRepository } from '../db/interactionRepository.js';
import type { PlazaRepository } from '../db/plazaRepository.js';
import type { SafetyRepository } from '../db/safetyRepository.js';
import type { StoreRepository } from '../db/storeRepository.js';
import { requireAdmin } from '../middleware/auth.js';
import type { EmailService } from '../services/emailService.js';

const idParamsSchema = z.object({
  id: z.string().trim().min(1).max(80),
});

const adminStoreActionSchema = z.object({
  action: z.enum(['approve', 'reject', 'reject_pending_changes', 'hide', 'deactivate']),
  reason: z.string().trim().max(500).optional(),
});

const adminReportUpdateSchema = z.object({
  status: z.enum(['hidden', 'dismissed']).optional(),
  action: z.enum(['hide', 'dismiss', 'kick', 'suspend']).optional(),
  targetActorKey: z.string().trim().min(1).max(128).optional(),
  reason: z.string().trim().max(500).optional(),
  durationMinutes: z
    .number()
    .int()
    .min(1)
    .max(60 * 24 * 365)
    .optional(),
});

const adminModerateSchema = z
  .object({
    targetActorKey: z.string().trim().min(1).max(128).optional(),
    targetUserId: z.string().trim().min(1).max(128).optional(),
    action: z.enum(['kick', 'suspend']),
    reason: z.string().trim().min(3).max(500),
    durationMinutes: z
      .number()
      .int()
      .min(1)
      .max(60 * 24 * 365)
      .optional(),
  })
  .refine((data) => Boolean(data.targetActorKey || data.targetUserId), {
    message: 'Informe targetActorKey ou targetUserId.',
  });

const adminUserUpdateSchema = z.object({
  status: z.enum(['active', 'suspended']).optional(),
  maxStoresLimit: z.number().int().min(0).max(20).optional(),
  isHost: z.boolean().optional(),
  reason: z.string().trim().max(500).optional(),
  durationMinutes: z
    .number()
    .int()
    .min(1)
    .max(60 * 24 * 365)
    .optional(),
});

export interface AdminRoutesOptions {
  authRepo: AuthRepository;
  storeRepo: StoreRepository;
  safetyRepo: SafetyRepository;
  interactionRepo: InteractionRepository;
  plazaRepo?: PlazaRepository;
  guestbookRepo?: GuestbookRepository;
  emailService?: EmailService;
  getActorIpHash?: (actorKey: string) => string | null;
  onModerateActor?: (actorKey: string, payload: ModerationKickedPayload) => number;
  onUserProfileUpdated?: (userId: string) => Promise<void> | void;
  onStoreCreated?: (store: PublicStoreDetail) => void;
  onStoreUpdated?: (store: PublicStoreDetail) => void;
  onStoreRemoved?: (payload: StoreRemovedPayload) => void;
  onBlockUnlocked?: (payload: BlockUnlockedPayload) => void;
  onStoresChanged?: () => void;
}

function computeExpiresAt(durationMinutes: number | undefined): string | null {
  if (!durationMinutes || !Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    return null;
  }
  return new Date(Date.now() + durationMinutes * 60_000).toISOString();
}

export function registerAdminRoutes(app: FastifyInstance, options: AdminRoutesOptions): void {
  const {
    authRepo,
    storeRepo,
    safetyRepo,
    interactionRepo,
    plazaRepo,
    guestbookRepo,
    emailService,
    getActorIpHash,
    onModerateActor,
    onUserProfileUpdated,
    onStoreCreated,
    onStoreUpdated,
    onStoreRemoved,
    onBlockUnlocked,
    onStoresChanged,
  } = options;

  app.get('/api/admin/stores', async (request, reply) => {
    const admin = await requireAdmin(request, reply, authRepo);
    if (!admin) {
      return;
    }
    const stores = await storeRepo.listAdminStores();
    return { stores };
  });

  app.patch('/api/admin/stores/:id', async (request, reply) => {
    const admin = await requireAdmin(request, reply, authRepo);
    if (!admin) {
      return;
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const parsed = adminStoreActionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Acao administrativa invalida.' });
    }

    if (parsed.data.action === 'reject' && (!parsed.data.reason || parsed.data.reason.length < 3)) {
      return reply.code(400).send({
        error: 'Informe o motivo da rejeicao (minimo 3 caracteres).',
      });
    }

    const existing = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (!existing) {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    const result = await storeRepo.applyAdminStoreAction(
      Number.parseInt(existing.id, 10),
      parsed.data.action,
    );
    if (!result) {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    if (result.event === 'created' && result.publicStore) {
      onStoreCreated?.(result.publicStore);
      const expansion = await storeRepo.checkAndUnlockExpansionBlock(result.store.streetId);
      if (expansion.unlocked && expansion.block && onBlockUnlocked) {
        onBlockUnlocked({
          streetId: expansion.block.streetId,
          blockIndex: expansion.block.blockIndex,
          unlockedAt: expansion.block.unlockedAt,
          newLotIndices: expansion.newLotIndices,
        });
      }
      onStoresChanged?.();
    } else if (result.event === 'updated' && result.publicStore) {
      onStoreUpdated?.(result.publicStore);
      onStoresChanged?.();
    } else if (result.event === 'removed') {
      onStoreRemoved?.({
        slug: result.store.slug,
        streetId: result.store.streetId,
        lotIndex: result.store.lotIndex,
      });
      onStoresChanged?.();
    }

    if (
      emailService &&
      result.store.ownerId &&
      (parsed.data.action === 'approve' || parsed.data.action === 'reject')
    ) {
      const owner = await authRepo.findUserById(result.store.ownerId);
      if (owner) {
        await emailService.sendStoreDecisionEmail({
          to: owner.email,
          ownerName: owner.displayName,
          storeName: result.store.name,
          decision: parsed.data.action === 'approve' ? 'approved' : 'rejected',
          reason: parsed.data.reason,
        });
      }
    }

    return { store: result.store };
  });

  app.get('/api/admin/reports', async (request, reply) => {
    const admin = await requireAdmin(request, reply, authRepo);
    if (!admin) {
      return;
    }

    const rows = await safetyRepo.listReports();
    const reports = rows.map((row) => ({
      ...row,
      status: (row.status === 'hidden' || row.status === 'dismissed' ? row.status : 'open') as
        | 'open'
        | 'hidden'
        | 'dismissed',
    }));
    return { reports };
  });

  app.patch('/api/admin/reports/:id', async (request, reply) => {
    const admin = await requireAdmin(request, reply, authRepo);
    if (!admin) {
      return;
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de denuncia invalido.' });
    }

    const parsed = adminReportUpdateSchema.safeParse(request.body);
    if (!parsed.success || (!parsed.data.status && !parsed.data.action)) {
      return reply.code(400).send({ error: 'Acao ou status de denuncia invalido.' });
    }

    const existingReport = await safetyRepo.getReportById(params.data.id);
    if (!existingReport) {
      return reply.code(404).send({ error: 'Denuncia nao encontrada.' });
    }

    const action = parsed.data.action ?? (parsed.data.status === 'dismissed' ? 'dismiss' : 'hide');

    if (action === 'kick' || action === 'suspend') {
      const reason = parsed.data.reason?.trim() ?? '';
      if (reason.length < 3) {
        return reply.code(400).send({
          error: 'Informe o motivo da moderacao (minimo 3 caracteres).',
        });
      }

      const targetActorKey =
        existingReport.targetActorKey ??
        (existingReport.targetType === 'user'
          ? existingReport.targetId
          : existingReport.targetType === 'voice_call'
            ? parsed.data.targetActorKey?.trim() || null
            : null);
      if (!targetActorKey) {
        return reply.code(400).send({
          error: 'Nao foi possivel identificar o autor desta denuncia para aplicar sancao.',
        });
      }

      const expiresAt = action === 'suspend' ? computeExpiresAt(parsed.data.durationMinutes) : null;
      const targetUser = await authRepo.findUserById(targetActorKey);
      if (action === 'suspend' && targetUser) {
        await authRepo.updateAdminUser(targetUser.id, { status: 'suspended' });
      }

      await safetyRepo.createSanction({
        targetActorKey,
        targetUserId: targetUser?.id ?? null,
        ipHash: getActorIpHash?.(targetActorKey) ?? null,
        action,
        reason,
        expiresAt,
        createdBy: admin.id,
      });

      onModerateActor?.(targetActorKey, { action, reason, expiresAt });

      const report = await safetyRepo.updateReportResolution(params.data.id, {
        status: 'hidden',
        resolutionAction: action,
      });
      return { report };
    }

    const nextStatus = action === 'dismiss' ? 'dismissed' : 'hidden';
    const report = await safetyRepo.updateReportResolution(params.data.id, {
      status: nextStatus,
      resolutionAction: action,
    });
    if (!report) {
      return reply.code(404).send({ error: 'Denuncia nao encontrada.' });
    }

    if (nextStatus === 'hidden') {
      if (report.targetType === 'store') {
        const targetStore = await storeRepo.findStoreByIdOrSlug(report.targetId);
        if (targetStore) {
          const hidden = await storeRepo.applyAdminStoreAction(
            Number.parseInt(targetStore.id, 10),
            'hide',
          );
          if (hidden?.event === 'removed') {
            onStoreRemoved?.({
              slug: hidden.store.slug,
              streetId: hidden.store.streetId,
              lotIndex: hidden.store.lotIndex,
            });
          }
        }
      } else if (report.targetType === 'plaza_request') {
        await plazaRepo?.hideRequest(report.targetId);
      } else if (report.targetType === 'plaza_reply') {
        await plazaRepo?.hideReply(report.targetId);
      } else if (report.targetType === 'guestbook_entry') {
        await guestbookRepo?.setEntryHidden(report.targetId, true);
      } else {
        await interactionRepo.answerOrModerateItem(report.targetId, { isHidden: true });
      }
    }

    return { report };
  });

  app.post('/api/admin/moderate', async (request, reply) => {
    const admin = await requireAdmin(request, reply, authRepo);
    if (!admin) {
      return;
    }

    const parsed = adminModerateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Dados de moderacao invalidos. Informe alvo, acao e motivo (min. 3 caracteres).',
      });
    }

    const targetActorKey = parsed.data.targetActorKey ?? parsed.data.targetUserId ?? '';
    const targetUserId = parsed.data.targetUserId ?? null;
    const resolvedUser = await authRepo.findUserById(targetUserId ?? targetActorKey);
    const expiresAt =
      parsed.data.action === 'suspend' ? computeExpiresAt(parsed.data.durationMinutes) : null;

    if (parsed.data.action === 'suspend' && resolvedUser) {
      await authRepo.updateAdminUser(resolvedUser.id, { status: 'suspended' });
    }

    const sanction = await safetyRepo.createSanction({
      targetActorKey,
      targetUserId: resolvedUser?.id ?? targetUserId,
      ipHash: getActorIpHash?.(targetActorKey) ?? null,
      action: parsed.data.action,
      reason: parsed.data.reason,
      expiresAt,
      createdBy: admin.id,
    });

    const disconnectedKeys = new Set<string>([targetActorKey]);
    if (resolvedUser?.id) {
      disconnectedKeys.add(resolvedUser.id);
    }
    let disconnectedCount = 0;
    for (const key of disconnectedKeys) {
      disconnectedCount +=
        onModerateActor?.(key, {
          action: parsed.data.action,
          reason: parsed.data.reason,
          expiresAt,
        }) ?? 0;
    }

    return reply.code(201).send({
      ok: true,
      sanction,
      disconnectedCount,
    });
  });

  app.get('/api/admin/users', async (request, reply) => {
    const admin = await requireAdmin(request, reply, authRepo);
    if (!admin) {
      return;
    }

    const users = await authRepo.listAdminUsers();
    return { users };
  });

  app.patch('/api/admin/users/:id', async (request, reply) => {
    const admin = await requireAdmin(request, reply, authRepo);
    if (!admin) {
      return;
    }

    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de usuario invalido.' });
    }

    const parsed = adminUserUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Dados de usuario invalidos.' });
    }

    const user = await authRepo.updateAdminUser(params.data.id, {
      status: parsed.data.status,
      maxStoresLimit: parsed.data.maxStoresLimit,
      isHost: parsed.data.isHost,
    });
    if (!user) {
      return reply.code(404).send({ error: 'Usuario nao encontrado.' });
    }

    if (parsed.data.isHost !== undefined) {
      await onUserProfileUpdated?.(user.id);
    }

    if (parsed.data.status === 'suspended') {
      const reason = parsed.data.reason?.trim() || 'Conta suspensa pela administracao.';
      const expiresAt = computeExpiresAt(parsed.data.durationMinutes);
      await safetyRepo.createSanction({
        targetActorKey: user.id,
        targetUserId: user.id,
        ipHash: getActorIpHash?.(user.id) ?? null,
        action: 'suspend',
        reason,
        expiresAt,
        createdBy: admin.id,
      });
      onModerateActor?.(user.id, { action: 'suspend', reason, expiresAt });
    }

    return { user };
  });
}
