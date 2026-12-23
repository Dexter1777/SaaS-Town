import cookie from '@fastify/cookie';
import {
  CHAT_BUBBLE_MAX_LENGTH,
  CHAT_MAX_LENGTH,
  CHAT_RADIUS_PX,
  type ChatMessagePayload,
  FLOWCRM_INTERIOR_LAYOUT,
  GUEST_COOKIE_NAME,
  type PlayerPositionCorrectedPayload,
  type RoomId,
  type SafetyBlockUpdatedPayload,
  STREET_ROOM_ID,
} from '@saas-town/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { createSqliteAuthRepository } from '../db/authRepository.js';
import { createDatabase } from '../db/client.js';
import { createSqliteSafetyRepository } from '../db/safetyRepository.js';
import { runSeed } from '../db/seed.js';
import { createSqliteStoreRepository } from '../db/storeRepository.js';
import { ChatService } from '../realtime/chatService.js';
import { type PlayerRecord, PlayerRegistry } from '../realtime/playerRegistry.js';
import { createRealtimeHandlers, type RealtimeTransport } from '../realtime/socketServer.js';
import { registerSafetyRoutes } from '../routes/safety.js';
import { signGuestActorKey } from '../services/guestIdentity.js';

function makePlayerRecord(overrides: Partial<PlayerRecord> = {}): PlayerRecord {
  return {
    socketId: 'sock-1',
    actorKey: 'actor-1',
    displayName: 'Ana',
    skin: 'indigo',
    intentTag: 'Founder',
    roomId: STREET_ROOM_ID,
    x: 200,
    y: 200,
    direction: 'down',
    isMoving: false,
    lastMoveAtMs: Date.now(),
    ...overrides,
  };
}

interface EmittedEvent {
  event: string;
  payload: unknown;
}

function createFakeTransport() {
  const socketEvents = new Map<string, EmittedEvent[]>();
  const socketRooms = new Map<string, Set<RoomId>>();

  const recordEvent = (socketId: string, event: string, payload: unknown) => {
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
      recordEvent(socketId, event, payload);
    },
    emitToRoom(roomId, event, payload, excludeSocketId) {
      for (const [socketId, rooms] of socketRooms.entries()) {
        if (socketId !== excludeSocketId && rooms.has(roomId)) {
          recordEvent(socketId, event, payload);
        }
      }
    },
    emitAll(event, payload) {
      for (const socketId of socketRooms.keys()) {
        recordEvent(socketId, event, payload);
      }
    },
  };

  const getEvents = <T>(socketId: string, eventName: string): T[] =>
    (socketEvents.get(socketId) ?? [])
      .filter((entry) => entry.event === eventName)
      .map((entry) => entry.payload as T);

  const clearEvents = () => {
    socketEvents.clear();
  };

  return { transport, getEvents, clearEvents };
}

