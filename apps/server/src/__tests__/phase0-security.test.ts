import type {
  AdminReportItem,
  FeatureFlags,
  FounderStoreRecord,
  ModerationKickedPayload,
  PlayerRateLimitedPayload,
  PublicStoreDetail,
  RoomId,
  StoreRemovedPayload,
} from '@saas-town/shared';
import {
  GUEST_COOKIE_NAME,
  PROFILE_UPDATE_RATE_LIMIT_MS,
  plazaVoiceRoomId,
  streetVoiceRoomId,
  TELEPORT_RATE_LIMIT_MS,
  VOICE_INVITE_RATE_LIMIT_MS,
} from '@saas-town/shared';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { assertProductionEnv, parseTrustProxy, resolveSocketClientIp } from '../config/features.js';
import { createDatabase } from '../db/client.js';
import { createSqliteSafetyRepository } from '../db/safetyRepository.js';
import { moderationSanctions } from '../db/schema.js';
import { runSeed } from '../db/seed.js';
import { createSqliteStoreRepository } from '../db/storeRepository.js';
import { createRealtimeHandlers, type RealtimeTransport } from '../realtime/socketServer.js';
import { hashPassword } from '../services/authService.js';
import { createEmailService, type EmailService } from '../services/emailService.js';
import { verifyGuestActorKey } from '../services/guestIdentity.js';

function getCookieHeader(headers: Record<string, unknown>, name: string): string {
  const raw = headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const found = list.find((item) => String(item).startsWith(`${name}=`));
  if (!found) {
    throw new Error(`Missing cookie ${name}`);
  }
  return String(found).split(';')[0] ?? '';
}

