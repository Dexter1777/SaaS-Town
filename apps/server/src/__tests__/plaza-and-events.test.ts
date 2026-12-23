import type { PlazaEventItem, PlazaRequestItem, PlazaRequestReplyItem } from '@saas-town/shared';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { runSeed } from '../db/seed.js';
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

describe('plaza requests, replies, events, and moderation', () => {
  it('seeds Happy Hour + Demo Day idempotently, supports requests/replies with owned store check, admin-only events, and report hiding', async () => {
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
    });

    try {
      // Seed twice -> still exactly 4 initial seed events (no duplicates)
      await runSeed(ctx.storeRepo, ctx.plazaRepo);
      const eventsRes = await ctx.app.inject({ method: 'GET', url: '/api/plaza/events' });
      expect(eventsRes.statusCode).toBe(200);
      const events = eventsRes.json<{ events: PlazaEventItem[] }>().events;
      expect(events).toHaveLength(4);
      expect(events.some((e) => e.title.includes('Happy Hour'))).toBe(true);
      expect(events.some((e) => e.title.includes('Demo Day'))).toBe(true);
      expect(events.some((e) => e.format === 'roda_tematica')).toBe(true);
      expect(events.some((e) => e.format === 'clinica_produto')).toBe(true);

      // Seed users
      const alice = await ctx.authRepo.createUser({
        email: 'alice@example.com',
        passwordHash: hashPassword('password123'),
        displayName: 'Alice',
        emailVerifiedAt: new Date().toISOString(),
      });
      const bob = await ctx.authRepo.createUser({
        email: 'bob@example.com',
        passwordHash: hashPassword('password123'),
        displayName: 'Bob',
        emailVerifiedAt: new Date().toISOString(),
      });
      await ctx.authRepo.createUser({
        email: 'admin@example.com',
        passwordHash: hashPassword('adminpass123'),
        displayName: 'Admin',
        role: 'admin',
        emailVerifiedAt: new Date().toISOString(),
      });

      const aliceCookie = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'alice@example.com', password: 'password123' },
          })
        ).headers,
      );
      const bobCookie = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'bob@example.com', password: 'password123' },
          })
        ).headers,
      );
      const adminCookie = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'admin@example.com', password: 'adminpass123' },
          })
        ).headers,
      );

      // Create & approve Bob's store
      const bobStore = await ctx.storeRepo.createFounderStore(bob.id, 2, {
        name: 'HelpDeskPro',
        slug: 'helpdeskpro',
        streetId: 'vendas-marketing',
        lotIndex: 1,
        category: 'Suporte',
        accentColor: '#10b981',
        tagline: 'Atendimento rapido para SaaS.',
        description: 'Central de tickets inteligente para startups.',
        websiteUrl: 'https://example.com/helpdeskpro',
      });
      await ctx.storeRepo.applyAdminStoreAction(Number.parseInt(bobStore.id, 10), 'approve');

      // Anonymous cannot create request
      const anonReq = await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/requests',
        payload: { title: 'Busco CRM', description: 'Preciso de um CRM para agencia.' },
      });
      expect(anonReq.statusCode).toBe(401);

      // Alice posts request
      const createReqRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/requests',
        headers: { cookie: aliceCookie },
        payload: {
          title: 'Busco ferramenta de suporte',
          description: 'Alguem indica um SaaS leve para atendimento por chat?',
          category: 'Suporte',
        },
      });
      expect(createReqRes.statusCode).toBe(201);
      const reqItem = createReqRes.json<{ request: PlazaRequestItem }>().request;

      // Alice cannot attach Bob's store to her reply (403)
      const spoofReply = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/requests/${reqItem.id}/replies`,
        headers: { cookie: aliceCookie },
        payload: {
          message: 'Tentando vincular loja alheia',
          storeId: bobStore.id,
        },
      });
      expect(spoofReply.statusCode).toBe(403);

      // Bob replies attaching his approved store
      const replyRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/requests/${reqItem.id}/replies`,
        headers: { cookie: bobCookie },
        payload: {
          message: 'Conheca o HelpDeskPro na Rua 1!',
          storeId: bobStore.id,
        },
      });
      expect(replyRes.statusCode).toBe(201);
      const reply = replyRes.json<{ reply: PlazaRequestReplyItem }>().reply;
      expect(reply.storeSlug).toBe('helpdeskpro');
      expect(reply.storeName).toBe('HelpDeskPro');

      // Filter by category returns request with reply
      const listRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/plaza/requests?category=Suporte',
      });
      expect(listRes.statusCode).toBe(200);
      const listed = listRes.json<{ requests: PlazaRequestItem[] }>().requests;
      expect(listed).toHaveLength(1);
      expect(listed[0]?.replies).toHaveLength(1);

      // Member cannot create/delete events (403)
      const memberEvent = await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/events',
        headers: { cookie: aliceCookie },
        payload: {
          title: 'Evento nao autorizado',
          description: 'Membro nao pode criar eventos oficiais.',
          startsAt: '2027-02-01T18:00:00.000Z',
        },
      });
      expect(memberEvent.statusCode).toBe(403);

      // Admin creates & deletes event
      const adminEvent = await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/events',
        headers: { cookie: adminCookie },
        payload: {
          title: 'Cafe com Founders',
          description: 'Encontro especial de produto.',
          category: 'Produto',
          startsAt: '2027-02-01T18:00:00.000Z',
        },
      });
      expect(adminEvent.statusCode).toBe(201);
      const createdEventId = adminEvent.json<{ event: PlazaEventItem }>().event.id;

      const delEvent = await ctx.app.inject({
        method: 'DELETE',
        url: `/api/plaza/events/${createdEventId}`,
        headers: { cookie: adminCookie },
      });
      expect(delEvent.statusCode).toBe(200);

      // Report & hide plaza_reply via admin
      const replyReport = await ctx.app.inject({
        method: 'POST',
        url: '/api/reports',
        payload: {
          reporterKey: alice.id,
          targetType: 'plaza_reply',
          targetId: reply.id,
          contextSnapshot: reply.message,
          reason: 'Spam na resposta',
        },
      });
      expect(replyReport.statusCode).toBe(201);
      const replyReportId = replyReport.json<{ id: string }>().id;

      await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/reports/${replyReportId}`,
        headers: { cookie: adminCookie },
        payload: { status: 'hidden' },
      });

      const afterHideReply = await ctx.app.inject({ method: 'GET', url: '/api/plaza/requests' });
      expect(
        afterHideReply.json<{ requests: PlazaRequestItem[] }>().requests[0]?.replies,
      ).toHaveLength(0);

      // Report & hide plaza_request via admin
      const reqReport = await ctx.app.inject({
        method: 'POST',
        url: '/api/reports',
        payload: {
          reporterKey: bob.id,
          targetType: 'plaza_request',
          targetId: reqItem.id,
          contextSnapshot: reqItem.title,
          reason: 'Conteudo fora de tema',
        },
      });
      expect(reqReport.statusCode).toBe(201);
      const reqReportId = reqReport.json<{ id: string }>().id;

      await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/reports/${reqReportId}`,
        headers: { cookie: adminCookie },
        payload: { status: 'hidden' },
      });

      const afterHideReq = await ctx.app.inject({ method: 'GET', url: '/api/plaza/requests' });
      expect(afterHideReq.json<{ requests: PlazaRequestItem[] }>().requests).toHaveLength(0);
    } finally {
      await ctx.app.close();
    }
  });
});
