import {
  type RoomId,
  STREET_ROOM_ID,
  streetVoiceRoomId,
  type VoiceRoomStatePayload,
} from '@saas-town/shared';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { createDatabase } from '../db/client.js';
import { createSqliteSafetyRepository } from '../db/safetyRepository.js';
import { saasStores } from '../db/schema.js';
import { runSeed } from '../db/seed.js';
import { createSqliteStoreRepository } from '../db/storeRepository.js';
import { createRealtimeHandlers, type RealtimeTransport } from '../realtime/socketServer.js';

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

  const clearEvents = () => socketEvents.clear();

  return { transport, getEvents, clearEvents };
}

describe('embeddable live SVG badge and ad-hoc street voice', () => {
  it('GET /embed/badge/:slug returns valid SVG switching online/offline status, sets cache header, and escapes XSS', async () => {
    const client = createDatabase(':memory:');
    const storeRepo = createSqliteStoreRepository(client.db);
    await runSeed(storeRepo);

    let online = false;
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      enableBillboardTimer: false,
    });

    // Inject route-testing fastify app with controlled office presence
    const Fastify = (await import('fastify')).default;
    const { registerBadgeRoutes } = await import('../routes/badge.js');
    const badgeApp = Fastify({ logger: false });
    registerBadgeRoutes(badgeApp, {
      storeRepo,
      getOfficePresence: (slug) =>
        slug === 'flowcrm' && online
          ? {
              storeSlug: 'flowcrm',
              ownerOnline: true,
              inOfficeArea: true,
              ownerDisplayName: 'Founder',
            }
          : undefined,
    });

    try {
      const offlineRes = await badgeApp.inject({ method: 'GET', url: '/embed/badge/flowcrm' });
      expect(offlineRes.statusCode).toBe(200);
      expect(offlineRes.headers['content-type']).toContain('image/svg+xml');
      expect(offlineRes.headers['cache-control']).toBe('public, max-age=15');
      expect(offlineRes.headers['x-content-type-options']).toBe('nosniff');
      expect(offlineRes.body).toContain('Loja aberta 24/7');
      expect(offlineRes.body).toContain('FlowCRM');

      online = true;
      const onlineRes = await badgeApp.inject({ method: 'GET', url: '/embed/badge/flowcrm' });
      expect(onlineRes.statusCode).toBe(200);
      expect(onlineRes.body).toContain('Escritório online');

      // XSS escape test
      client.db
        .insert(saasStores)
        .values({
          slug: 'xss-badge',
          name: '<script>alert("xss")</script>',
          tagline: 'Tagline',
          description: 'Descricao segura',
          highlightsJson: '[]',
          streetId: 'vendas-marketing',
          streetName: 'Vendas & Marketing',
          lotIndex: null,
          category: 'Teste',
          websiteUrl: 'https://example.com/xss',
          demoUrl: null,
          accentColor: '#3b82f6',
          isDemo: true,
          couponDescription: null,
          hasInterior: false,
          facadeStyle: 'brick',
          status: 'approved',
        })
        .run();

      const xssRes = await badgeApp.inject({ method: 'GET', url: '/embed/badge/xss-badge' });
      expect(xssRes.statusCode).toBe(200);
      expect(xssRes.body).not.toContain('<script>alert("xss")</script>');
      expect(xssRes.body).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');

      const missingRes = await badgeApp.inject({ method: 'GET', url: '/embed/badge/nao-existe' });
      expect(missingRes.statusCode).toBe(404);
    } finally {
      await badgeApp.close();
      await ctx.app.close();
      client.close();
    }
  });

  it('supports ad-hoc street voice persisting across >200px movement, enforcing max 5 and bidirectional blocks, plus district teleport', async () => {
    const client = createDatabase(':memory:');
    const storeRepo = createSqliteStoreRepository(client.db);
    const safetyRepo = createSqliteSafetyRepository(client.db);
    await runSeed(storeRepo);

    const fake = createFakeTransport();
    let clockMs = 10_000;
    const handlers = createRealtimeHandlers({
      storeRepo,
      safetyRepo,
      transport: fake.transport,
      features: {
        streetVoice: true,
        coupons: false,
        privateLeads: false,
        conversionMetrics: false,
      },
      now: () => clockMs,
    });

    try {
      const streetCall = streetVoiceRoomId('call-abc');

      for (let i = 1; i <= 6; i += 1) {
        await handlers.handleJoin(
          `s-u${i}`,
          { actorKey: `u${i}`, displayName: `User${i}`, skin: 'indigo', intentTag: 'Founder' },
          { id: `u${i}`, displayName: `User${i}`, role: 'member', emailVerified: true },
        );
      }

      // Join 1..5 into street ad-hoc voice room; 6th gets ROOM_FULL
      for (let i = 1; i <= 5; i += 1) {
        await handlers.voiceManager.handleAccept(`s-u${i}`, { voiceRoomId: streetCall });
      }
      expect(
        fake.getEvents<VoiceRoomStatePayload>('s-u1', 'voice:room_state')[0]?.voiceRoomId,
      ).toBe(streetCall);

      await handlers.voiceManager.handleAccept('s-u6', { voiceRoomId: streetCall });
      expect(fake.getEvents<{ code: string }>('s-u6', 'voice:error')[0]?.code).toBe('ROOM_FULL');

      // Moving > 200 px across street:main does NOT disconnect ad-hoc street voice
      fake.clearEvents();
      handlers.registry.move('s-u1', { x: 200, y: 300 }, 'right', true, clockMs);
      clockMs += 3_000;
      handlers.handleMove('s-u1', { x: 520, y: 300, direction: 'right', isMoving: true });
      expect(handlers.voiceManager.getActorRoom('u1')).toBe(streetCall);
      expect(fake.getEvents('s-u1', 'voice:participant_left')).toHaveLength(0);

      // Bidirectional block drops active street voice call
      await safetyRepo.createBlock('u1', 'u2');
      await handlers.notifyBlockUpdated('u1', 'u2');
      expect(handlers.voiceManager.getActorRoom('u2')).toBeUndefined();

      // District teleport moves player to IA & Dados and updates districtOnlineCounts
      const tpAck = await handlers.handleTeleportDistrict('s-u1', { districtId: 'ia-dados' });
      expect(tpAck.ok).toBe(true);
      if (tpAck.ok) {
        expect(tpAck.self.roomId).toBe(STREET_ROOM_ID);
      }
      expect(handlers.getDistrictOnlineCounts()['ia-dados']).toBeGreaterThanOrEqual(1);
    } finally {
      client.close();
    }
  });
});
