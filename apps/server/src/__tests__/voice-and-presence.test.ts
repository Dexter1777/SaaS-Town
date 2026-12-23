import {
  type OfficePresencePayload,
  officeVoiceRoomId,
  plazaVoiceRoomId,
  type RoomId,
  type VoiceConfigResponse,
  type VoiceInvitePayload,
  type VoiceRoomStatePayload,
} from '@saas-town/shared';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { createDatabase } from '../db/client.js';
import { createSqliteSafetyRepository } from '../db/safetyRepository.js';
import { runSeed } from '../db/seed.js';
import { createSqliteStoreRepository } from '../db/storeRepository.js';
import { createRealtimeHandlers, type RealtimeTransport } from '../realtime/socketServer.js';
import { buildVoiceConfig } from '../routes/voice.js';

interface EmittedEvent {
  event: string;
  payload: unknown;
}

function createFakeTransport() {
  const socketEvents = new Map<string, EmittedEvent[]>();
  const socketRooms = new Map<string, Set<RoomId>>();
  const broadcastEvents: EmittedEvent[] = [];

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
      broadcastEvents.push({ event, payload });
      for (const socketId of socketRooms.keys()) {
        recordEvent(socketId, event, payload);
      }
    },
  };

  const getEvents = <T>(socketId: string, eventName: string): T[] =>
    (socketEvents.get(socketId) ?? [])
      .filter((entry) => entry.event === eventName)
      .map((entry) => entry.payload as T);

  const getBroadcasts = <T>(eventName: string): T[] =>
    broadcastEvents.filter((entry) => entry.event === eventName).map((entry) => entry.payload as T);

  const clearEvents = () => {
    socketEvents.clear();
    broadcastEvents.length = 0;
  };

  return { transport, getEvents, getBroadcasts, clearEvents };
}

