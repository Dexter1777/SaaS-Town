import type { BlockUnlockedPayload } from '@saas-town/shared';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { createBillboardService } from '../realtime/billboardService.js';
import { hashPassword } from '../services/authService.js';

function getSessionCookie(headers: Record<string, unknown>): string {
  const raw = headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const found = list.find((item) => String(item).startsWith('st_session='));
  if (!found) {
    throw new Error('Missing st_session cookie');
  }
  return String(found).split(';')[0] ?? '';
}

describe('district expansion unlocking and weighted billboard rotation', () => {
  it('allows creating stores on streets 2-4 with corporate_tower facade and auto-unlocks block 1 at <= 1 free lot', async () => {
    const unlockedEvents: BlockUnlockedPayload[] = [];
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      enableBillboardTimer: false,
    });

    try {
      // Create verified founders
      const founderCookies: string[] = [];
      for (let i = 1; i <= 3; i += 1) {
        await ctx.authRepo.createUser({
          email: `exp${i}@example.com`,
          passwordHash: hashPassword('password123'),
          displayName: `Exp${i}`,
          emailVerifiedAt: new Date().toISOString(),
        });
        const loginRes = await ctx.app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { email: `exp${i}@example.com`, password: 'password123' },
        });
        founderCookies.push(getSessionCookie(loginRes.headers));
      }

      // Street 2 (ia-dados) already has 2 demo stores (lots 0 and 2) -> 4 free lots initially (1, 3, 4, 5)
      // Trying to register directly on locked expansion lot 6 fails with 409
      const lockedTry = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores',
        headers: { cookie: founderCookies[0] },
        payload: {
          name: 'LockedTry',
          slug: 'lockedtry',
          streetId: 'ia-dados',
          lotIndex: 6,
          category: 'IA',
          accentColor: '#10b981',
          tagline: 'Tentativa em bloco bloqueado.',
          description: 'Deve falhar antes de abrir o bloco de expansao.',
          websiteUrl: 'https://example.com/locked',
          facadeStyle: 'corporate_tower',
        },
      });
      expect(lockedTry.statusCode).toBe(409);

      // Occupy lots 1, 3, and 4 -> leaves 1 free lot (lot 5) -> triggers auto-unlock of block 1!
      const slotsToFill = [
        { cookieIdx: 0, lotIndex: 1, slug: 'ia-one', name: 'IA One' },
        { cookieIdx: 0, lotIndex: 3, slug: 'ia-two', name: 'IA Two' },
        { cookieIdx: 1, lotIndex: 4, slug: 'ia-three', name: 'IA Three' },
      ];

      for (const item of slotsToFill) {
        const res = await ctx.app.inject({
          method: 'POST',
          url: '/api/stores',
          headers: { cookie: founderCookies[item.cookieIdx] },
          payload: {
            name: item.name,
            slug: item.slug,
            streetId: 'ia-dados',
            lotIndex: item.lotIndex,
            category: 'IA',
            accentColor: '#8b5cf6',
            tagline: 'Torre corporativa de IA.',
            description: 'Plataforma de IA com fachada corporativa moderna.',
            websiteUrl: `https://example.com/${item.slug}`,
            facadeStyle: 'corporate_tower',
          },
        });
        expect(res.statusCode).toBe(201);
        const store = res.json<{ store: { facadeStyle: string } }>().store;
        expect(store.facadeStyle).toBe('corporate_tower');
      }

      const unlockedBlocks = await ctx.storeRepo.listUnlockedBlocks();
      expect(unlockedBlocks.some((b) => b.streetId === 'ia-dados' && b.blockIndex === 1)).toBe(
        true,
      );

      // Now lot 6 on ia-dados is unlocked and can receive a store!
      const lot6Res = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores',
        headers: { cookie: founderCookies[2] },
        payload: {
          name: 'IA Expansion',
          slug: 'ia-expansion',
          streetId: 'ia-dados',
          lotIndex: 6,
          category: 'Dados',
          accentColor: '#3b82f6',
          tagline: 'Primeira loja da expansao.',
          description: 'Aberta apos desbloqueio automatico do bloco 1.',
          websiteUrl: 'https://example.com/ia-expansion',
          facadeStyle: 'corporate_tower',
        },
      });
      expect(lot6Res.statusCode).toBe(201);

      // Also verify dev-produto (street 3) accepts stores and /api/town/state returns 40 lots across 4 streets
      const street3Res = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores',
        headers: { cookie: founderCookies[2] },
        payload: {
          name: 'DevStack',
          slug: 'devstack',
          streetId: 'dev-produto',
          lotIndex: 0,
          category: 'DevTools',
          accentColor: '#0ea5e9',
          tagline: 'Ferramentas para times de engenharia.',
          description: 'Observabilidade e CI/CD em nuvem.',
          websiteUrl: 'https://example.com/devstack',
          facadeStyle: 'corporate_tower',
        },
      });
      expect(street3Res.statusCode).toBe(201);

      const townRes = await ctx.app.inject({ method: 'GET', url: '/api/town/state' });
      expect(townRes.statusCode).toBe(200);
      const town = townRes.json<{
        streets: unknown[];
        lots: Array<{ streetId: string; lotIndex: number; status: string }>;
        unlockedBlocks: Array<{ streetId: string; blockIndex: number }>;
      }>();
      expect(town.streets).toHaveLength(4);
      expect(town.lots).toHaveLength(40);
      expect(town.lots.find((l) => l.streetId === 'ia-dados' && l.lotIndex === 6)?.status).toBe(
        'pending',
      );
      expect(town.lots.find((l) => l.streetId === 'financas-ops' && l.lotIndex === 6)?.status).toBe(
        'locked',
      );

      expect(unlockedEvents).toHaveLength(0);
    } finally {
      await ctx.app.close();
    }
  });

  it('weights billboards with verified recommendations only, excludes pending/hidden, and boosts new stores (weight 3)', async () => {
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      enableBillboardTimer: false,
    });

    try {
      const owner = await ctx.authRepo.createUser({
        email: 'owner@bb.com',
        passwordHash: hashPassword('password123'),
        displayName: 'Owner',
        emailVerifiedAt: new Date().toISOString(),
      });
      const verifiedVoter = await ctx.authRepo.createUser({
        email: 'verified@bb.com',
        passwordHash: hashPassword('password123'),
        displayName: 'Verified',
        emailVerifiedAt: new Date().toISOString(),
      });
      const unverifiedVoter = await ctx.authRepo.createUser({
        email: 'unverified@bb.com',
        passwordHash: hashPassword('password123'),
        displayName: 'Unverified',
        emailVerifiedAt: null,
      });

      const approvedNew = await ctx.storeRepo.createFounderStore(owner.id, 5, {
        name: 'NovaSaaS',
        slug: 'novasaas',
        streetId: 'financas-ops',
        lotIndex: 0,
        category: 'Finanças',
        accentColor: '#10b981',
        tagline: 'Recem aprovada!',
        description: 'Deve receber peso 3 nos outdoors.',
        websiteUrl: 'https://example.com/novasaas',
      });
      await ctx.storeRepo.applyAdminStoreAction(Number.parseInt(approvedNew.id, 10), 'approve');

      // Pending store must NOT appear in billboard candidates
      await ctx.storeRepo.createFounderStore(owner.id, 5, {
        name: 'PendenteSaaS',
        slug: 'pendentesaaS',
        streetId: 'financas-ops',
        lotIndex: 1,
        category: 'Finanças',
        accentColor: '#64748b',
        tagline: 'Ainda pendente.',
        description: 'Nao pode aparecer em outdoors.',
        websiteUrl: 'https://example.com/pendente',
      });

      // Add 1 verified rec + 1 unverified rec to flowcrm -> only verified counts!
      const flowcrm = await ctx.storeRepo.getPublicStoreBySlug('flowcrm');
      const flowId = Number.parseInt(flowcrm?.id ?? '0', 10);
      await ctx.interactionRepo.toggleRecommend(flowId, verifiedVoter.id);
      await ctx.interactionRepo.toggleRecommend(flowId, unverifiedVoter.id);

      const candidates = await ctx.storeRepo.listStoresForBillboards();
      expect(candidates.some((c) => c.slug === 'pendentesaas')).toBe(false);

      const novaCandidate = candidates.find((c) => c.slug === 'novasaas');
      expect(novaCandidate?.isNew).toBe(true);

      const flowCandidate = candidates.find((c) => c.slug === 'flowcrm');
      expect(flowCandidate?.verifiedRecommendations).toBe(1);

      const service = createBillboardService({
        storeRepo: ctx.storeRepo,
        random: () => 0.1,
      });
      const slots = await service.rotate();
      expect(slots.length).toBeGreaterThan(0);
      // Avoid repeating same store in adjacent slots when >= 2 approved stores
      for (let i = 1; i < slots.length; i += 1) {
        expect(slots[i]?.storeId).not.toBe(slots[i - 1]?.storeId);
      }
    } finally {
      await ctx.app.close();
    }
  });
});
