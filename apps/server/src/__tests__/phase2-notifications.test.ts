import {
  type ActiveBillboardSlot,
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationItem,
  type NotificationPreferences,
  PLAZA_BILLBOARD_SLOT_ID,
  type PlazaRequestItem,
  type UserDataExport,
} from '@saas-town/shared';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { createDatabase } from '../db/client.js';
import { createSqlitePlazaRepository } from '../db/plazaRepository.js';
import { plazaRequests, saasStores } from '../db/schema.js';
import { createSqliteStoreRepository } from '../db/storeRepository.js';
import { createBillboardService } from '../realtime/billboardService.js';
import { hashPassword } from '../services/authService.js';
import type { CommunityNotificationEmailPayload, EmailService } from '../services/emailService.js';
import { createUnsubscribeToken } from '../services/notificationService.js';

function getSessionCookie(headers: Record<string, unknown>): string {
  const raw = headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const found = list.find((item) => String(item).startsWith('st_session='));
  if (!found) {
    throw new Error('Missing st_session cookie');
  }
  return String(found).split(';')[0] ?? '';
}

function createEmailSpy() {
  const communityEmails: CommunityNotificationEmailPayload[] = [];
  const service: EmailService = {
    async sendVerificationEmail() {},
    async sendPasswordResetEmail() {},
    async sendNewLeadEmail() {},
    async sendStoreDecisionEmail() {},
    async sendCommunityNotificationEmail(payload) {
      communityEmails.push(payload);
    },
  };
  return { service, communityEmails };
}

