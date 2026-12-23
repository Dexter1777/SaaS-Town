import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALL_STREETS,
  type BlockUnlockedPayload,
  isSafeHttpUrl,
  LOGO_MAX_BYTES,
  MAX_LOTS_PER_STREET,
  PRODUCT_STAGES,
  type PublicStoreDetail,
  SLUG_REGEX,
  STORE_HIGHLIGHTS_MAX_COUNT,
  STORE_NAME_MAX_LENGTH,
  STORE_OUTDOOR_MAX_LENGTH,
  STORE_PRESENTATION_LONG_MAX,
  STORE_PRESENTATION_PARTNERSHIP_MAX,
  STORE_TAGLINE_MAX_LENGTH,
  type StoreRemovedPayload,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthRepository } from '../db/authRepository.js';
import { StoreConstraintError, type StoreRepository } from '../db/storeRepository.js';
import { requireAuth, requireVerifiedAuth } from '../middleware/auth.js';
import { getLogosDir, LogoValidationError, processAndSaveLogo } from '../services/logoService.js';

const safeUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((val) => isSafeHttpUrl(val), { message: 'URL deve comecar com http:// ou https://' });

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Cor invalida (use formato #RRGGBB).');

const VALID_STREET_IDS = new Set<string>(ALL_STREETS.map((s) => s.id));

const createStoreSchema = z.object({
  name: z.string().trim().min(2).max(STORE_NAME_MAX_LENGTH),
  slug: z.string().trim().toLowerCase().min(2).max(60).regex(SLUG_REGEX),
  streetId: z
    .string()
    .trim()
    .refine((val) => VALID_STREET_IDS.has(val), { message: 'Rua invalida.' }),
  lotIndex: z
    .number()
    .int()
    .min(0)
    .max(MAX_LOTS_PER_STREET - 1),
  category: z.string().trim().min(2).max(40),
  accentColor: hexColorSchema,
  tagline: z.string().trim().min(4).max(STORE_TAGLINE_MAX_LENGTH),
  description: z.string().trim().min(8).max(1200),
  highlights: z.array(z.string().trim().min(1).max(120)).max(STORE_HIGHLIGHTS_MAX_COUNT).optional(),
  websiteUrl: safeUrlSchema,
  demoUrl: safeUrlSchema.nullable().optional(),
  outdoorTagline: z.string().trim().max(STORE_OUTDOOR_MAX_LENGTH).nullable().optional(),
  couponCode: z.string().trim().max(64).nullable().optional(),
  couponDescription: z.string().trim().max(240).nullable().optional(),
  profileTags: z.array(z.string().trim().min(1).max(32)).max(5).optional(),
  facadeStyle: z.enum(['brick', 'corporate_tower']).optional(),
  productStage: z.enum(PRODUCT_STAGES).nullable().optional(),
  whatILearned: z.string().trim().max(STORE_PRESENTATION_LONG_MAX).nullable().optional(),
  whereImStuck: z.string().trim().max(STORE_PRESENTATION_LONG_MAX).nullable().optional(),
  partnershipOffer: z.string().trim().max(STORE_PRESENTATION_PARTNERSHIP_MAX).nullable().optional(),
  partnershipSeek: z.string().trim().max(STORE_PRESENTATION_PARTNERSHIP_MAX).nullable().optional(),
});

const updateStoreSchema = z.object({
  name: z.string().trim().min(2).max(STORE_NAME_MAX_LENGTH).optional(),
  category: z.string().trim().min(2).max(40).optional(),
  accentColor: hexColorSchema.optional(),
  tagline: z.string().trim().min(4).max(STORE_TAGLINE_MAX_LENGTH).optional(),
  description: z.string().trim().min(8).max(1200).optional(),
  highlights: z.array(z.string().trim().min(1).max(120)).max(STORE_HIGHLIGHTS_MAX_COUNT).optional(),
  websiteUrl: safeUrlSchema.optional(),
  demoUrl: safeUrlSchema.nullable().optional(),
  outdoorTagline: z.string().trim().max(STORE_OUTDOOR_MAX_LENGTH).nullable().optional(),
  couponCode: z.string().trim().max(64).nullable().optional(),
  couponDescription: z.string().trim().max(240).nullable().optional(),
  profileTags: z.array(z.string().trim().min(1).max(32)).max(5).optional(),
  facadeStyle: z.enum(['brick', 'corporate_tower']).optional(),
  productStage: z.enum(PRODUCT_STAGES).nullable().optional(),
  whatILearned: z.string().trim().max(STORE_PRESENTATION_LONG_MAX).nullable().optional(),
  whereImStuck: z.string().trim().max(STORE_PRESENTATION_LONG_MAX).nullable().optional(),
  partnershipOffer: z.string().trim().max(STORE_PRESENTATION_PARTNERSHIP_MAX).nullable().optional(),
  partnershipSeek: z.string().trim().max(STORE_PRESENTATION_PARTNERSHIP_MAX).nullable().optional(),
});

const storeIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(80),
});

const logoFilenameParamsSchema = z.object({
  filename: z.string().regex(/^[a-f0-9-]+\.webp$/i),
});

