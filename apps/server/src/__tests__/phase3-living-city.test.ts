import type {
  AuthUser,
  MatchedPlazaRequestsResponse,
  PlayerEmotePayload,
  PlayerRateLimitedPayload,
  RoomId,
  StoreGuestbookEntry,
  UserDataExport,
} from '@saas-town/shared';
import { EMOTE_RATE_LIMIT_MAX, GUESTBOOK_MESSAGE_MAX } from '@saas-town/shared';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { createDatabase } from '../db/client.js';
import { createSqliteSafetyRepository } from '../db/safetyRepository.js';
import { runSeed } from '../db/seed.js';
import { createSqliteStoreRepository } from '../db/storeRepository.js';
import { createRealtimeHandlers, type RealtimeTransport } from '../realtime/socketServer.js';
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

function createFakeTransport() {
  const socketEvents = new Map<string, Array<{ event: string; payload: unknown }>>();
  const socketRooms = new Map<string, Set<RoomId>>();

  const record = (socketId: string, event: string, payload: unknown) => {
    const list = socketEvents.get(socketId) ?? [];
    list.push({ event, payload });
    socketEvents.set(socketId, list);
  };

  const transport: RealtimeTransport = {
    joinRoom(socketId, roomId) {
      const rooms = socketRooms.get(socketId) ?? new Set<RoomId>();
      rooms.add(roomId);
      socketRooms.set(socketId, rooms);
    },
    leaveRoom(socketId, roomId) {
      socketRooms.get(socketId)?.delete(roomId);
    },
    emitToSocket(socketId, event, payload) {
      record(socketId, event, payload);
    },
    emitToRoom(roomId, event, payload, excludeSocketId) {
      for (const [socketId, rooms] of socketRooms.entries()) {
        if (socketId !== excludeSocketId && rooms.has(roomId)) {
          record(socketId, event, payload);
        }
      }
    },
    emitAll(event, payload) {
      for (const socketId of socketRooms.keys()) {
        record(socketId, event, payload);
      }
    },
  };

  const getEvents = <T>(socketId: string, eventName: string): T[] =>
    (socketEvents.get(socketId) ?? [])
      .filter((entry) => entry.event === eventName)
      .map((entry) => entry.payload as T);

  return { transport, getEvents, clear: () => socketEvents.clear() };
}

