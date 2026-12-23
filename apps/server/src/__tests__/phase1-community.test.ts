import type {
  AuthUser,
  FounderStoreRecord,
  OnlineHelperItem,
  PlazaRequestItem,
  PlazaRequestReplyItem,
  PublicStoreDetail,
  UserDataExport,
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

const noopEmailService: EmailService = {
  async sendVerificationEmail() {},
  async sendPasswordResetEmail() {},
  async sendNewLeadEmail() {},
  async sendStoreDecisionEmail() {},
  async sendCommunityNotificationEmail() {},
};

describe('Plano Comunidade — Fase 1: Ajuda mútua (1.1, 1.2, 1.3)', () => {
  it('1.1: validates max 3 topics per list, exposes topics in /api/auth/me & LGPD export, filters online helpers, and excludes bidirectional blocks', async () => {
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: true,
      emailService: noopEmailService,
    });

    try {
      const userA = await ctx.authRepo.createUser({
        email: 'a@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Alice',
        emailVerifiedAt: new Date().toISOString(),
      });
      const userB = await ctx.authRepo.createUser({
        email: 'b@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Bruno',
        emailVerifiedAt: new Date().toISOString(),
      });
      const userC = await ctx.authRepo.createUser({
        email: 'c@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Carla',
        emailVerifiedAt: new Date().toISOString(),
      });

      const loginA = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'a@saas.local', password: 'password123' },
      });
      const cookieA = getSessionCookie(loginA.headers);

      const loginB = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'b@saas.local', password: 'password123' },
      });
      const cookieB = getSessionCookie(loginB.headers);

      const loginC = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'c@saas.local', password: 'password123' },
      });
      const cookieC = getSessionCookie(loginC.headers);

      // 4 topics in one list must fail with 400
      const tooMany = await ctx.app.inject({
        method: 'PUT',
        url: '/api/profile/topics',
        headers: { cookie: cookieA },
        payload: {
          offer: ['marketing', 'vendas', 'produto', 'design'],
          need: ['codigo'],
        },
      });
      expect(tooMany.statusCode).toBe(400);

      // Save valid topics: A needs marketing, B and C offer marketing
      const saveA = await ctx.app.inject({
        method: 'PUT',
        url: '/api/profile/topics',
        headers: { cookie: cookieA },
        payload: { offer: ['codigo'], need: ['marketing'] },
      });
      expect(saveA.statusCode).toBe(200);

      const saveB = await ctx.app.inject({
        method: 'PUT',
        url: '/api/profile/topics',
        headers: { cookie: cookieB },
        payload: { offer: ['marketing', 'vendas'], need: ['seguranca'] },
      });
      expect(saveB.statusCode).toBe(200);

      const saveC = await ctx.app.inject({
        method: 'PUT',
        url: '/api/profile/topics',
        headers: { cookie: cookieC },
        payload: { offer: ['marketing'], need: ['produto'] },
      });
      expect(saveC.statusCode).toBe(200);

      // /api/auth/me includes topics and helpfulRepliesCount
      const meA = await ctx.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookieA },
      });
      expect(meA.json<{ user: AuthUser }>().user).toMatchObject({
        offerTopics: ['codigo'],
        needTopics: ['marketing'],
        helpfulRepliesCount: 0,
      });

      // Invalid topic query returns 400
      const badQuery = await ctx.app.inject({
        method: 'GET',
        url: '/api/community/helpers?topic=invalido',
        headers: { cookie: cookieA },
      });
      expect(badQuery.statusCode).toBe(400);

      // Simulate A, B, C online in realtime registry
      ctx.realtime?.registry.upsert({
        socketId: 's-a',
        actorKey: userA.id,
        displayName: 'Alice',
        skin: 'indigo',
        intentTag: 'Founder',
        roomId: 'street:main',
        x: 200,
        y: 220,
        direction: 'down',
        isMoving: false,
        lastMoveAtMs: Date.now(),
        authUser: { id: userA.id, displayName: 'Alice', role: 'member', emailVerified: true },
      });
      ctx.realtime?.registry.upsert({
        socketId: 's-b',
        actorKey: userB.id,
        displayName: 'Bruno',
        skin: 'emerald',
        intentTag: 'Founder',
        roomId: 'street:main',
        x: 240,
        y: 220,
        direction: 'down',
        isMoving: false,
        lastMoveAtMs: Date.now(),
        authUser: { id: userB.id, displayName: 'Bruno', role: 'member', emailVerified: true },
      });
      ctx.realtime?.registry.upsert({
        socketId: 's-c',
        actorKey: userC.id,
        displayName: 'Carla',
        skin: 'coral',
        intentTag: 'Founder',
        roomId: 'store:flowcrm',
        x: 160,
        y: 160,
        direction: 'down',
        isMoving: false,
        lastMoveAtMs: Date.now(),
        authUser: { id: userC.id, displayName: 'Carla', role: 'member', emailVerified: true },
      });

      // A queries marketing helpers -> sees B and C
      const helpers1 = await ctx.app.inject({
        method: 'GET',
        url: '/api/community/helpers?topic=marketing',
        headers: { cookie: cookieA },
      });
      expect(helpers1.statusCode).toBe(200);
      const list1 = helpers1.json<{ helpers: OnlineHelperItem[] }>().helpers;
      expect(list1.map((h) => h.displayName).sort()).toEqual(['Bruno', 'Carla']);
      expect(list1.find((h) => h.displayName === 'Carla')?.districtId).toBeNull();
      expect(list1.find((h) => h.displayName === 'Bruno')?.districtId).toBe('vendas-marketing');

      // C blocks A (reverse direction) -> A must NOT see C anymore
      const blockRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/blocks',
        headers: { cookie: cookieC },
        payload: { blockedKey: userA.id },
      });
      expect(blockRes.statusCode).toBe(201);

      const helpers2 = await ctx.app.inject({
        method: 'GET',
        url: '/api/community/helpers?topic=marketing',
        headers: { cookie: cookieA },
      });
      expect(helpers2.statusCode).toBe(200);
      const list2 = helpers2.json<{ helpers: OnlineHelperItem[] }>().helpers;
      expect(list2.map((h) => h.displayName)).toEqual(['Bruno']);

      // LGPD export includes topics
      const exportRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/auth/me/export',
        headers: { cookie: cookieA },
      });
      expect(exportRes.statusCode).toBe(200);
      const exported = exportRes.json<
        UserDataExport & { topics?: { offer: string[]; need: string[] } }
      >();
      expect(exported.topics).toEqual({ offer: ['codigo'], need: ['marketing'] });

      // Deleting account cleans up user_topics
      await ctx.app.inject({
        method: 'DELETE',
        url: '/api/auth/me',
        headers: { cookie: cookieA },
        payload: { confirm: true },
      });
      expect(await ctx.communityRepo.getUserTopics(userA.id)).toEqual({ offer: [], need: [] });
    } finally {
      await ctx.app.close();
    }
  });

  it('1.2: supports typed/topic help requests, unanswered filter, helpful reply attribution (blocking self & non-author), and status toggle', async () => {
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: true,
      emailService: noopEmailService,
    });

    try {
      const author = await ctx.authRepo.createUser({
        email: 'author@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Autora',
        emailVerifiedAt: new Date().toISOString(),
      });
      const helper = await ctx.authRepo.createUser({
        email: 'helper@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Ajudante',
        emailVerifiedAt: new Date().toISOString(),
      });
      await ctx.authRepo.createUser({
        email: 'other@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Terceiro',
        emailVerifiedAt: new Date().toISOString(),
      });

      const loginAuthor = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'author@saas.local', password: 'password123' },
      });
      const cookieAuthor = getSessionCookie(loginAuthor.headers);

      const loginHelper = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'helper@saas.local', password: 'password123' },
      });
      const cookieHelper = getSessionCookie(loginHelper.headers);

      const loginOther = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'other@saas.local', password: 'password123' },
      });
      const cookieOther = getSessionCookie(loginOther.headers);

      // Create help request with kind: 'duvida', topic: 'seguranca'
      const reqRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/requests',
        headers: { cookie: cookieAuthor },
        payload: {
          title: 'Dúvida sobre CSP no Fastify',
          description: 'Como configurar CSP sem quebrar assets estáticos?',
          kind: 'duvida',
          topic: 'seguranca',
        },
      });
      expect(reqRes.statusCode).toBe(201);
      const createdReq = reqRes.json<{ request: PlazaRequestItem }>().request;
      expect(createdReq.kind).toBe('duvida');
      expect(createdReq.topic).toBe('seguranca');
      expect(createdReq.status).toBe('open');

      // Also create a different request to test filters
      await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/requests',
        headers: { cookie: cookieHelper },
        payload: {
          title: 'Buscando parceiro de design',
          description: 'Preciso revisar onboarding do MVP com alguém de UX.',
          kind: 'parceria',
          topic: 'design',
        },
      });

      // Filter by kind, topic, unanswered
      const filteredRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/plaza/requests?kind=duvida&topic=seguranca&unanswered=true',
      });
      expect(filteredRes.statusCode).toBe(200);
      expect(
        filteredRes.json<{ requests: PlazaRequestItem[] }>().requests.map((r) => r.id),
      ).toEqual([createdReq.id]);

      // Author replies to own request
      const selfReplyRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/requests/${createdReq.id}/replies`,
        headers: { cookie: cookieAuthor },
        payload: { message: 'Tentei ajustar o header manualmente.' },
      });
      const selfReply = selfReplyRes.json<{ reply: PlazaRequestReplyItem }>().reply;

      // Author CANNOT mark own reply as helpful (400)
      const selfHelpful = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/requests/${createdReq.id}/helpful`,
        headers: { cookie: cookieAuthor },
        payload: { replyId: selfReply.id },
      });
      expect(selfHelpful.statusCode).toBe(400);
      expect(await ctx.communityRepo.countHelpfulRepliesForUser(author.id)).toBe(0);

      // Now unanswered=true should no longer include createdReq
      const afterReplyUnanswered = await ctx.app.inject({
        method: 'GET',
        url: '/api/plaza/requests?kind=duvida&topic=seguranca&unanswered=true',
      });
      expect(afterReplyUnanswered.json<{ requests: PlazaRequestItem[] }>().requests).toHaveLength(
        0,
      );

      // Helper replies
      const helperReplyRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/requests/${createdReq.id}/replies`,
        headers: { cookie: cookieHelper },
        payload: { message: 'Use @fastify/helmet com diretivas explícitas para img-src.' },
      });
      const helperReply = helperReplyRes.json<{ reply: PlazaRequestReplyItem }>().reply;

      // Third party CANNOT mark helpful (403)
      const thirdPartyHelpful = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/requests/${createdReq.id}/helpful`,
        headers: { cookie: cookieOther },
        payload: { replyId: helperReply.id },
      });
      expect(thirdPartyHelpful.statusCode).toBe(403);

      // Author marks helper's reply as helpful -> status resolved, helpful count = 1
      const okHelpful = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/requests/${createdReq.id}/helpful`,
        headers: { cookie: cookieAuthor },
        payload: { replyId: helperReply.id },
      });
      expect(okHelpful.statusCode).toBe(200);
      const resolvedReq = okHelpful.json<{ request: PlazaRequestItem }>().request;
      expect(resolvedReq.status).toBe('resolved');
      expect(resolvedReq.helpfulReplyId).toBe(helperReply.id);
      expect(resolvedReq.replies.find((r) => r.id === helperReply.id)?.isHelpful).toBe(true);
      expect(await ctx.communityRepo.countHelpfulRepliesForUser(helper.id)).toBe(1);

      // Third party cannot change status (403)
      const badStatus = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/plaza/requests/${createdReq.id}/status`,
        headers: { cookie: cookieOther },
        payload: { status: 'open' },
      });
      expect(badStatus.statusCode).toBe(403);

      // Author reopens request via PATCH /status
      const reopenRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/plaza/requests/${createdReq.id}/status`,
        headers: { cookie: cookieAuthor },
        payload: { status: 'open' },
      });
      expect(reopenRes.statusCode).toBe(200);
      expect(reopenRes.json<{ request: PlazaRequestItem }>().request.status).toBe('open');
    } finally {
      await ctx.app.close();
    }
  });

  it('1.3: stores presentation fields on creation, exposes them after approval, and routes edits on approved stores through pending_changes', async () => {
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      emailService: noopEmailService,
    });

    try {
      await ctx.authRepo.createUser({
        email: 'admin@saastown.local',
        passwordHash: hashPassword('adminpass123'),
        displayName: 'Equipe',
        role: 'admin',
        emailVerifiedAt: new Date().toISOString(),
      });
      await ctx.authRepo.createUser({
        email: 'founder@saas.local',
        passwordHash: hashPassword('founderpass123'),
        displayName: 'Lucas',
        emailVerifiedAt: new Date().toISOString(),
      });

      const adminCookie = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'admin@saastown.local', password: 'adminpass123' },
          })
        ).headers,
      );
      const founderCookie = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'founder@saas.local', password: 'founderpass123' },
          })
        ).headers,
      );

      // Create store with all 5 presentation fields
      const createRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores',
        headers: { cookie: founderCookie },
        payload: {
          name: 'ComunidadeCRM',
          slug: 'comunidadecrm',
          streetId: 'vendas-marketing',
          lotIndex: 4,
          category: 'CRM',
          accentColor: '#10b981',
          tagline: 'CRM aberto construído com a comunidade.',
          description: 'Apresentação honesta do produto e dos aprendizados reais.',
          websiteUrl: 'https://example.com/comunidadecrm',
          productStage: 'beta',
          whatILearned: 'Falar com 20 usuários antes de codar economizou meses.',
          whereImStuck: 'Onboarding inicial ainda tem alta desistência.',
          partnershipOffer: 'Integrações via webhook e troca de feedback técnico.',
          partnershipSeek: 'Parcerias com agências de RevOps.',
        },
      });
      expect(createRes.statusCode).toBe(201);
      const store = createRes.json<{ store: FounderStoreRecord }>().store;
      expect(store.productStage).toBe('beta');
      expect(store.whatILearned).toContain('20 usuários');

      // Approve store
      const approveRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/stores/${store.id}`,
        headers: { cookie: adminCookie },
        payload: { action: 'approve' },
      });
      expect(approveRes.statusCode).toBe(200);

      // Public route exposes the 5 fields
      const pub1 = (
        await ctx.app.inject({ method: 'GET', url: '/api/stores/comunidadecrm' })
      ).json<PublicStoreDetail>();
      expect(pub1.productStage).toBe('beta');
      expect(pub1.whatILearned).toBe('Falar com 20 usuários antes de codar economizou meses.');
      expect(pub1.whereImStuck).toBe('Onboarding inicial ainda tem alta desistência.');
      expect(pub1.partnershipOffer).toBe('Integrações via webhook e troca de feedback técnico.');
      expect(pub1.partnershipSeek).toBe('Parcerias com agências de RevOps.');

      // Edit presentation fields on approved store -> goes to pending_changes!
      const patchRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/stores/${store.id}`,
        headers: { cookie: founderCookie },
        payload: {
          productStage: 'producao',
          whatILearned: 'Novo aprendizado após lançamento em produção.',
          whereImStuck: 'Precisamos melhorar retenção D30.',
          partnershipOffer: 'Ofereço auditoria de performance em troca.',
        },
      });
      expect(patchRes.statusCode).toBe(200);
      expect(patchRes.json<{ pendingReview: boolean }>().pendingReview).toBe(true);

      // Live public store keeps OLD approved text until Admin approves!
      const pubBefore = (
        await ctx.app.inject({ method: 'GET', url: '/api/stores/comunidadecrm' })
      ).json<PublicStoreDetail>();
      expect(pubBefore.productStage).toBe('beta');
      expect(pubBefore.whatILearned).toBe('Falar com 20 usuários antes de codar economizou meses.');
      expect(pubBefore.whereImStuck).toBe('Onboarding inicial ainda tem alta desistência.');

      // Admin approves pending changes -> live store updates!
      const approvePending = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/stores/${store.id}`,
        headers: { cookie: adminCookie },
        payload: { action: 'approve' },
      });
      expect(approvePending.statusCode).toBe(200);

      const pubAfter = (
        await ctx.app.inject({ method: 'GET', url: '/api/stores/comunidadecrm' })
      ).json<PublicStoreDetail>();
      expect(pubAfter.productStage).toBe('producao');
      expect(pubAfter.whatILearned).toBe('Novo aprendizado após lançamento em produção.');
      expect(pubAfter.whereImStuck).toBe('Precisamos melhorar retenção D30.');
      expect(pubAfter.partnershipOffer).toBe('Ofereço auditoria de performance em troca.');
      expect(pubAfter.partnershipSeek).toBe('Parcerias com agências de RevOps.');
    } finally {
      await ctx.app.close();
    }
  });
});