describe('voice config, authoritative VoiceManager, and office presence', () => {
  it('GET /api/voice/config returns STUN default and activates forceRelay only when TURN is configured', async () => {
    const noTurn = buildVoiceConfig({ VOICE_FORCE_TURN: 'true' });
    expect(noTurn.turnConfigured).toBe(false);
    expect(noTurn.forceRelay).toBe(false);
    expect(noTurn.iceServers[0]?.urls).toEqual(['stun:stun.l.google.com:19302']);
    expect(noTurn.privacyNotice.toLowerCase()).toContain('ip');

    const withTurn = buildVoiceConfig({
      TURN_URLS: 'turn:turn.example.com:3478',
      TURN_USERNAME: 'u',
      TURN_CREDENTIAL: 'p',
      VOICE_FORCE_TURN: 'true',
    });
    expect(withTurn.turnConfigured).toBe(true);
    expect(withTurn.forceRelay).toBe(true);
    expect(withTurn.iceServers).toHaveLength(2);

    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
    });
    try {
      const res = await ctx.app.inject({ method: 'GET', url: '/api/voice/config' });
      expect(res.statusCode).toBe(200);
      expect(res.json<VoiceConfigResponse>().privacyNotice).toContain('Não há gravação');
    } finally {
      await ctx.app.close();
    }
  });

  it('enforces auth, max 5 participants, bidirectional blocks, invite preview, decline, switch, moved_away, voice_call report, and office presence', async () => {
    const client = createDatabase(':memory:');
    const storeRepo = createSqliteStoreRepository(client.db);
    const safetyRepo = createSqliteSafetyRepository(client.db);
    await runSeed(storeRepo);

    // Create real store owned by user-u1 for "De plantão" presence test
    const realStore = await storeRepo.createFounderStore('u1', 2, {
      name: 'VoiceCRM',
      slug: 'voicecrm',
      streetId: 'vendas-marketing',
      lotIndex: 1,
      category: 'CRM',
      accentColor: '#3b82f6',
      tagline: 'CRM com suporte ao vivo.',
      description: 'Teste de presenca de plantao no escritorio.',
      websiteUrl: 'https://example.com/voicecrm',
    });
    await storeRepo.applyAdminStoreAction(Number.parseInt(realStore.id, 10), 'approve');

    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
    });

    const fake = createFakeTransport();
    let clockMs = 10_000;
    const handlers = createRealtimeHandlers({
      storeRepo,
      safetyRepo,
      transport: fake.transport,
      now: () => clockMs,
    });

    try {
      const mesa1 = plazaVoiceRoomId('mesa-1');
      const mesa2 = plazaVoiceRoomId('mesa-2');
      const office = officeVoiceRoomId('voicecrm');

      // Anonymous socket blocked from voice
      await handlers.handleJoin('s-anon', {
        actorKey: 'anon-1',
        displayName: 'Anonimo',
        skin: 'indigo',
        intentTag: 'Visitante',
      });
      handlers.registry.move('s-anon', { x: 240, y: 594 }, 'up', false, clockMs);
      await handlers.voiceManager.handleAccept('s-anon', { voiceRoomId: mesa1 });
      expect(fake.getEvents<{ code: string }>('s-anon', 'voice:error')[0]?.code).toBe(
        'AUTH_REQUIRED',
      );

      // Join 6 authenticated users near Mesa de Voz 1 (interactX: 240, interactY: 594)
      for (let i = 1; i <= 6; i += 1) {
        await handlers.handleJoin(
          `s-u${i}`,
          {
            actorKey: `u${i}`,
            displayName: `User${i}`,
            skin: 'emerald',
            intentTag: 'Founder',
          },
          { id: `u${i}`, displayName: `User${i}`, role: 'member', emailVerified: true },
        );
        handlers.registry.move(`s-u${i}`, { x: 240, y: 594 }, 'up', false, clockMs);
      }
      fake.clearEvents();

      // Users 1..5 join mesa-1; User 6 gets ROOM_FULL
      for (let i = 1; i <= 5; i += 1) {
        await handlers.voiceManager.handleAccept(`s-u${i}`, { voiceRoomId: mesa1 });
      }
      expect(handlers.voiceManager.getRoomParticipants(mesa1)).toHaveLength(5);

      await handlers.voiceManager.handleAccept('s-u6', { voiceRoomId: mesa1 });
      expect(fake.getEvents<{ code: string }>('s-u6', 'voice:error')[0]?.code).toBe('ROOM_FULL');

      // User 5 switches to mesa-2 -> leaves mesa-1 with reason 'switched'
      fake.clearEvents();
      handlers.registry.move('s-u5', { x: 528, y: 594 }, 'up', false, clockMs);
      await handlers.voiceManager.handleAccept('s-u5', { voiceRoomId: mesa2 });
      expect(
        fake
          .getEvents<{ actorKey: string; reason: string }>('s-u1', 'voice:participant_left')
          .some((e) => e.actorKey === 'u5' && e.reason === 'switched'),
      ).toBe(true);

      // Invite preview & decline: u1 invites u6 to mesa-1
      fake.clearEvents();
      await handlers.voiceManager.handleInvite('s-u1', {
        voiceRoomId: mesa1,
        targetActorKey: 'u6',
      });
      const invite = fake.getEvents<VoiceInvitePayload>('s-u6', 'voice:invite')[0];
      expect(invite).toBeDefined();
      expect(invite?.participants).toHaveLength(4);
      handlers.voiceManager.handleDecline('s-u6', {
        inviteId: invite?.inviteId ?? '',
        voiceRoomId: mesa1,
      });
      expect(
        fake.getEvents<{ byDisplayName: string }>('s-u1', 'voice:declined')[0]?.byDisplayName,
      ).toBe('User6');

      // Bidirectional block drops active voice call immediately (reason: 'blocked')
      fake.clearEvents();
      await safetyRepo.createBlock('u1', 'u2');
      await handlers.notifyBlockUpdated('u1', 'u2');
      expect(
        fake
          .getEvents<{ actorKey: string; reason: string }>('s-u1', 'voice:participant_left')
          .some((e) => e.actorKey === 'u2' && e.reason === 'blocked'),
      ).toBe(true);
      expect(
        fake
          .getEvents<{ actorKey: string; reason: string }>('s-u2', 'voice:participant_left')
          .some((e) => e.actorKey === 'u2' && e.reason === 'blocked'),
      ).toBe(true);

      // Blocked user cannot re-enter room with blocker
      fake.clearEvents();
      await handlers.voiceManager.handleAccept('s-u2', { voiceRoomId: mesa1 });
      expect(fake.getEvents<{ code: string }>('s-u2', 'voice:error')[0]?.code).toBe('BLOCKED');

      // Moving > 96 px away from Mesa 1 triggers moved_away
      fake.clearEvents();
      clockMs += 1_000;
      handlers.registry.move('s-u3', { x: 240, y: 594 }, 'up', false, clockMs);
      // Step directly to verify auto-disconnect
      handlers.handleMove('s-u3', { x: 400, y: 594, direction: 'right', isMoving: true });
      clockMs += 1_000;
      handlers.handleMove('s-u3', { x: 420, y: 594, direction: 'right', isMoving: true });
      expect(
        fake
          .getEvents<{ actorKey: string; reason: string }>('s-u1', 'voice:participant_left')
          .some((e) => e.actorKey === 'u3' && e.reason === 'moved_away'),
      ).toBe(true);

      // Voice call report without audio (metadata only)
      const voiceReportRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/reports',
        payload: {
          reporterKey: 'u1',
          targetType: 'voice_call',
          targetId: mesa1,
          contextSnapshot: JSON.stringify({ roomId: mesa1, participants: ['u1', 'u4'] }),
          reason: 'Conduta inadequada na chamada',
        },
      });
      expect(voiceReportRes.statusCode).toBe(201);

      // Office presence ("De plantão") when owner u1 enters store:voicecrm and walks into office area
      fake.clearEvents();
      const enterAck = await handlers.handleEnterStore('s-u1', { storeSlug: 'voicecrm' });
      expect(enterAck.ok).toBe(true);
      expect(
        fake
          .getBroadcasts<OfficePresencePayload>('office:presence_changed')
          .some((p) => p.storeSlug === 'voicecrm' && p.ownerOnline && !p.inOfficeArea),
      ).toBe(true);

      // Move u1 into office area (y <= 112)
      fake.clearEvents();
      handlers.registry.move('s-u1', { x: 240, y: 120 }, 'up', true, clockMs);
      clockMs += 500;
      handlers.handleMove('s-u1', { x: 240, y: 96, direction: 'up', isMoving: true });
      await new Promise((r) => setTimeout(r, 20));
      expect(
        fake
          .getBroadcasts<OfficePresencePayload>('office:presence_changed')
          .some((p) => p.storeSlug === 'voicecrm' && p.ownerOnline && p.inOfficeArea),
      ).toBe(true);

      // u1 joins office voice room, then exits store -> leaves voice + clears presence
      await handlers.voiceManager.handleAccept('s-u1', { voiceRoomId: office });
      expect(
        fake.getEvents<VoiceRoomStatePayload>('s-u1', 'voice:room_state')[0]?.voiceRoomId,
      ).toBe(office);

      fake.clearEvents();
      await handlers.handleExitStore('s-u1');
      expect(handlers.voiceManager.getActorRoom('u1')).toBeUndefined();
      expect(
        fake
          .getBroadcasts<OfficePresencePayload>('office:presence_changed')
          .some((p) => p.storeSlug === 'voicecrm' && !p.ownerOnline),
      ).toBe(true);
    } finally {
      await ctx.app.close();
      client.close();
    }
  });
});