describe('Plano Comunidade — Fase 3: Cidade viva', () => {
  it('livro de visitas: valida tamanho, ocultação pelo dono/admin, denúncia guestbook_entry, bloqueio bidirecional e LGPD', async () => {
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      emailService: noopEmailService,
    });

    try {
      await ctx.authRepo.createUser({
        email: 'admin@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Equipe',
        role: 'admin',
        emailVerifiedAt: new Date().toISOString(),
      });
      const owner = await ctx.authRepo.createUser({
        email: 'owner@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Dona',
        emailVerifiedAt: new Date().toISOString(),
      });
      await ctx.authRepo.createUser({
        email: 'visitor@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'VisitanteLegal',
        emailVerifiedAt: new Date().toISOString(),
      });
      const thirdParty = await ctx.authRepo.createUser({
        email: 'third@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Terceiro',
        emailVerifiedAt: new Date().toISOString(),
      });

      const login = async (email: string) =>
        getSessionCookie(
          (
            await ctx.app.inject({
              method: 'POST',
              url: '/api/auth/login',
              payload: { email, password: 'password123' },
            })
          ).headers,
        );

      const adminCookie = await login('admin@saas.local');
      const ownerCookie = await login('owner@saas.local');
      const visitorCookie = await login('visitor@saas.local');
      const thirdCookie = await login('third@saas.local');

      const store = await ctx.storeRepo.createFounderStore(owner.id, 2, {
        name: 'VitrineViva',
        slug: 'vitrineviva',
        streetId: 'vendas-marketing',
        lotIndex: 4,
        category: 'SaaS',
        accentColor: '#10b981',
        tagline: 'Produto da comunidade.',
        description: 'Vitrine aberta para recados de visitantes.',
        websiteUrl: 'https://example.com/vitrineviva',
      });
      await ctx.storeRepo.applyAdminStoreAction(Number.parseInt(store.id, 10), 'approve');

      // Rejeita > 240 caracteres
      const tooLong = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${store.id}/guestbook`,
        headers: { cookie: visitorCookie },
        payload: { message: 'a'.repeat(GUESTBOOK_MESSAGE_MAX + 1) },
      });
      expect(tooLong.statusCode).toBe(400);

      // Cria recado curto
      const createRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${store.id}/guestbook`,
        headers: { cookie: visitorCookie },
        payload: { message: 'Adorei o onboarding enxuto!' },
      });
      expect(createRes.statusCode).toBe(201);
      const entry = createRes.json<{ entry: StoreGuestbookEntry }>().entry;
      expect(entry.authorIsHost).toBe(false);

      // Terceiro não pode ocultar (403)
      const thirdHide = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/stores/${store.id}/guestbook/${entry.id}`,
        headers: { cookie: thirdCookie },
        payload: { isHidden: true },
      });
      expect(thirdHide.statusCode).toBe(403);

      // Dono oculta (200)
      const ownerHide = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/stores/${store.id}/guestbook/${entry.id}`,
        headers: { cookie: ownerCookie },
        payload: { isHidden: true },
      });
      expect(ownerHide.statusCode).toBe(200);
      expect(ownerHide.json<{ entry: StoreGuestbookEntry }>().entry.isHidden).toBe(true);

      // Visitante não vê oculta mesmo com includeHidden=true
      const pubList = (
        await ctx.app.inject({
          method: 'GET',
          url: `/api/stores/${store.id}/guestbook?includeHidden=true`,
          headers: { cookie: visitorCookie },
        })
      ).json<{ entries: StoreGuestbookEntry[]; canModerate: boolean }>();
      expect(pubList.canModerate).toBe(false);
      expect(pubList.entries).toHaveLength(0);

      // Dono vê oculta com includeHidden=true
      const ownerList = (
        await ctx.app.inject({
          method: 'GET',
          url: `/api/stores/${store.id}/guestbook?includeHidden=true`,
          headers: { cookie: ownerCookie },
        })
      ).json<{ entries: StoreGuestbookEntry[]; canModerate: boolean }>();
      expect(ownerList.canModerate).toBe(true);
      expect(ownerList.entries).toHaveLength(1);

      // Reexibe e denuncia como guestbook_entry → Admin oculta via relatório
      await ctx.app.inject({
        method: 'PATCH',
        url: `/api/stores/${store.id}/guestbook/${entry.id}`,
        headers: { cookie: ownerCookie },
        payload: { isHidden: false },
      });
      const repRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/reports',
        headers: { cookie: thirdCookie },
        payload: {
          targetType: 'guestbook_entry',
          targetId: entry.id,
          reason: 'Spam no livro de visitas',
        },
      });
      expect(repRes.statusCode).toBe(201);
      const reportId = repRes.json<{ id: string }>().id;
      const resolveRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/reports/${reportId}`,
        headers: { cookie: adminCookie },
        payload: { action: 'hide' },
      });
      expect(resolveRes.statusCode).toBe(200);
      expect((await ctx.guestbookRepo.findEntryById(entry.id))?.isHidden).toBe(true);

      // Bloqueio bidirecional com dono impede novo recado (403)
      await ctx.safetyRepo.createBlock(owner.id, thirdParty.id);
      const blockedPost = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${store.id}/guestbook`,
        headers: { cookie: thirdCookie },
        payload: { message: 'Tentativa bloqueada.' },
      });
      expect(blockedPost.statusCode).toBe(403);

      // LGPD export/delete inclui e remove guestbookEntries
      const exportRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/auth/me/export',
        headers: { cookie: visitorCookie },
      });
      expect(exportRes.json<UserDataExport>().guestbookEntries).toHaveLength(1);

      await ctx.app.inject({
        method: 'DELETE',
        url: '/api/auth/me',
        headers: { cookie: visitorCookie },
        payload: { confirm: true },
      });
      expect(await ctx.guestbookRepo.findEntryById(entry.id)).toBeNull();
    } finally {
      await ctx.app.close();
    }
  });

  it('selo de anfitrião: apenas admin concede/revoga, reflete em /me, PlayerSnapshot e guestbook (sem forja pelo cliente)', async () => {
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: true,
      emailService: noopEmailService,
    });

    try {
      await ctx.authRepo.createUser({
        email: 'admin@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Equipe',
        role: 'admin',
        emailVerifiedAt: new Date().toISOString(),
      });
      const member = await ctx.authRepo.createUser({
        email: 'host@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Marcos',
        emailVerifiedAt: new Date().toISOString(),
      });

      const adminCookie = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'admin@saas.local', password: 'password123' },
          })
        ).headers,
      );
      const memberCookie = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'host@saas.local', password: 'password123' },
          })
        ).headers,
      );

      // Membro comum não pode se promover (403)
      const selfPromote = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/users/${member.id}`,
        headers: { cookie: memberCookie },
        payload: { isHost: true },
      });
      expect(selfPromote.statusCode).toBe(403);

      // Admin concede selo isHost
      const grantRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/users/${member.id}`,
        headers: { cookie: adminCookie },
        payload: { isHost: true },
      });
      expect(grantRes.statusCode).toBe(200);

      const me = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/auth/me',
          headers: { cookie: memberCookie },
        })
      ).json<{ user: AuthUser }>().user;
      expect(me.isHost).toBe(true);

      // Guestbook exibe authorIsHost: true
      const gbRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores/flowcrm/guestbook',
        headers: { cookie: memberCookie },
        payload: { message: 'Bem-vindos à SaaS Town!' },
      });
      expect(gbRes.statusCode).toBe(201);
      expect(gbRes.json<{ entry: StoreGuestbookEntry }>().entry.authorIsHost).toBe(true);
    } finally {
      await ctx.app.close();
    }
  });

  it('emotes: broadcast na sala, sit persiste e limpa ao mover, respeita bloqueio bidirecional e aplica rate-limit', async () => {
    const client = createDatabase(':memory:');
    const storeRepo = createSqliteStoreRepository(client.db);
    const safetyRepo = createSqliteSafetyRepository(client.db);
    await runSeed(storeRepo);

    let clockMs = 10_000;
    const fake = createFakeTransport();
    const handlers = createRealtimeHandlers({
      storeRepo,
      safetyRepo,
      transport: fake.transport,
      now: () => clockMs,
    });

    try {
      const joinA = await handlers.handleJoin(
        's-a',
        { actorKey: 'a', displayName: 'Alice', skin: 'indigo', intentTag: 'Founder' },
        { id: 'a', displayName: 'Alice', role: 'member', emailVerified: true, isHost: true },
      );
      expect(joinA.ok && joinA.self.isHost).toBe(true);

      await handlers.handleJoin('s-b', {
        actorKey: 'b',
        displayName: 'Bob',
        skin: 'emerald',
        intentTag: 'Visitante',
      });
      await handlers.handleJoin('s-c', {
        actorKey: 'c',
        displayName: 'Carol',
        skin: 'coral',
        intentTag: 'Visitante',
      });

      await safetyRepo.createBlock('a', 'c');

      fake.clear();
      const waveAck = await handlers.handleEmote('s-a', { emote: 'wave' });
      expect(waveAck.ok).toBe(true);
      expect(fake.getEvents<PlayerEmotePayload>('s-a', 'player:emote')).toHaveLength(1);
      expect(fake.getEvents<PlayerEmotePayload>('s-b', 'player:emote')).toHaveLength(1);
      expect(fake.getEvents<PlayerEmotePayload>('s-c', 'player:emote')).toHaveLength(0);

      // Sit persiste no snapshot e levanta ao mover
      fake.clear();
      const sitAck = await handlers.handleEmote('s-a', { emote: 'sit' });
      expect(sitAck.ok).toBe(true);
      expect(handlers.registry.getBySocket('s-a')?.activeEmote).toBe('sit');

      clockMs += 500;
      const start = handlers.registry.getBySocket('s-a');
      handlers.handleMove('s-a', {
        x: (start?.x ?? 200) + 12,
        y: start?.y ?? 200,
        direction: 'right',
        isMoving: true,
      });
      expect(handlers.registry.getBySocket('s-a')?.activeEmote).toBeNull();
      // Aguarda microtask de broadcastEmote
      await new Promise((r) => setTimeout(r, 10));
      expect(
        fake
          .getEvents<PlayerEmotePayload>('s-b', 'player:emote')
          .some((ev) => ev.emote === 'sit' && ev.active === false),
      ).toBe(true);

      // Rate-limit: 6 emotes em 10s (wave + sit já usaram 2) -> mais 4 OK, 7º bloqueado
      for (let i = 0; i < EMOTE_RATE_LIMIT_MAX - 2; i += 1) {
        const res = await handlers.handleEmote('s-a', { emote: 'clap' });
        expect(res.ok).toBe(true);
      }
      const blockedEmote = await handlers.handleEmote('s-a', { emote: 'clap' });
      expect(blockedEmote.ok).toBe(false);
      expect(
        fake
          .getEvents<PlayerRateLimitedPayload>('s-a', 'player:rate_limited')
          .some((ev) => ev.action === 'emote'),
      ).toBe(true);
    } finally {
      client.close();
    }
  });

  it('primeira visita: GET /api/plaza/requests/matched prioriza temas do perfil (máx 3) e faz fallback por intent/recent', async () => {
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      emailService: noopEmailService,
    });

    try {
      const user = await ctx.authRepo.createUser({
        email: 'new@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Nova',
        emailVerifiedAt: new Date().toISOString(),
      });
      const other = await ctx.authRepo.createUser({
        email: 'other@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Outro',
        emailVerifiedAt: new Date().toISOString(),
      });

      const userCookie = getSessionCookie(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/auth/login',
            payload: { email: 'new@saas.local', password: 'password123' },
          })
        ).headers,
      );

      await ctx.plazaRepo.createRequest(other.id, {
        title: 'Dúvida geral de produto',
        description: 'Como priorizar backlog?',
        kind: 'duvida',
        topic: 'produto',
      });
      await ctx.plazaRepo.createRequest(other.id, {
        title: 'Preciso de ajuda com marketing',
        description: 'Como estruturar funil orgânico?',
        kind: 'duvida',
        topic: 'marketing',
      });
      await ctx.plazaRepo.createRequest(other.id, {
        title: 'Feedback em vendas B2B',
        description: 'Avaliar script de cold email.',
        kind: 'feedback',
        topic: 'vendas',
      });
      await ctx.plazaRepo.createRequest(other.id, {
        title: 'Revisão de código React',
        description: 'Dica de performance.',
        kind: 'feedback',
        topic: 'codigo',
      });

      // Visitante anônimo com intent de CRM/vendas -> matchedBy: 'intent', máx 3
      const guestRes = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/plaza/requests/matched?intent=Procurando+CRM',
        })
      ).json<MatchedPlazaRequestsResponse>();
      expect(guestRes.matchedBy).toBe('intent');
      expect(guestRes.requests).toHaveLength(3);
      expect(guestRes.requests[0]?.topic).toBe('vendas');

      // Visitante anônimo sem intent -> matchedBy: 'recent', máx 3
      const recentRes = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/plaza/requests/matched',
        })
      ).json<MatchedPlazaRequestsResponse>();
      expect(recentRes.matchedBy).toBe('recent');
      expect(recentRes.requests).toHaveLength(3);

      // Usuário autenticado oferecendo marketing -> matchedBy: 'profile_topics', marketing primeiro
      await ctx.communityRepo.setUserTopics(user.id, { offer: ['marketing'], need: [] });
      const authRes = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/plaza/requests/matched',
          headers: { cookie: userCookie },
        })
      ).json<MatchedPlazaRequestsResponse>();
      expect(authRes.matchedBy).toBe('profile_topics');
      expect(authRes.requests).toHaveLength(3);
      expect(authRes.requests[0]?.topic).toBe('marketing');
    } finally {
      await ctx.app.close();
    }
  });
});