function createFakeTransport() {
  const socketEvents = new Map<string, Array<{ event: string; payload: unknown }>>();
  const socketRooms = new Map<string, Set<RoomId>>();
  const disconnected: string[] = [];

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
    disconnectSocket(socketId) {
      disconnected.push(socketId);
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

  return { transport, getEvents, disconnected, clear: () => socketEvents.clear() };
}

describe('Phase 0 — Segurança e Limpeza (0.1–0.5)', () => {
  it('0.1: enforces production boot checks, silences token logs in production, and parses trustProxy', async () => {
    expect(() =>
      assertProductionEnv({ NODE_ENV: 'production', COOKIE_SECRET: 'short', SMTP_HOST: 'smtp' }),
    ).toThrow(/COOKIE_SECRET/);
    expect(() =>
      assertProductionEnv({
        NODE_ENV: 'production',
        COOKIE_SECRET: 'x'.repeat(32),
      }),
    ).toThrow(/SMTP_HOST/);
    expect(() =>
      assertProductionEnv({
        NODE_ENV: 'production',
        COOKIE_SECRET: 'x'.repeat(32),
        SMTP_HOST: 'smtp.example.com',
      }),
    ).not.toThrow();

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const prodEmail = createEmailService({ NODE_ENV: 'production' });
      await expect(
        prodEmail.sendVerificationEmail({
          to: 'user@example.com',
          displayName: 'User',
          token: 'secret-token-never-log',
          verifyUrl: 'https://example.com/verify?token=secret-token-never-log',
        }),
      ).rejects.toThrow(/SMTP_HOST/);
      expect(infoSpy).not.toHaveBeenCalled();
    } finally {
      infoSpy.mockRestore();
    }

    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy('127.0.0.1')).toBe('127.0.0.1');
    const hopFn = parseTrustProxy('2');
    expect(typeof hopFn).toBe('function');
    if (typeof hopFn === 'function') {
      expect(hopFn('10.0.0.1', 1)).toBe(true);
      expect(hopFn('10.0.0.1', 2)).toBe(true);
      expect(hopFn('10.0.0.1', 3)).toBe(false);
    }

    // Socket.IO client IP respects TRUST_PROXY when reading x-forwarded-for
    expect(resolveSocketClientIp('10.0.0.1', '203.0.113.5, 10.0.0.2', 'false')).toBe('10.0.0.1');
    expect(resolveSocketClientIp('10.0.0.1', '203.0.113.5, 10.0.0.2', 'true')).toBe('203.0.113.5');
    expect(resolveSocketClientIp('10.0.0.1', '203.0.113.5, 198.51.100.7', '1')).toBe(
      '198.51.100.7',
    );
    expect(resolveSocketClientIp('10.0.0.1', '203.0.113.5, 198.51.100.7', '2')).toBe('203.0.113.5');
    expect(resolveSocketClientIp('127.0.0.1', '203.0.113.9', '127.0.0.1')).toBe('203.0.113.9');
    expect(resolveSocketClientIp('192.0.2.5', '203.0.113.9', '127.0.0.1')).toBe('192.0.2.5');
  });

  it('0.1: mints signed HttpOnly st_guest cookie, rejects tampered cookies, ignores spoofed blockerKey & actorKey, and rate-limits analytics', async () => {
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      cookieSecret: 'test-cookie-secret-with-more-than-32-chars',
      logger: false,
      enableRealtime: false,
    });

    try {
      const guestRes = await ctx.app.inject({ method: 'GET', url: '/api/session/guest' });
      expect(guestRes.statusCode).toBe(200);
      const setCookieRaw = String(guestRes.headers['set-cookie']);
      expect(setCookieRaw).toContain(`${GUEST_COOKIE_NAME}=`);
      expect(setCookieRaw.toLowerCase()).toContain('httponly');
      expect(setCookieRaw.toLowerCase()).toContain('samesite=lax');

      const guestCookie = getCookieHeader(guestRes.headers, GUEST_COOKIE_NAME);
      const guestActorKey = guestRes.json<{ actorKey: string }>().actorKey;
      expect(guestActorKey.startsWith('guest:')).toBe(true);

      const rawVal = guestCookie.slice(`${GUEST_COOKIE_NAME}=`.length);
      expect(verifyGuestActorKey(rawVal, ctx.cookieSecret)).toBe(guestActorKey);
      expect(verifyGuestActorKey(`${rawVal}00`, ctx.cookieSecret)).toBeNull();

      // Tampered cookie -> 401 on /api/blocks
      const tamperedRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/blocks',
        headers: { cookie: `${GUEST_COOKIE_NAME}=${rawVal.slice(0, -2)}ff` },
      });
      expect(tamperedRes.statusCode).toBe(401);

      // Client-sent blockerKey is ignored; block belongs to signed cookie identity
      const blockRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/blocks',
        headers: { cookie: guestCookie },
        payload: { blockerKey: 'victim-spoof', blockedKey: 'target-user' },
      });
      expect(blockRes.statusCode).toBe(201);
      expect(await ctx.safetyRepo.listBlockedKeys(guestActorKey)).toEqual(['target-user']);
      expect(await ctx.safetyRepo.listBlockedKeys('victim-spoof')).toEqual([]);

      // Aceite 0.1: User B with own valid cookie cannot read or delete User A's block
      const userBRes = await ctx.app.inject({ method: 'GET', url: '/api/session/guest' });
      const userBCookie = getCookieHeader(userBRes.headers, GUEST_COOKIE_NAME);
      const bReadA = await ctx.app.inject({
        method: 'GET',
        url: `/api/blocks?actorKey=${encodeURIComponent(guestActorKey)}`,
        headers: { cookie: userBCookie },
      });
      expect(bReadA.statusCode).toBe(200);
      expect(bReadA.json<{ blockedKeys: string[] }>().blockedKeys).toEqual([]);

      const bDeleteA = await ctx.app.inject({
        method: 'DELETE',
        url: '/api/blocks',
        headers: { cookie: userBCookie },
        payload: { blockerKey: guestActorKey, blockedKey: 'target-user' },
      });
      expect(bDeleteA.statusCode).toBe(200);
      expect(await ctx.safetyRepo.listBlockedKeys(guestActorKey)).toEqual(['target-user']);

      // Analytics rate limit (30/min)
      let hit429 = false;
      for (let i = 0; i < 32; i += 1) {
        const res = await ctx.app.inject({
          method: 'POST',
          url: '/api/stores/flowcrm/analytics',
          headers: { cookie: guestCookie },
          payload: { eventType: 'visit', actorKey: `spoof-${i}` },
        });
        if (res.statusCode === 429) {
          hit429 = true;
          break;
        }
      }
      expect(hit429).toBe(true);
    } finally {
      await ctx.app.close();
    }
  });

  it('0.2: enforces reserved names, server-side chat report snapshot, admin kick/suspend & ip_hash retention, emailVerified voice gate, and rate limits', async () => {
    const client = createDatabase(':memory:');
    const storeRepo = createSqliteStoreRepository(client.db);
    const safetyRepo = createSqliteSafetyRepository(client.db, 24);
    await runSeed(storeRepo);

    const fake = createFakeTransport();
    let clockMs = 100_000;
    const handlers = createRealtimeHandlers({
      storeRepo,
      safetyRepo,
      transport: fake.transport,
      features: {
        streetVoice: false,
        coupons: false,
        privateLeads: false,
        conversionMetrics: false,
      },
      now: () => clockMs,
    });

    try {
      // Join with reserved display name falls back to Visitante, and serverRole is server-assigned
      const joinBadName = await handlers.handleJoin('s-bad', {
        actorKey: 'guest:bad',
        displayName: 'Admin',
        skin: 'indigo',
        intentTag: 'Visitante',
      });
      expect(joinBadName.ok).toBe(true);
      if (joinBadName.ok) {
        expect(joinBadName.self.displayName).toBe('Visitante');
        expect(joinBadName.self.serverRole).toBeNull();
      }

      // Join admin user -> serverRole === 'admin'
      const adminJoin = await handlers.handleJoin(
        's-admin',
        { actorKey: 'ignored', displayName: 'Equipe', skin: 'emerald', intentTag: 'Staff' },
        { id: 'admin-1', displayName: 'Equipe', role: 'admin', emailVerified: true },
      );
      expect(adminJoin.ok).toBe(true);
      if (adminJoin.ok) {
        expect(adminJoin.self.actorKey).toBe('admin-1');
        expect(adminJoin.self.serverRole).toBe('admin');
      }

      // Reserved displayName rejected on updateProfile preserving previous name
      const updateReserved = handlers.handleUpdateProfile('s-bad', { displayName: 'Moderador' });
      expect(updateReserved.ok).toBe(false);
      expect(handlers.registry.getBySocket('s-bad')?.displayName).toBe('Visitante');

      // Profile update rate limit
      const okUpdate = handlers.handleUpdateProfile('s-bad', { displayName: 'Maria Silva' });
      expect(okUpdate.ok).toBe(true);
      clockMs += PROFILE_UPDATE_RATE_LIMIT_MS - 100;
      const fastUpdate = handlers.handleUpdateProfile('s-bad', { displayName: 'Maria S.' });
      expect(fastUpdate.ok).toBe(false);
      expect(
        fake
          .getEvents<PlayerRateLimitedPayload>('s-bad', 'player:rate_limited')
          .some((e) => e.action === 'profile'),
      ).toBe(true);

      // Teleport rate limit
      clockMs += 5_000;
      const tp1 = await handlers.handleTeleportDistrict('s-bad', { districtId: 'ia-dados' });
      expect(tp1.ok).toBe(true);
      clockMs += TELEPORT_RATE_LIMIT_MS - 200;
      const tp2 = await handlers.handleTeleportDistrict('s-bad', {
        districtId: 'dev-produto',
      });
      expect(tp2.ok).toBe(false);
      expect(
        fake
          .getEvents<PlayerRateLimitedPayload>('s-bad', 'player:rate_limited')
          .some((e) => e.action === 'teleport'),
      ).toBe(true);

      // Unverified email blocked from voice
      await handlers.handleJoin(
        's-unver',
        { actorKey: 'u-unver', displayName: 'Lucas', skin: 'coral', intentTag: 'Visitante' },
        { id: 'u-unver', displayName: 'Lucas', role: 'member', emailVerified: false },
      );
      handlers.registry.move('s-unver', { x: 240, y: 594 }, 'up', false, clockMs);
      await handlers.voiceManager.handleAccept('s-unver', {
        voiceRoomId: plazaVoiceRoomId('mesa-1'),
      });
      expect(fake.getEvents<{ code: string }>('s-unver', 'voice:error')[0]?.code).toBe(
        'AUTH_REQUIRED',
      );

      // Street voice disabled by default feature flag
      await handlers.handleJoin(
        's-ver',
        { actorKey: 'u-ver', displayName: 'Julia', skin: 'teal', intentTag: 'Founder' },
        { id: 'u-ver', displayName: 'Julia', role: 'member', emailVerified: true },
      );
      fake.clear();
      await handlers.voiceManager.handleAccept('s-ver', {
        voiceRoomId: streetVoiceRoomId('call-1'),
      });
      expect(fake.getEvents<{ code: string }>('s-ver', 'voice:error')[0]?.code).toBe(
        'INVALID_ZONE',
      );

      // Voice invite rate limit
      handlers.registry.move('s-ver', { x: 240, y: 594 }, 'up', false, clockMs);
      handlers.registry.move('s-admin', { x: 240, y: 594 }, 'up', false, clockMs);
      fake.clear();
      await handlers.voiceManager.handleInvite('s-ver', {
        voiceRoomId: plazaVoiceRoomId('mesa-1'),
        targetActorKey: 'admin-1',
      });
      clockMs += VOICE_INVITE_RATE_LIMIT_MS - 500;
      await handlers.voiceManager.handleInvite('s-ver', {
        voiceRoomId: plazaVoiceRoomId('mesa-1'),
        targetActorKey: 'admin-1',
      });
      expect(
        fake
          .getEvents<PlayerRateLimitedPayload>('s-ver', 'player:rate_limited')
          .some((e) => e.action === 'voice_invite'),
      ).toBe(true);

      // Chat buffer captures real message text + senderKey
      clockMs += 5_000;
      const sent = await handlers.handleChatSend('s-bad', { text: 'Texto real ofensivo' });
      expect(sent.ok).toBe(true);
      if (sent.ok) {
        const buffered = handlers.getChatMessageById(sent.message.id);
        expect(buffered?.text).toBe('Texto real ofensivo');
        expect(buffered?.senderKey).toBe('guest:bad');
      }

      // Kick active socket
      const kickedCount = handlers.kickActorSockets('guest:bad', {
        action: 'kick',
        reason: 'Conduta inadequada',
        expiresAt: null,
      });
      expect(kickedCount).toBe(1);
      expect(fake.disconnected).toContain('s-bad');
      expect(fake.getEvents<ModerationKickedPayload>('s-bad', 'moderation:kicked')[0]?.reason).toBe(
        'Conduta inadequada',
      );

      // Sanction ip_hash purge after expiration/retention
      const sanction = await safetyRepo.createSanction({
        targetActorKey: 'guest:banned',
        ipHash: 'deadbeef12345678',
        action: 'suspend',
        reason: 'Spam severo',
        expiresAt: new Date(Date.now() - 1000).toISOString(),
        createdBy: 'admin-1',
      });
      expect(sanction.action).toBe('suspend');
      const purged = await safetyRepo.purgeExpiredIpHashes(24);
      expect(purged).toBe(1);
      const row = client.db.select().from(moderationSanctions).get();
      expect(row?.ipHash).toBeNull();
    } finally {
      client.close();
    }
  });

  it('0.2 + 0.3 + 0.4: enforces default feature flags, rejects store with reason & email, protects approved logo via pending_changes, and resolves chat report with suspend', async () => {
    const decisionEmails: Array<{
      to: string;
      decision: 'approved' | 'rejected';
      reason?: string;
    }> = [];
    const emailSpy: EmailService = {
      async sendVerificationEmail() {},
      async sendPasswordResetEmail() {},
      async sendNewLeadEmail() {},
      async sendStoreDecisionEmail(payload) {
        decisionEmails.push({
          to: payload.to,
          decision: payload.decision,
          reason: payload.reason,
        });
      },
      async sendCommunityNotificationEmail() {},
    };

    const removedPayloads: StoreRemovedPayload[] = [];
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: true,
      emailService: emailSpy,
    });
    const origEmitRemoved = ctx.realtime?.emitStoreRemoved.bind(ctx.realtime);
    if (ctx.realtime) {
      ctx.realtime.emitStoreRemoved = (payload) => {
        removedPayloads.push(payload);
        origEmitRemoved?.(payload);
      };
    }

    try {
      // 0.4: GET /api/features and GET /api/town/state expose all community flags = false
      const featRes = await ctx.app.inject({ method: 'GET', url: '/api/features' });
      expect(featRes.statusCode).toBe(200);
      expect(featRes.json<{ features: FeatureFlags }>().features).toEqual({
        streetVoice: false,
        coupons: false,
        privateLeads: false,
        conversionMetrics: false,
      });

      const townRes = await ctx.app.inject({ method: 'GET', url: '/api/town/state' });
      expect(townRes.json<{ features: FeatureFlags }>().features).toEqual({
        streetVoice: false,
        coupons: false,
        privateLeads: false,
        conversionMetrics: false,
      });

      // Reserved displayName rejected on /api/auth/register
      const badReg = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          email: 'spoof@example.com',
          password: 'password123',
          displayName: 'Equipe',
          acceptedTerms: true,
          acceptedPrivacy: true,
        },
      });
      expect(badReg.statusCode).toBe(400);

      // Admin + Founder users
      await ctx.authRepo.createUser({
        email: 'admin@saastown.local',
        passwordHash: hashPassword('adminpass123'),
        displayName: 'Chefe',
        role: 'admin',
        emailVerifiedAt: new Date().toISOString(),
      });
      const founder = await ctx.authRepo.createUser({
        email: 'founder@test.com',
        passwordHash: hashPassword('founderpass123'),
        displayName: 'Ana Founder',
        emailVerifiedAt: new Date().toISOString(),
      });

      const adminLogin = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'admin@saastown.local', password: 'adminpass123' },
      });
      const adminCookie = getCookieHeader(adminLogin.headers, 'st_session');

      const founderLogin = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'founder@test.com', password: 'founderpass123' },
      });
      const founderCookie = getCookieHeader(founderLogin.headers, 'st_session');

      // 0.3: Create pending store, reject without reason -> 400, reject with reason -> inactive, lot free, email sent
      const storeToReject = await ctx.storeRepo.createFounderStore(founder.id, 2, {
        name: 'LojaRecusada',
        slug: 'lojarecusada',
        streetId: 'vendas-marketing',
        lotIndex: 4,
        category: 'CRM',
        accentColor: '#3b82f6',
        tagline: 'Teste de recusa com motivo.',
        description: 'Descricao completa da loja que sera rejeitada.',
        websiteUrl: 'https://example.com/recusada',
      });

      const badReject = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/stores/${storeToReject.id}`,
        headers: { cookie: adminCookie },
        payload: { action: 'reject', reason: 'no' },
      });
      expect(badReject.statusCode).toBe(400);

      const okReject = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/stores/${storeToReject.id}`,
        headers: { cookie: adminCookie },
        payload: { action: 'reject', reason: 'Conteudo incompleto na vitrine.' },
      });
      expect(okReject.statusCode).toBe(200);
      const rejectedStore = okReject.json<{ store: FounderStoreRecord }>().store;
      expect(rejectedStore.status).toBe('inactive');
      expect(rejectedStore.lotIndex).toBeNull();
      expect(removedPayloads.some((p) => p.slug === 'lojarecusada')).toBe(true);
      expect(decisionEmails[0]).toMatchObject({
        to: 'founder@test.com',
        decision: 'rejected',
        reason: 'Conteudo incompleto na vitrine.',
      });

      // Approve second store and verify decision email + approved logo goes through pending_changes
      const storeToApprove = await ctx.storeRepo.createFounderStore(founder.id, 2, {
        name: 'LojaAprovada',
        slug: 'lojaaprovada',
        streetId: 'vendas-marketing',
        lotIndex: 4,
        category: 'SaaS',
        accentColor: '#10b981',
        tagline: 'Reutilizando lote liberado.',
        description: 'Lote 4 foi liberado apos rejeicao.',
        websiteUrl: 'https://example.com/aprovada',
      });

      const okApprove = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/stores/${storeToApprove.id}`,
        headers: { cookie: adminCookie },
        payload: { action: 'approve' },
      });
      expect(okApprove.statusCode).toBe(200);
      expect(decisionEmails[1]).toMatchObject({
        to: 'founder@test.com',
        decision: 'approved',
      });

      // 0.4: Coupons and private leads return 403 while feature flags are false
      const couponBlocked = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${storeToApprove.id}/coupon/claim`,
        headers: { cookie: founderCookie },
      });
      expect(couponBlocked.statusCode).toBe(403);

      const leadBlocked = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${storeToApprove.id}/questions`,
        headers: { cookie: founderCookie },
        payload: { kind: 'lead', message: 'Quero lead privado', shareEmail: true },
      });
      expect(leadBlocked.statusCode).toBe(403);

      // 0.3: Upload logo on approved store routes to pending_changes
      const pngBuffer = await sharp({
        create: {
          width: 128,
          height: 128,
          channels: 4,
          background: { r: 16, g: 185, b: 129, alpha: 1 },
        },
      })
        .png()
        .toBuffer();
      const boundary = '----SaaSTownTestBoundary';
      const payload = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="logo.png"\r\nContent-Type: image/png\r\n\r\n`,
        ),
        pngBuffer,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const uploadRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${storeToApprove.id}/logo`,
        headers: {
          cookie: founderCookie,
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        payload,
      });
      expect(uploadRes.statusCode).toBe(200);
      expect(uploadRes.json<{ pendingReview: boolean }>().pendingReview).toBe(true);
      const liveDetail = (
        await ctx.app.inject({ method: 'GET', url: '/api/stores/lojaaprovada' })
      ).json<PublicStoreDetail>();
      expect(liveDetail.logoUrl).toBeNull();

      // 0.2: Report user -> admin suspends -> guest session blocked with 403
      const offenderGuestRes = await ctx.app.inject({ method: 'GET', url: '/api/session/guest' });
      const offenderCookie = getCookieHeader(offenderGuestRes.headers, GUEST_COOKIE_NAME);
      const offenderKey = offenderGuestRes.json<{ actorKey: string }>().actorKey;

      const repRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/reports',
        headers: { cookie: founderCookie },
        payload: {
          targetType: 'user',
          targetId: offenderKey,
          reason: 'Assedio no chat',
        },
      });
      expect(repRes.statusCode).toBe(201);
      const reportId = repRes.json<{ id: string }>().id;

      const suspendRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/reports/${reportId}`,
        headers: { cookie: adminCookie },
        payload: {
          action: 'suspend',
          reason: 'Assedio confirmado',
          durationMinutes: 60,
        },
      });
      expect(suspendRes.statusCode).toBe(200);
      const resolvedReport = suspendRes.json<{ report: AdminReportItem }>().report;
      expect(resolvedReport.status).toBe('hidden');
      expect(resolvedReport.resolutionAction).toBe('suspend');

      const bannedSessionRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/session/guest',
        headers: { cookie: offenderCookie },
      });
      expect(bannedSessionRes.statusCode).toBe(403);

      // Aceite 0.2: suspended guest clearing st_guest cookie still gets 403 via temporary ip_hash
      const ipOffenderRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/session/guest',
        remoteAddress: '203.0.113.42',
      });
      const ipOffenderKey = ipOffenderRes.json<{ actorKey: string }>().actorKey;
      const ipOffenderCookie = getCookieHeader(ipOffenderRes.headers, GUEST_COOKIE_NAME);
      const { hashClientIp } = await import('../services/guestIdentity.js');
      const ipHash = hashClientIp('203.0.113.42', ctx.cookieSecret);
      await ctx.safetyRepo.createSanction({
        targetActorKey: ipOffenderKey,
        ipHash,
        action: 'suspend',
        reason: 'Evasao de banimento',
        expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
        createdBy: 'admin-1',
      });
      // With old cookie -> 403
      expect(
        (
          await ctx.app.inject({
            method: 'GET',
            url: '/api/session/guest',
            headers: { cookie: ipOffenderCookie },
            remoteAddress: '203.0.113.42',
          })
        ).statusCode,
      ).toBe(403);
      // Without ANY cookie (simulates clearing localStorage & cookies) from same IP -> still 403
      expect(
        (
          await ctx.app.inject({
            method: 'GET',
            url: '/api/session/guest',
            remoteAddress: '203.0.113.42',
          })
        ).statusCode,
      ).toBe(403);

      // voice_call report with targetActorKey can be moderated (kick) directly
      const voiceRepRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/reports',
        headers: { cookie: founderCookie },
        payload: {
          targetType: 'voice_call',
          targetId: 'voice:plaza:mesa-1',
          targetActorKey: 'guest:voice-troll',
          reason: 'Abuso na chamada de voz',
        },
      });
      expect(voiceRepRes.statusCode).toBe(201);
      const voiceRepId = voiceRepRes.json<{ id: string }>().id;
      const voiceKickRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/reports/${voiceRepId}`,
        headers: { cookie: adminCookie },
        payload: { action: 'kick', reason: 'Abuso confirmado na chamada' },
      });
      expect(voiceKickRes.statusCode).toBe(200);
      expect(voiceKickRes.json<{ report: AdminReportItem }>().report.resolutionAction).toBe('kick');

      // Legacy voice_call report without targetActorKey accepts optional admin targetActorKey
      const legacyVoiceRepRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/reports',
        headers: { cookie: founderCookie },
        payload: {
          targetType: 'voice_call',
          targetId: 'voice:plaza:mesa-2',
          reason: 'Abuso sem alvo inicial',
        },
      });
      const legacyVoiceRepId = legacyVoiceRepRes.json<{ id: string }>().id;
      const legacyVoiceKickMissing = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/reports/${legacyVoiceRepId}`,
        headers: { cookie: adminCookie },
        payload: { action: 'kick', reason: 'Sem alvo informado' },
      });
      expect(legacyVoiceKickMissing.statusCode).toBe(400);
      const legacyVoiceKickOk = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/reports/${legacyVoiceRepId}`,
        headers: { cookie: adminCookie },
        payload: {
          action: 'kick',
          targetActorKey: 'guest:voice-legacy',
          reason: 'Alvo identificado pelo admin',
        },
      });
      expect(legacyVoiceKickOk.statusCode).toBe(200);

      // Direct POST /api/admin/moderate works too
      const modRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/admin/moderate',
        headers: { cookie: adminCookie },
        payload: {
          targetActorKey: 'guest:another-troll',
          action: 'kick',
          reason: 'Flood na praca',
        },
      });
      expect(modRes.statusCode).toBe(201);
      expect(modRes.json<{ ok: boolean }>().ok).toBe(true);
    } finally {
      await ctx.app.close();
    }
  });

  it('0.5 beta mode: ALLOW_CONSOLE_EMAIL=true allows production boot without SMTP_HOST while never logging tokens', async () => {
    const validSecret = 'a'.repeat(32);
    expect(() =>
      assertProductionEnv({
        NODE_ENV: 'production',
        COOKIE_SECRET: validSecret,
        ALLOW_CONSOLE_EMAIL: 'true',
      }),
    ).not.toThrow();

    expect(() =>
      assertProductionEnv({
        NODE_ENV: 'production',
        COOKIE_SECRET: 'short',
        ALLOW_CONSOLE_EMAIL: 'true',
      }),
    ).toThrow(/COOKIE_SECRET/i);

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const email = createEmailService({
        NODE_ENV: 'production',
        ALLOW_CONSOLE_EMAIL: 'true',
      });
      await email.sendVerificationEmail({
        to: 'beta@example.com',
        displayName: 'Beta',
        token: 'super-secret-verify-token-123',
        verifyUrl: 'https://saastown.example/verificar-email?token=super-secret-verify-token-123',
      });
      expect(infoSpy).toHaveBeenCalledTimes(1);
      const logged = String(infoSpy.mock.calls[0]?.[0] ?? '');
      expect(logged).toContain('[email:beta-noop]');
      expect(logged).not.toContain('super-secret-verify-token-123');
      expect(logged).not.toContain('beta@example.com');
    } finally {
      infoSpy.mockRestore();
    }

    // In beta mode (ALLOW_CONSOLE_EMAIL=true without SMTP_HOST), register auto-verifies accounts
    const prevAllow = process.env.ALLOW_CONSOLE_EMAIL;
    const prevSmtp = process.env.SMTP_HOST;
    process.env.ALLOW_CONSOLE_EMAIL = 'true';
    delete process.env.SMTP_HOST;
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enforceProductionEnv: false,
      enableRealtime: false,
      enableBillboardTimer: false,
      enableNotificationScheduler: false,
    });
    try {
      const regRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          email: 'beta-auto@example.com',
          password: 'password1234',
          displayName: 'BetaTester',
          acceptedTerms: true,
          acceptedPrivacy: true,
        },
      });
      expect(regRes.statusCode).toBe(201);
      const body = regRes.json<{
        user: { emailVerified: boolean };
        verificationRequired: boolean;
      }>();
      expect(body.user.emailVerified).toBe(true);
      expect(body.verificationRequired).toBe(false);
    } finally {
      await ctx.app.close();
      if (prevAllow === undefined) {
        delete process.env.ALLOW_CONSOLE_EMAIL;
      } else {
        process.env.ALLOW_CONSOLE_EMAIL = prevAllow;
      }
      if (prevSmtp !== undefined) {
        process.env.SMTP_HOST = prevSmtp;
      }
    }
  });
});