export interface FounderRoutesOptions {
  authRepo: AuthRepository;
  storeRepo: StoreRepository;
  uploadsDir: string;
  onStoreUpdated?: (store: PublicStoreDetail) => void;
  onStoreRemoved?: (payload: StoreRemovedPayload) => void;
  onBlockUnlocked?: (payload: BlockUnlockedPayload) => void;
}

export function registerFounderRoutes(app: FastifyInstance, options: FounderRoutesOptions): void {
  const { authRepo, storeRepo, uploadsDir, onStoreUpdated, onStoreRemoved, onBlockUnlocked } =
    options;

  app.get('/api/founder/stores', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const stores = await storeRepo.listFounderStores(user.id);
    return { stores };
  });

  app.post('/api/stores', async (request, reply) => {
    const user = await requireVerifiedAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const parsed = createStoreSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Dados invalidos para cadastro da loja.',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const internalUser = await authRepo.findUserById(user.id);
    const limit = internalUser?.maxStoresLimit ?? 2;

    try {
      const store = await storeRepo.createFounderStore(user.id, limit, parsed.data);
      const expansion = await storeRepo.checkAndUnlockExpansionBlock(store.streetId);
      if (expansion.unlocked && expansion.block && onBlockUnlocked) {
        onBlockUnlocked({
          streetId: expansion.block.streetId,
          blockIndex: expansion.block.blockIndex,
          unlockedAt: expansion.block.unlockedAt,
          newLotIndices: expansion.newLotIndices,
        });
      }
      return reply.code(201).send({ store });
    } catch (error) {
      if (error instanceof StoreConstraintError) {
        return reply.code(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.patch('/api/stores/:id', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const params = storeIdParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const body = updateStoreSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({
        error: 'Dados de atualizacao invalidos.',
        details: body.error.flatten().fieldErrors,
      });
    }

    const existing = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (!existing) {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    try {
      const numericId = Number.parseInt(existing.id, 10);
      const result = await storeRepo.updateFounderStore(numericId, user.id, body.data);

      if (result.liveChanged && onStoreUpdated) {
        const publicStore = await storeRepo.getPublicStoreById(numericId);
        if (publicStore) {
          onStoreUpdated(publicStore);
        }
      }

      return {
        store: result.store,
        pendingReview: result.pendingReview,
      };
    } catch (error) {
      if (error instanceof StoreConstraintError) {
        return reply.code(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.delete('/api/stores/:id', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const params = storeIdParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const existing = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (!existing) {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    try {
      const removed = await storeRepo.deactivateStore(Number.parseInt(existing.id, 10), user.id);
      if (!removed) {
        return reply.code(404).send({ error: 'Loja nao encontrada.' });
      }
      onStoreRemoved?.(removed);
      return { ok: true };
    } catch (error) {
      if (error instanceof StoreConstraintError) {
        return reply.code(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.post('/api/stores/:id/logo', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const params = storeIdParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ error: 'ID de loja invalido.' });
    }

    const existing = await storeRepo.findStoreByIdOrSlug(params.data.id);
    if (!existing) {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }
    if (existing.ownerId !== user.id) {
      return reply.code(403).send({ error: 'Voce nao tem permissao para alterar este logo.' });
    }
    if (existing.status === 'inactive') {
      return reply.code(400).send({ error: 'Loja inativa nao pode receber logo.' });
    }

    let filePart: Awaited<ReturnType<typeof request.file>>;
    try {
      filePart = await request.file();
    } catch {
      return reply.code(400).send({ error: 'Envio multipart invalido.' });
    }

    if (!filePart) {
      return reply.code(400).send({ error: 'Nenhum arquivo enviado.' });
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of filePart.file) {
      totalBytes += chunk.length;
      if (totalBytes > LOGO_MAX_BYTES) {
        return reply.code(400).send({ error: 'Logo excede o limite de 512 KB.' });
      }
      chunks.push(chunk as Buffer);
    }

    const buffer = Buffer.concat(chunks);

    try {
      const saved = await processAndSaveLogo(buffer, uploadsDir);
      const updated = await storeRepo.setStoreLogo(
        Number.parseInt(existing.id, 10),
        user.id,
        saved.logoUrl,
      );

      return {
        store: updated.store,
        logoUrl: saved.logoUrl,
        pendingReview: updated.pendingReview,
      };
    } catch (error) {
      if (error instanceof LogoValidationError || error instanceof StoreConstraintError) {
        return reply.code(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.get('/uploads/logos/:filename', async (request, reply) => {
    const params = logoFilenameParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(404).send({ error: 'Arquivo nao encontrado.' });
    }

    const filePath = join(getLogosDir(uploadsDir), params.data.filename);
    if (!existsSync(filePath)) {
      return reply.code(404).send({ error: 'Arquivo nao encontrado.' });
    }

    const data = readFileSync(filePath);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Content-Security-Policy', "default-src 'none'");
    reply.header('Cache-Control', 'public, max-age=86400');
    return reply.type('image/webp').send(data);
  });
}
