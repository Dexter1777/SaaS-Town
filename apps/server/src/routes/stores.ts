import {
  type ActiveBillboardSlot,
  DEFAULT_FEATURE_FLAGS,
  type DistrictId,
  type FeatureFlags,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { StoreRepository } from '../db/storeRepository.js';

const storesQuerySchema = z.object({
  q: z.string().max(120).optional(),
  streetId: z.string().max(64).optional(),
});

const storeSlugParamsSchema = z.object({
  slug: z.string().trim().min(1).max(80),
});

export interface StoresRoutesOptions {
  features?: FeatureFlags;
  getBillboards?: () => ActiveBillboardSlot[];
  getDistrictOnlineCounts?: () => Record<DistrictId, number>;
}

export function registerStoresRoutes(
  app: FastifyInstance,
  storeRepo: StoreRepository,
  options: StoresRoutesOptions = {},
): void {
  const features = options.features ?? DEFAULT_FEATURE_FLAGS;

  app.get('/api/features', async () => {
    return { features };
  });

  app.get('/api/town/state', async () => {
    return storeRepo.getTownState({
      billboards: options.getBillboards?.(),
      districtOnlineCounts: options.getDistrictOnlineCounts?.(),
      features,
    });
  });

  app.get('/api/stores', async (request, reply) => {
    const parsed = storesQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Parametros de busca invalidos.' });
    }

    const stores = await storeRepo.listPublicStores({
      q: parsed.data.q,
      streetId: parsed.data.streetId,
    });

    return { stores };
  });

  app.get('/api/stores/:slug', async (request, reply) => {
    const parsed = storeSlugParamsSchema.safeParse(request.params);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Slug de loja invalido.' });
    }

    const store = await storeRepo.getPublicStoreBySlug(parsed.data.slug);
    if (!store) {
      return reply.code(404).send({ error: 'Loja nao encontrada.' });
    }

    return store;
  });
}
