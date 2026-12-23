import type {
  CouponClaimResponse,
  FounderStoreRecord,
  PublicStoreQuestion,
  StoreDashboardResponse,
} from '@saas-town/shared';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { hashPassword } from '../services/authService.js';
import type { EmailService } from '../services/emailService.js';

function getSessionCookie(headers: Record<string, unknown>): string {
  const raw = headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const found = list.find((item) => String(item).startsWith('st_session='));
  if (!found) {
    throw new Error('Missing st_session cookie');
  }
  return String(found).split(';')[0] ?? '';
}

describe('store interactions, private leads/coupons security, and analytics metrics', () => {
  it('blocks leads/coupons on demo store, keeps leads & coupon_code private on real stores, emails founder, dedups analytics, and computes visitToLeadRate', async () => {
    const leadEmails: Array<{ to: string; storeName: string; contactEmail: string | null }> = [];
    const emailSpy: EmailService = {
      async sendVerificationEmail() {},
      async sendPasswordResetEmail() {},
      async sendNewLeadEmail(payload) {
        leadEmails.push({
          to: payload.to,
          storeName: payload.storeName,
          contactEmail: payload.contactEmail,
        });
      },
      async sendStoreDecisionEmail() {},
      async sendCommunityNotificationEmail() {},
    };

    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      emailService: emailSpy,
      features: {
        coupons: true,
        privateLeads: true,
        streetVoice: false,
        conversionMetrics: true,
      },
    });

    try {
      // Create founder, visitor, and admin users
      const founder = await ctx.authRepo.createUser({
        email: 'founder@saas.com',
        passwordHash: hashPassword('password123'),
        displayName: 'Founder',
        emailVerifiedAt: new Date().toISOString(),
      });
      await ctx.authRepo.createUser({
        email: 'visitor@buyer.com',
        passwordHash: hashPassword('password123'),
        displayName: 'Comprador',
        emailVerifiedAt: new Date().toISOString(),
      });

      const founderLogin = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'founder@saas.com', password: 'password123' },
      });
      const founderCookie = getSessionCookie(founderLogin.headers);

      const visitorLogin = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'visitor@buyer.com', password: 'password123' },
      });
      const visitorCookie = getSessionCookie(visitorLogin.headers);

      // 1. Demo store (flowcrm) blocks lead & coupon claim
      const demoLeadRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores/flowcrm/questions',
        headers: { cookie: visitorCookie },
        payload: { kind: 'lead', message: 'Quero comprar!', shareEmail: true },
      });
      expect(demoLeadRes.statusCode).toBe(403);

      const demoCouponRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores/flowcrm/coupon/claim',
        headers: { cookie: visitorCookie },
      });
      expect(demoCouponRes.statusCode).toBe(403);

      // 2. Create & approve real store with couponCode
      const created = await ctx.storeRepo.createFounderStore(founder.id, 2, {
        name: 'RealSaaS',
        slug: 'realsaas',
        streetId: 'vendas-marketing',
        lotIndex: 4,
        category: 'Vendas',
        accentColor: '#10b981',
        tagline: 'Automacao real de vendas.',
        description: 'Produto real com cupom exclusivo para membros.',
        websiteUrl: 'https://example.com/realsaas',
        couponCode: 'SEGREDO25',
        couponDescription: '25% OFF no primeiro mes.',
      });
      await ctx.storeRepo.applyAdminStoreAction(Number.parseInt(created.id, 10), 'approve');

      // 3. couponCode must NEVER leak in public /api/stores or /api/stores/:slug
      const listRes = await ctx.app.inject({ method: 'GET', url: '/api/stores' });
      expect(listRes.body).not.toContain('SEGREDO25');
      expect(listRes.body).not.toContain('couponCode');
      expect(listRes.body).not.toContain('coupon_code');

      const detailRes = await ctx.app.inject({ method: 'GET', url: '/api/stores/realsaas' });
      expect(detailRes.body).not.toContain('SEGREDO25');
      expect(detailRes.body).not.toContain('couponCode');

      // 4. couponCode IS returned only on authenticated claim
      const anonClaim = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${created.id}/coupon/claim`,
      });
      expect(anonClaim.statusCode).toBe(401);

      const claimRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${created.id}/coupon/claim`,
        headers: { cookie: visitorCookie },
      });
      expect(claimRes.statusCode).toBe(200);
      expect(claimRes.json<CouponClaimResponse>().couponCode).toBe('SEGREDO25');

      // 5. Public question answered shows up; private lead emails founder and NEVER appears publicly
      const qRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${created.id}/questions`,
        headers: { cookie: visitorCookie },
        payload: { kind: 'question', message: 'Tem integracao com Slack?' },
      });
      expect(qRes.statusCode).toBe(201);
      const qId = qRes.json<{ item: { id: string } }>().item.id;

      await ctx.app.inject({
        method: 'PATCH',
        url: `/api/questions/${qId}/answer`,
        headers: { cookie: founderCookie },
        payload: { answer: 'Sim, nativamente!' },
      });

      const leadWithoutConsent = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${created.id}/questions`,
        headers: { cookie: visitorCookie },
        payload: { kind: 'lead', message: 'Quero demo privada', shareEmail: false },
      });
      expect(leadWithoutConsent.statusCode).toBe(400);

      const leadRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${created.id}/questions`,
        headers: { cookie: visitorCookie },
        payload: { kind: 'lead', message: 'Quero demo privada', shareEmail: true },
      });
      expect(leadRes.statusCode).toBe(201);
      expect(leadEmails).toHaveLength(1);
      expect(leadEmails[0]?.to).toBe('founder@saas.com');
      expect(leadEmails[0]?.contactEmail).toBe('visitor@buyer.com');

      const pubQuestionsRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/stores/${created.id}/questions`,
      });
      expect(pubQuestionsRes.statusCode).toBe(200);
      const pubQuestions = pubQuestionsRes.json<{ questions: PublicStoreQuestion[] }>().questions;
      expect(pubQuestions).toHaveLength(1);
      expect(pubQuestions[0]?.message).toBe('Tem integracao com Slack?');
      expect(pubQuestionsRes.body).not.toContain('Quero demo privada');
      expect(pubQuestionsRes.body).not.toContain('visitor@buyer.com');

      // 6. Recommend & favorite + analytics deduplication (2 visits in < 10 min count as 1)
      await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${created.id}/recommend`,
        headers: { cookie: visitorCookie },
      });

      const guest1Res = await ctx.app.inject({ method: 'GET', url: '/api/session/guest' });
      const guest1Cookie = String(guest1Res.headers['set-cookie']).split(';')[0] ?? '';
      const guest2Res = await ctx.app.inject({ method: 'GET', url: '/api/session/guest' });
      const guest2Cookie = String(guest2Res.headers['set-cookie']).split(';')[0] ?? '';

      const visit1 = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${created.id}/analytics`,
        headers: { cookie: guest1Cookie },
        payload: { eventType: 'visit', actorKey: 'spoofed-a' },
      });
      const visit2 = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${created.id}/analytics`,
        headers: { cookie: guest1Cookie },
        payload: { eventType: 'visit', actorKey: 'spoofed-b' },
      });
      expect(visit1.json<{ recorded: boolean }>().recorded).toBe(true);
      expect(visit2.json<{ recorded: boolean }>().recorded).toBe(false);

      // Add a second distinct visitor so visits=2, leads=1 -> visitToLeadRate=50
      await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${created.id}/analytics`,
        headers: { cookie: guest2Cookie },
        payload: { eventType: 'visit', actorKey: 'spoofed-a' },
      });

      // Non-owner cannot read dashboard
      const forbiddenDash = await ctx.app.inject({
        method: 'GET',
        url: `/api/stores/${created.id}/dashboard`,
        headers: { cookie: visitorCookie },
      });
      expect(forbiddenDash.statusCode).toBe(403);

      // Owner dashboard verifies exact metrics
      const dashRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/stores/${created.id}/dashboard`,
        headers: { cookie: founderCookie },
      });
      expect(dashRes.statusCode).toBe(200);
      const dash = dashRes.json<StoreDashboardResponse>();
      expect((dash.store as FounderStoreRecord).slug).toBe('realsaas');
      expect(dash.periods.total.visits).toBe(2);
      expect(dash.periods.total.leads).toBe(1);
      expect(dash.periods.total.couponClaims).toBe(1);
      expect(dash.periods.total.recommendations).toBe(1);
      expect(dash.periods.total.visitToLeadRate).toBe(50);
      expect(dash.periods['7d'].visits).toBe(2);
      expect(dash.periods['30d'].visits).toBe(2);
    } finally {
      await ctx.app.close();
    }
  });
});
