import type { OfficePresencePayload } from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { StoreRepository } from '../db/storeRepository.js';

const slugParamsSchema = z.object({
  slug: z.string().trim().min(1).max(80),
});

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BadgeRoutesOptions {
  storeRepo: StoreRepository;
  getOfficePresence: (storeSlug: string) => OfficePresencePayload | undefined;
}

export function registerBadgeRoutes(app: FastifyInstance, options: BadgeRoutesOptions): void {
  const { storeRepo, getOfficePresence } = options;

  app.get('/embed/badge/:slug', async (request, reply) => {
    const parsed = slugParamsSchema.safeParse(request.params);
    if (!parsed.success) {
      return reply.code(400).send('Invalid slug');
    }

    const store = await storeRepo.getPublicStoreBySlug(parsed.data.slug);
    if (!store) {
      return reply.code(404).send('Store not found');
    }

    const presence = getOfficePresence(store.slug);
    const isOnline = presence?.ownerOnline === true;
    const statusText = isOnline ? 'Escritório online' : 'Loja aberta 24/7';
    const dotColor = isOnline ? '#10b981' : '#60a5fa';
    const safeName = escapeXml(store.name);
    const safeStatus = escapeXml(statusText);
    const width = Math.max(220, Math.min(360, 148 + store.name.length * 7));

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="40" viewBox="0 0 ${width} 40" role="img" aria-label="${safeName} — ${safeStatus}">
  <rect x="0.5" y="0.5" width="${width - 1}" height="39" rx="8" fill="#1e2430" stroke="#3b475c" />
  <circle cx="18" cy="20" r="5" fill="${dotColor}" />
  <text x="32" y="17" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" fill="#f8fafc">${safeName}</text>
  <text x="32" y="30" font-family="system-ui, -apple-system, sans-serif" font-size="10" fill="${isOnline ? '#6ee7b7' : '#cbd5e1'}">${safeStatus} · SaaS Town</text>
</svg>`;

    reply.header('Cache-Control', 'public, max-age=15');
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.code(200).type('image/svg+xml; charset=utf-8').send(svg);
  });
}
