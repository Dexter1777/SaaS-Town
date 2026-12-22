import type {
  BlockUnlockedPayload,
  PublicStoreDetail,
  StoreRemovedPayload,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthRepository } from '../db/authRepository.js';
import type { InteractionRepository } from '../db/interactionRepository.js';
import type { PlazaRepository } from '../db/plazaRepository.js';
import type { SafetyRepository } from '../db/safetyRepository.js';
import type { StoreRepository } from '../db/storeRepository.js';
import { requireAdmin } from '../middleware/auth.js';

const idParamsSchema = z.object({
  id: z.string().trim().min(1).max(80),
});

const adminStoreActionSchema = z.object({
  action: z.enum(['approve', 'reject_pending_changes', 'hide', 'deactivate']),
});

const adminReportUpdateSchema = z.object({
  status: z.enum(['hidden', 'dismissed']),
});

const adminUserUpdateSchema = z.object({
  status: z.enum(['active', 'suspended']).optional(),
  maxStoresLimit: z.number().int().min(0).max(20).optional(),
});

export interface AdminRoutesOptions {
  authRepo: AuthRepository;
  storeRepo: StoreRepository;
  safetyRepo: SafetyRepository;
  interactionRepo: InteractionRepository;
  plazaRepo?: PlazaRepository;
  onStoreCreated?: (store: PublicStoreDetail) => void;
  onStoreUpdated?: (store: PublicStoreDetail) => void;
  onStoreRemoved?: (payload: StoreRemovedPayload) => void;
  onBlockUnlocked?: (payload: BlockUnlockedPayload) => void;
  onStoresChanged?: () => void;
}

export function registerAdminRoutes(app: FastifyInstance, options: AdminRoutesOptions): void {
  const {
    authRepo,
    storeRepo,
    safetyRepo,
    interactionRepo,
    plazaRepo,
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
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Status de denuncia invalido.' });
    }

    const report = await safetyRepo.updateReportStatus(params.data.id, parsed.data.status);
    if (!report) {
      return reply.code(404).send({ error: 'Denuncia nao encontrada.' });
    }

    if (parsed.data.status === 'hidden') {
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
      } else {
        await interactionRepo.answerOrModerateItem(report.targetId, { isHidden: true });
      }
    }

    return { report };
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

    const user = await authRepo.updateAdminUser(params.data.id, parsed.data);
    if (!user) {
      return reply.code(404).send({ error: 'Usuario nao encontrado.' });
    }

    return { user };
  });
}