describe('safety REST endpoints and authoritative realtime rules', () => {
  it('ChatService enforces rate limit (1 msg/s), 200-char limit, and 80-char bubble truncation', () => {
    const service = new ChatService();
    const sender = makePlayerRecord();

    const first = service.submit(sender, 'Ola pessoal da SaaS Town!', 1_000);
    expect(first.ok).toBe(true);

    const tooFast = service.submit(sender, 'Segunda mensagem rapida', 1_500);
    expect(tooFast.ok).toBe(false);
    if (!tooFast.ok) {
      expect(tooFast.code).toBe('rate_limited');
      expect(tooFast.retryAfterMs).toBe(500);
    }

    const tooLong = service.submit(sender, 'a'.repeat(CHAT_MAX_LENGTH + 1), 3_000);
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) {
      expect(tooLong.code).toBe('invalid_message');
    }

    const longBubbleText = 'mensagem '.repeat(15).trim();
    const truncated = service.submit(sender, longBubbleText, 3_000);
    expect(truncated.ok).toBe(true);
    if (truncated.ok) {
      expect(truncated.message.text).toBe(longBubbleText);
      expect(truncated.message.bubbleText.length).toBeLessThanOrEqual(CHAT_BUBBLE_MAX_LENGTH);
      expect(truncated.message.bubbleText.endsWith('…')).toBe(true);
    }
  });

  it('PlayerRegistry queries room radius accurately with SpatialGrid', () => {
    const registry = new PlayerRegistry();
    registry.upsert(makePlayerRecord({ socketId: 's1', actorKey: 'a1', x: 100, y: 200 }));
    registry.upsert(makePlayerRecord({ socketId: 's2', actorKey: 'a2', x: 200, y: 200 }));
    registry.upsert(makePlayerRecord({ socketId: 's3', actorKey: 'a3', x: 500, y: 200 }));

    const nearby = registry.queryRoomRadius(STREET_ROOM_ID, { x: 100, y: 200 }, CHAT_RADIUS_PX);
    expect(nearby.map((r) => r.actorKey).sort()).toEqual(['a1', 'a2']);
  });

  it('supports anonymous reports and bidirectional block persistence via REST', async () => {
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: true,
    });

    try {
      expect(ctx.realtime).not.toBeNull();

      // Sem cookie -> 401
      const unauthBlock = await ctx.app.inject({
        method: 'POST',
        url: '/api/blocks',
        payload: { blockedKey: 'user-b' },
      });
      expect(unauthBlock.statusCode).toBe(401);

      const guestRes = await ctx.app.inject({ method: 'GET', url: '/api/session/guest' });
      expect(guestRes.statusCode).toBe(200);
      const guestActorKey = guestRes.json<{ actorKey: string }>().actorKey;
      const guestCookie = String(guestRes.headers['set-cookie']).split(';')[0] ?? '';

      const selfBlock = await ctx.app.inject({
        method: 'POST',
        url: '/api/blocks',
        headers: { cookie: guestCookie },
        payload: { blockedKey: guestActorKey },
      });
      expect(selfBlock.statusCode).toBe(400);

      const blockRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/blocks',
        headers: { cookie: guestCookie },
        payload: { blockedKey: 'user-b' },
      });
      expect(blockRes.statusCode).toBe(201);
      expect(await ctx.safetyRepo.isBlockedBetween(guestActorKey, 'user-b')).toBe(true);
      expect(await ctx.safetyRepo.isBlockedBetween('user-b', guestActorKey)).toBe(true);

      const listRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/blocks',
        headers: { cookie: guestCookie },
      });
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json<{ blockedKeys: string[] }>().blockedKeys).toEqual(['user-b']);

      const unblockRes = await ctx.app.inject({
        method: 'DELETE',
        url: '/api/blocks',
        headers: { cookie: guestCookie },
        payload: { blockedKey: 'user-b' },
      });
      expect(unblockRes.statusCode).toBe(200);
      expect(await ctx.safetyRepo.isBlockedBetween(guestActorKey, 'user-b')).toBe(false);

      const reportRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/reports',
        headers: { cookie: guestCookie },
        payload: {
          targetType: 'chat_message',
          targetId: 'msg-123',
          contextSnapshot: 'client forged text',
          reason: 'Spam no chat da rua',
        },
      });
      expect(reportRes.statusCode).toBe(201);
      const reportBody = reportRes.json<{ ok: boolean; id: string }>();
      expect(reportBody.ok).toBe(true);

      const storedReports = await ctx.safetyRepo.listReports();
      expect(storedReports).toHaveLength(1);
      expect(storedReports[0]?.id).toBe(reportBody.id);
      expect(storedReports[0]?.reporterKey).toBe(guestActorKey);
      expect(storedReports[0]?.contextSnapshot).toBe(
        '[mensagem não encontrada no buffer recente do servidor]',
      );
    } finally {
      await ctx.app.close();
    }
  });

  it('enforces chat radius, bidirectional blocks, rate limit, authoritative movement, and room transitions', async () => {
    const client = createDatabase(':memory:');
    const storeRepo = createSqliteStoreRepository(client.db);
    const safetyRepo = createSqliteSafetyRepository(client.db);
    const authRepo = createSqliteAuthRepository(client.db);
    const testSecret = 'test-secret-key-with-at-least-32-chars-0001';
    await runSeed(storeRepo);

    let clockMs = 10_000;
    const fake = createFakeTransport();
    const handlers = createRealtimeHandlers({
      storeRepo,
      safetyRepo,
      transport: fake.transport,
      now: () => clockMs,
    });

    const blockApp = Fastify({ logger: false });
    await blockApp.register(cookie, { secret: testSecret });
    registerSafetyRoutes(blockApp, {
      authRepo,
      safetyRepo,
      cookieSecret: testSecret,
      getChatMessageById: (id) => handlers.getChatMessageById(id),
      onBlockUpdated: (a, b) => handlers.notifyBlockUpdated(a, b),
    });

    const aliceKey = 'guest:alice';
    const bobKey = 'guest:bob';
    const aliceCookie = `${GUEST_COOKIE_NAME}=${signGuestActorKey(aliceKey, testSecret)}`;

    try {
      await handlers.handleJoin('s-alice', {
        actorKey: aliceKey,
        displayName: 'Alice',
        skin: 'indigo',
        intentTag: 'Founder',
      });
      await handlers.handleJoin('s-bob', {
        actorKey: bobKey,
        displayName: 'Bob',
        skin: 'emerald',
        intentTag: 'Agência',
      });
      await handlers.handleJoin('s-carol', {
        actorKey: 'guest:carol',
        displayName: 'Carol',
        skin: 'coral',
        intentTag: 'Visitante',
      });

      // Alice em (100, 200), Bob em (200, 200) -> 100px (<= 320px), Carol em (500, 200) -> 400px (> 320px)
      handlers.registry.move('s-alice', { x: 100, y: 200 }, 'down', false, clockMs);
      handlers.registry.move('s-bob', { x: 200, y: 200 }, 'down', false, clockMs);
      handlers.registry.move('s-carol', { x: 500, y: 200 }, 'down', false, clockMs);
      fake.clearEvents();

      // 1. Raio de chat (320px): Bob recebe, Carol NAO recebe
      const firstSend = await handlers.handleChatSend('s-alice', { text: 'Ola vizinho perto!' });
      expect(firstSend.ok).toBe(true);
      expect(fake.getEvents<ChatMessagePayload>('s-bob', 'chat:message')).toHaveLength(1);
      expect(fake.getEvents<ChatMessagePayload>('s-carol', 'chat:message')).toHaveLength(0);

      // 2. Rate-limit (< 1s)
      clockMs += 500;
      const fastSend = await handlers.handleChatSend('s-alice', { text: 'Spam rapido' });
      expect(fastSend.ok).toBe(false);
      if (!fastSend.ok) {
        expect(fastSend.code).toBe('rate_limited');
      }

      // 3. Bloqueio bidirecional via REST (com notificacao em ambos os lados)
      fake.clearEvents();
      const blockRes = await blockApp.inject({
        method: 'POST',
        url: '/api/blocks',
        headers: { cookie: aliceCookie },
        payload: { blockedKey: bobKey },
      });
      expect(blockRes.statusCode).toBe(201);
      expect(
        fake.getEvents<SafetyBlockUpdatedPayload>('s-alice', 'safety:block_updated')[0]
          ?.blockedActorKeys,
      ).toEqual([bobKey]);
      expect(
        fake.getEvents<SafetyBlockUpdatedPayload>('s-bob', 'safety:block_updated')[0]
          ?.blockedActorKeys,
      ).toEqual([aliceKey]);

      fake.clearEvents();
      clockMs += 1_500;
      await handlers.handleChatSend('s-alice', { text: 'Voce nao deve ver' });
      await handlers.handleChatSend('s-bob', { text: 'Nem voce deve ver' });
      expect(
        fake
          .getEvents<ChatMessagePayload>('s-bob', 'chat:message')
          .filter((m) => m.senderKey === aliceKey),
      ).toHaveLength(0);
      expect(
        fake
          .getEvents<ChatMessagePayload>('s-alice', 'chat:message')
          .filter((m) => m.senderKey === bobKey),
      ).toHaveLength(0);

      // Desbloqueio restaura entrega
      await blockApp.inject({
        method: 'DELETE',
        url: '/api/blocks',
        headers: { cookie: aliceCookie },
        payload: { blockedKey: bobKey },
      });
      fake.clearEvents();
      clockMs += 1_500;
      await handlers.handleChatSend('s-alice', { text: 'Voltou!' });
      expect(fake.getEvents<ChatMessagePayload>('s-bob', 'chat:message')).toHaveLength(1);

      // 4. Movimento autoritativo: sair dos limites dispara player:position_corrected
      fake.clearEvents();
      clockMs += 100;
      handlers.handleMove('s-alice', {
        x: 5000,
        y: -500,
        direction: 'right',
        isMoving: true,
      });
      const outCorrections = fake.getEvents<PlayerPositionCorrectedPayload>(
        's-alice',
        'player:position_corrected',
      );
      expect(outCorrections).toHaveLength(1);
      expect(outCorrections[0]?.reason).toBe('bounds');
      expect(outCorrections[0]?.x).toBeGreaterThanOrEqual(0);
      expect(outCorrections[0]?.x).toBeLessThanOrEqual(768);
      expect(outCorrections[0]?.y).toBeGreaterThanOrEqual(0);
      expect(outCorrections[0]?.y).toBeLessThanOrEqual(480);

      // 5. Rejeitar entrada em loja inexistente (todas as 4 demo agora tem interior na Fase 4)
      const missingAck = await handlers.handleEnterStore('s-alice', {
        storeSlug: 'loja-inexistente',
      });
      expect(missingAck.ok).toBe(false);

      const mailsparkAck = await handlers.handleEnterStore('s-alice', { storeSlug: 'mailspark' });
      expect(mailsparkAck.ok).toBe(true);

      // 6. Entrar na FlowCRM -> store:flowcrm, testar divisoria de vidro, e sair
      const enterAck = await handlers.handleEnterStore('s-alice', { storeSlug: 'flowcrm' });
      expect(enterAck.ok).toBe(true);
      if (enterAck.ok) {
        expect(enterAck.self.roomId).toBe('store:flowcrm');
        expect(enterAck.self.x).toBe(FLOWCRM_INTERIOR_LAYOUT.spawn.x);
        expect(enterAck.self.y).toBe(FLOWCRM_INTERIOR_LAYOUT.spawn.y);
      }

      // Encostar na divisoria esquerda (y=128) e tentar atravessar para y=80
      fake.clearEvents();
      handlers.registry.move('s-alice', { x: 80, y: 136 }, 'up', false, clockMs);
      clockMs += 500;
      handlers.handleMove('s-alice', { x: 80, y: 80, direction: 'up', isMoving: true });
      const wallCorrections = fake.getEvents<PlayerPositionCorrectedPayload>(
        's-alice',
        'player:position_corrected',
      );
      expect(wallCorrections).toHaveLength(1);
      expect(wallCorrections[0]?.roomId).toBe('store:flowcrm');
      expect(wallCorrections[0]?.y).toBeGreaterThanOrEqual(128);

      const exitAck = await handlers.handleExitStore('s-alice');
      expect(exitAck.ok).toBe(true);
      if (exitAck.ok) {
        expect(exitAck.self.roomId).toBe(STREET_ROOM_ID);
      }

      // 7. Disconnect limpa registro
      handlers.handleDisconnect('s-carol');
      expect(handlers.registry.getTotalCount()).toBe(2);
    } finally {
      await blockApp.close();
      client.close();
    }
  });
});