describe('Plano Comunidade — Fase 2: Ninguém fica sem resposta', () => {
  it('notifica autor offline in-app e por e-mail ao receber resposta no mural e pergunta/resposta na loja, respeitando autorização e LGPD', async () => {
    const emailSpy = createEmailSpy();
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      emailService: emailSpy.service,
      cookieSecret: 'phase2-test-secret-with-at-least-32-chars',
    });

    try {
      const alice = await ctx.authRepo.createUser({
        email: 'alice@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Alice',
        emailVerifiedAt: new Date().toISOString(),
      });
      const bruno = await ctx.authRepo.createUser({
        email: 'bruno@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Bruno',
        emailVerifiedAt: new Date().toISOString(),
      });

      const cookieAlice = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'alice@saas.local', password: 'password123' },
          })
        ).headers,
      );
      const cookieBruno = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'bruno@saas.local', password: 'password123' },
          })
        ).headers,
      );

      // 1. Alice cria pedido no Mural; Bruno responde enquanto Alice está offline
      const reqRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/requests',
        headers: { cookie: cookieAlice },
        payload: {
          title: 'Dúvida sobre precificação B2B',
          description: 'Como cobrar clientes enterprise sem perder SMBs?',
          kind: 'duvida',
          topic: 'vendas',
        },
      });
      const requestItem = reqRes.json<{ request: PlazaRequestItem }>().request;

      const replyRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/requests/${requestItem.id}/replies`,
        headers: { cookie: cookieBruno },
        payload: { message: 'Separe em planos por assento + add-on de SLA.' },
      });
      expect(replyRes.statusCode).toBe(201);

      // 2. Bruno cria e aprova loja; Alice pergunta; Bruno responde
      const store = await ctx.storeRepo.createFounderStore(bruno.id, 2, {
        name: 'VendaMais',
        slug: 'vendamais',
        streetId: 'vendas-marketing',
        lotIndex: 4,
        category: 'Vendas',
        accentColor: '#3b82f6',
        tagline: 'Automação de pipeline B2B.',
        description: 'Produto focado em times comerciais pequenos.',
        websiteUrl: 'https://example.com/vendamais',
      });
      await ctx.storeRepo.applyAdminStoreAction(Number.parseInt(store.id, 10), 'approve');

      const qRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${store.id}/questions`,
        headers: { cookie: cookieAlice },
        payload: { kind: 'question', message: 'Integra com HubSpot?' },
      });
      expect(qRes.statusCode).toBe(201);
      const qId = qRes.json<{ item: { id: string } }>().item.id;

      const aRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/questions/${qId}/answer`,
        headers: { cookie: cookieBruno },
        payload: { answer: 'Sim, integração bidirecional nativa!' },
      });
      expect(aRes.statusCode).toBe(200);

      // Confere notificações in-app de Alice (plaza_reply + store_question_answer) e Bruno (store_question)
      const aliceNotifsRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/notifications',
        headers: { cookie: cookieAlice },
      });
      expect(aliceNotifsRes.statusCode).toBe(200);
      const aliceNotifs = aliceNotifsRes.json<{
        notifications: NotificationItem[];
        unreadCount: number;
      }>();
      expect(aliceNotifs.unreadCount).toBe(2);
      expect(aliceNotifs.notifications.map((n) => n.kind).sort()).toEqual([
        'plaza_reply',
        'store_question_answer',
      ]);

      const brunoNotifs = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/notifications',
          headers: { cookie: cookieBruno },
        })
      ).json<{ notifications: NotificationItem[]; unreadCount: number }>();
      expect(brunoNotifs.unreadCount).toBe(1);
      expect(brunoNotifs.notifications[0]?.kind).toBe('store_question');

      // Confere e-mails imediatos enviados (2 para Alice, 1 para Bruno)
      expect(emailSpy.communityEmails.filter((e) => e.to === 'alice@saas.local')).toHaveLength(2);
      expect(emailSpy.communityEmails.filter((e) => e.to === 'bruno@saas.local')).toHaveLength(1);

      // Autorização: Bruno não pode marcar notificação de Alice como lida (404)
      const aliceNotifId = aliceNotifs.notifications[0]?.id ?? '';
      const brunoSteal = await ctx.app.inject({
        method: 'POST',
        url: `/api/notifications/${aliceNotifId}/read`,
        headers: { cookie: cookieBruno },
      });
      expect(brunoSteal.statusCode).toBe(404);

      // Alice marca 1 como lida, depois marca todas
      const markOne = await ctx.app.inject({
        method: 'POST',
        url: `/api/notifications/${aliceNotifId}/read`,
        headers: { cookie: cookieAlice },
      });
      expect(markOne.statusCode).toBe(200);
      expect(markOne.json<{ unreadCount: number }>().unreadCount).toBe(1);

      const markAll = await ctx.app.inject({
        method: 'POST',
        url: '/api/notifications/read-all',
        headers: { cookie: cookieAlice },
      });
      expect(markAll.statusCode).toBe(200);
      expect(markAll.json<{ unreadCount: number }>().unreadCount).toBe(0);

      // LGPD export inclui preferências e notificações
      const exportRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/auth/me/export',
        headers: { cookie: cookieAlice },
      });
      expect(exportRes.statusCode).toBe(200);
      const exported = exportRes.json<UserDataExport>();
      expect(exported.notificationPreferences?.emailWeeklyDigest).toBe(false);
      expect(exported.notifications).toHaveLength(2);

      // LGPD delete limpa notificações e preferências
      await ctx.app.inject({
        method: 'DELETE',
        url: '/api/auth/me',
        headers: { cookie: cookieAlice },
        payload: { confirm: true },
      });
      expect(await ctx.notificationRepo.listNotifications(alice.id)).toHaveLength(0);
    } finally {
      await ctx.app.close();
    }
  });

  it('agrupa digest diário por tema (máx 1/dia, respeita bloqueio), mantém semanal desligado por padrão e não duplica', async () => {
    const emailSpy = createEmailSpy();
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      emailService: emailSpy.service,
      cookieSecret: 'phase2-digest-secret-with-at-least-32-chars',
    });

    try {
      const helper = await ctx.authRepo.createUser({
        email: 'helper@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Helper',
        emailVerifiedAt: new Date().toISOString(),
      });
      const requester = await ctx.authRepo.createUser({
        email: 'requester@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Requester',
        emailVerifiedAt: new Date().toISOString(),
      });
      const blockedUser = await ctx.authRepo.createUser({
        email: 'blocked@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Blocked',
        emailVerifiedAt: new Date().toISOString(),
      });

      await ctx.communityRepo.setUserTopics(helper.id, { offer: ['marketing'], need: ['codigo'] });
      await ctx.safetyRepo.createBlock(helper.id, blockedUser.id);

      const cookieRequester = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'requester@saas.local', password: 'password123' },
          })
        ).headers,
      );
      const cookieBlocked = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'blocked@saas.local', password: 'password123' },
          })
        ).headers,
      );
      const cookieHelper = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'helper@saas.local', password: 'password123' },
          })
        ).headers,
      );

      // Verifica defaults: weekly digest DESLIGADO por padrão
      const prefsDefault = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/notifications/preferences',
          headers: { cookie: cookieHelper },
        })
      ).json<NotificationPreferences>();
      expect(prefsDefault).toMatchObject(DEFAULT_NOTIFICATION_PREFERENCES);
      expect(prefsDefault.emailWeeklyDigest).toBe(false);

      // Dois pedidos de marketing pelo requester + 1 pelo blockedUser
      await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/requests',
        headers: { cookie: cookieRequester },
        payload: {
          title: 'Pedido MKT 1',
          description: 'Dúvida sobre SEO orgânico para SaaS B2B.',
          kind: 'duvida',
          topic: 'marketing',
        },
      });
      await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/requests',
        headers: { cookie: cookieRequester },
        payload: {
          title: 'Pedido MKT 2',
          description: 'Feedback sobre landing page de lançamento.',
          kind: 'feedback',
          topic: 'marketing',
        },
      });
      await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/requests',
        headers: { cookie: cookieBlocked },
        payload: {
          title: 'Pedido Bloqueado',
          description: 'Não deve gerar notificação para Helper.',
          kind: 'duvida',
          topic: 'marketing',
        },
      });

      // Nenhum e-mail imediato para topic_request!
      expect(emailSpy.communityEmails).toHaveLength(0);
      const helperInApp = await ctx.notificationRepo.listNotifications(helper.id);
      expect(helperInApp).toHaveLength(2);
      expect(helperInApp.some((n) => n.body.includes('Pedido Bloqueado'))).toBe(false);

      // Digest diário envia EXATAMENTE 1 e-mail agrupado no dia
      const now = new Date();
      const firstDaily = await ctx.notificationScheduler.runDailyTopicDigest(now);
      expect(firstDaily.sentCount).toBe(1);
      expect(emailSpy.communityEmails).toHaveLength(1);
      expect(emailSpy.communityEmails[0]?.body).toContain('Pedido MKT 1');
      expect(emailSpy.communityEmails[0]?.body).toContain('Pedido MKT 2');

      // Reexecução no mesmo dia NÃO duplica (idempotente)
      const secondDaily = await ctx.notificationScheduler.runDailyTopicDigest(now);
      expect(secondDaily.sentCount).toBe(0);
      expect(emailSpy.communityEmails).toHaveLength(1);

      // Semanal desligado por padrão → 0 envios
      const weeklyOff = await ctx.notificationScheduler.runWeeklyDigest(now, {
        ignoreWeekdayCheck: true,
      });
      expect(weeklyOff.sentCount).toBe(0);

      // Cria loja real recente para aparecer no resumo semanal
      const newStore = await ctx.storeRepo.createFounderStore(requester.id, 2, {
        name: 'NovaComunidade',
        slug: 'novacomunidade',
        streetId: 'vendas-marketing',
        lotIndex: 4,
        category: 'SaaS',
        accentColor: '#10b981',
        tagline: 'Loja nova aprovada esta semana.',
        description: 'Descrição da nova loja aprovada para o digest semanal.',
        websiteUrl: 'https://example.com/novacomunidade',
      });
      await ctx.storeRepo.applyAdminStoreAction(Number.parseInt(newStore.id, 10), 'approve');

      // Ativa weekly digest e executa numa segunda-feira
      await ctx.app.inject({
        method: 'PUT',
        url: '/api/notifications/preferences',
        headers: { cookie: cookieHelper },
        payload: { emailWeeklyDigest: true },
      });
      const monday = new Date('2026-12-28T12:00:00.000Z');
      const weeklyOn = await ctx.notificationScheduler.runWeeklyDigest(monday);
      expect(weeklyOn.sentCount).toBe(1);
      const weeklyEmail = emailSpy.communityEmails[emailSpy.communityEmails.length - 1];
      expect(weeklyEmail?.body).toContain('Pedido MKT 1');
      expect(weeklyEmail?.body).toContain('NovaComunidade');
      expect(weeklyEmail?.body).toContain('Próximo encontro:');

      // Reexecução na mesma semana NÃO duplica
      const weeklyDup = await ctx.notificationScheduler.runWeeklyDigest(monday);
      expect(weeklyDup.sentCount).toBe(0);
    } finally {
      await ctx.app.close();
    }
  });

  it('valida cancelamento por token HMAC assinado e recusa adulterado ou expirado (400)', async () => {
    const emailSpy = createEmailSpy();
    const secret = 'phase2-unsub-secret-with-at-least-32-chars';
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      emailService: emailSpy.service,
      cookieSecret: secret,
    });

    try {
      const user = await ctx.authRepo.createUser({
        email: 'unsub@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Unsub',
        emailVerifiedAt: new Date().toISOString(),
      });

      const validToken = createUnsubscribeToken(user.id, 'topic_request', secret);
      const expiredToken = createUnsubscribeToken(
        user.id,
        'all',
        secret,
        Date.now() - 31 * 24 * 60 * 60 * 1000,
      );

      // Adulterado -> 400
      const tamperedRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/notifications/unsubscribe',
        payload: { token: `${validToken.slice(0, -2)}ff` },
      });
      expect(tamperedRes.statusCode).toBe(400);

      // Expirado -> 400
      const expiredRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/notifications/unsubscribe',
        payload: { token: expiredToken },
      });
      expect(expiredRes.statusCode).toBe(400);

      // Válido -> desativa topic_request mantendo os outros ativos
      const okRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/notifications/unsubscribe',
        payload: { token: validToken },
      });
      expect(okRes.statusCode).toBe(200);
      const okBody = okRes.json<{
        ok: boolean;
        scope: string;
        preferences: NotificationPreferences;
      }>();
      expect(okBody.ok).toBe(true);
      expect(okBody.scope).toBe('topic_request');
      expect(okBody.preferences.emailTopicDigest).toBe(false);
      expect(okBody.preferences.emailPlazaReply).toBe(true);

      // GET também funciona para links diretos
      const allToken = createUnsubscribeToken(user.id, 'all', secret);
      const getAllRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/notifications/unsubscribe?token=${encodeURIComponent(allToken)}`,
      });
      expect(getAllRes.statusCode).toBe(200);
      const getAllPrefs = getAllRes.json<{ preferences: NotificationPreferences }>().preferences;
      expect(getAllPrefs.emailPlazaReply).toBe(false);
      expect(getAllPrefs.emailStoreQuestion).toBe(false);
      expect(getAllPrefs.emailStoreQuestionAnswer).toBe(false);
      expect(getAllPrefs.emailTopicDigest).toBe(false);
      expect(getAllPrefs.emailWeeklyDigest).toBe(false);
    } finally {
      await ctx.app.close();
    }
  });

  it('destaca pedido sem resposta há ≥48h no outdoor da praça e volta à rotação normal após resposta', async () => {
    const client = createDatabase(':memory:');
    try {
      const storeRepo = createSqliteStoreRepository(client.db);
      const plazaRepo = createSqlitePlazaRepository(client.db);

      // Insere uma loja aprovada para rotação normal
      client.db
        .insert(saasStores)
        .values({
          slug: 'lojanormal',
          name: 'LojaNormal',
          tagline: 'Loja para rotação normal.',
          description: 'Descrição da loja de teste.',
          highlightsJson: '[]',
          streetId: 'vendas-marketing',
          streetName: 'Vendas & Marketing',
          lotIndex: 0,
          category: 'SaaS',
          websiteUrl: 'https://example.com/lojanormal',
          accentColor: '#3b82f6',
          isDemo: true,
          hasInterior: false,
          status: 'approved',
        })
        .run();

      // Cria pedido e retrodata 50 horas
      const req = await plazaRepo.createRequest('user-1', {
        title: 'Preciso de ajuda com webhook Stripe',
        description: 'Falhando na validação da assinatura em produção.',
        kind: 'duvida',
        topic: 'codigo',
      });
      const fiftyHoursAgo = new Date(Date.now() - 50 * 60 * 60 * 1000).toISOString();
      client.db
        .update(plazaRequests)
        .set({ createdAt: fiftyHoursAgo })
        .where(eq(plazaRequests.id, req.id))
        .run();

      const service = createBillboardService({ storeRepo, plazaRepo });
      const slotsBefore: ActiveBillboardSlot[] = await service.rotate();
      const plazaSlotBefore = slotsBefore.find((s) => s.slotId === PLAZA_BILLBOARD_SLOT_ID);
      expect(plazaSlotBefore?.contentKind).toBe('unanswered_request');
      expect(plazaSlotBefore?.plazaRequestId).toBe(req.id);
      expect(plazaSlotBefore?.plazaRequestTopic).toBe('codigo');
      expect(plazaSlotBefore?.tagline).toBe('Preciso de ajuda com webhook Stripe');
      expect(plazaSlotBefore?.unansweredHours).toBeGreaterThanOrEqual(48);

      // Responde ao pedido -> volta à rotação normal de lojas
      await plazaRepo.createReply(req.id, 'user-2', {
        message: 'Use o rawBody sem parsear JSON antes de validar o HMAC.',
      });
      const slotsAfter = await service.rotate();
      const plazaSlotAfter = slotsAfter.find((s) => s.slotId === PLAZA_BILLBOARD_SLOT_ID);
      expect(plazaSlotAfter?.contentKind).toBe('store');
      expect(plazaSlotAfter?.plazaRequestId).toBeNull();
      expect(plazaSlotAfter?.storeSlug).toBe('lojanormal');
    } finally {
      client.close();
    }
  });
});
