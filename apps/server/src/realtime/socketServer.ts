import { randomUUID } from 'node:crypto';
import {
  ALL_LOTS,
  AVATAR_SKIN_IDS,
  type AvatarSkinId,
  type BillboardsRotatedPayload,
  BLOCK0_LAYOUT,
  type BlockUnlockedPayload,
  CHAT_RADIUS_PX,
  type ChatErrorPayload,
  type ChatMessagePayload,
  type ChatSendAck,
  type ChatSendPayload,
  type ClientToServerEvents,
  clampPositionToBounds,
  DEFAULT_FEATURE_FLAGS,
  type Direction,
  type DistrictId,
  EMOTE_RATE_LIMIT_MAX,
  EMOTE_RATE_LIMIT_WINDOW_MS,
  type EmoteKind,
  type FeatureFlags,
  GUEST_COOKIE_NAME,
  getActiveColliders,
  getDistrictAtPoint,
  getLotDoorStandPoint,
  getRoomCollisionContext,
  getStoreInteriorLayout,
  INTENT_TAG_MAX_LENGTH,
  isValidEmoteKind,
  type ModerationKickedPayload,
  type NotificationItem,
  type OfficePresencePayload,
  PLAYER_HITBOX,
  PLAYER_MAX_SPEED_PX_PER_SEC,
  type PlayerEmotePayload,
  type PlayerEnterStorePayload,
  type PlayerJoinAck,
  type PlayerJoinPayload,
  type PlayerLeftPayload,
  type PlayerMovedPayload,
  type PlayerMovePayload,
  type PlayerPositionCorrectedPayload,
  type PlayerSnapshot,
  type PlayerSnapshotEventPayload,
  type PlayerTeleportAck,
  type PlayerTeleportDistrictPayload,
  type PlayerTeleportLotPayload,
  type PlayerUpdateProfilePayload,
  type Point,
  type PositionCorrectionReason,
  PROFILE_UPDATE_RATE_LIMIT_MS,
  type PublicStoreDetail,
  type RoomId,
  type RoomOnlineCountPayload,
  type RoomTransitionAck,
  resolveMovementCollision,
  type SafetyBlockUpdatedPayload,
  type ServerToClientEvents,
  type SocketActionAck,
  STREET_1_ID,
  STREET_ROOM_ID,
  type StoreRemovedPayload,
  sanitizeDisplayName,
  storeRoomId,
  TELEPORT_RATE_LIMIT_MS,
  type TownBlockRecord,
  validateDisplayName,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import { resolveSocketClientIp } from '../config/features.js';
import type { AuthRepository } from '../db/authRepository.js';
import type { CommunityRepository } from '../db/communityRepository.js';
import type { SafetyRepository } from '../db/safetyRepository.js';
import type { StoreRepository } from '../db/storeRepository.js';
import { SESSION_COOKIE_NAME } from '../middleware/auth.js';
import { hashToken } from '../services/authService.js';
import { hashClientIp, parseCookieValue, verifyGuestActorKey } from '../services/guestIdentity.js';
import { type BufferedChatMessage, ChatService } from './chatService.js';
import { type PlayerRecord, PlayerRegistry, type SocketAuthUser } from './playerRegistry.js';
import { createVoiceManager, type VoiceManager } from './voiceManager.js';

const MOVE_BROADCAST_RADIUS_PX = 640;
const POSITION_CORRECTION_THRESHOLD_PX = 24;
const MIN_MOVE_ELAPSED_SEC = 0.25;
const MAX_MOVE_ELAPSED_SEC = 1.0;

const VALID_SKINS = new Set<string>(AVATAR_SKIN_IDS);
const VALID_DIRECTIONS = new Set<string>(['down', 'up', 'left', 'right']);

function normalizeSkin(raw: unknown): AvatarSkinId {
  if (typeof raw === 'string' && VALID_SKINS.has(raw)) {
    return raw as AvatarSkinId;
  }
  return 'indigo';
}

function normalizeDirection(raw: unknown, fallback: Direction = 'down'): Direction {
  if (typeof raw === 'string' && VALID_DIRECTIONS.has(raw)) {
    return raw as Direction;
  }
  return fallback;
}

function sanitizeIntentTag(raw: unknown): string {
  if (typeof raw !== 'string') {
    return 'Visitante';
  }
  const cleaned = raw
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return 'Visitante';
  }
  return Array.from(cleaned).slice(0, INTENT_TAG_MAX_LENGTH).join('');
}

function sanitizeActorKey(raw: unknown, fallbackSocketId: string): string {
  if (typeof raw !== 'string') {
    return fallbackSocketId;
  }
  const cleaned = raw.replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
  if (!cleaned || cleaned.length > 128) {
    return fallbackSocketId;
  }
  return cleaned;
}

function getSafeLotEntryPoint(
  streetId: string,
  lotIndex: number,
  unlockedBlocks: readonly TownBlockRecord[],
): Point | null {
  const lot = ALL_LOTS.find((item) => item.streetId === streetId && item.lotIndex === lotIndex);
  if (!lot) {
    return null;
  }

  const desired = getLotDoorStandPoint(lot);
  const solids = getActiveColliders(unlockedBlocks).map((c) => c.rect);
  return resolveMovementCollision(BLOCK0_LAYOUT.spawn, desired, solids, BLOCK0_LAYOUT.worldBounds);
}

function getSafeStoreExitPoint(
  storeSlug: string,
  unlockedBlocks: readonly TownBlockRecord[],
): Point {
  const lot = ALL_LOTS.find((item) => item.storeSlug === storeSlug);
  if (!lot) {
    return { ...BLOCK0_LAYOUT.spawn };
  }
  return (
    getSafeLotEntryPoint(lot.streetId, lot.lotIndex, unlockedBlocks) ?? { ...BLOCK0_LAYOUT.spawn }
  );
}

function isOutOfBounds(
  pos: Point,
  bounds: { x: number; y: number; width: number; height: number },
): boolean {
  const minX = bounds.x + PLAYER_HITBOX.width / 2;
  const maxX = bounds.x + bounds.width - PLAYER_HITBOX.width / 2;
  const minY = bounds.y + PLAYER_HITBOX.height;
  const maxY = bounds.y + bounds.height;
  return pos.x < minX || pos.x > maxX || pos.y < minY || pos.y > maxY;
}

export interface RealtimeTransport {
  joinRoom: (socketId: string, roomId: RoomId) => Promise<void> | void;
  leaveRoom: (socketId: string, roomId: RoomId) => Promise<void> | void;
  disconnectSocket?: (socketId: string) => void;
  emitToSocket: <E extends keyof ServerToClientEvents>(
    socketId: string,
    event: E,
    payload: Parameters<ServerToClientEvents[E]>[0],
  ) => void;
  emitToRoom: <E extends keyof ServerToClientEvents>(
    roomId: RoomId,
    event: E,
    payload: Parameters<ServerToClientEvents[E]>[0],
    excludeSocketId?: string,
  ) => void;
  emitAll: <E extends keyof ServerToClientEvents>(
    event: E,
    payload: Parameters<ServerToClientEvents[E]>[0],
  ) => void;
}

export interface JoinIdentityContext {
  authUser?: SocketAuthUser | null;
  serverActorKey?: string | null;
  ipHash?: string | null;
  enforceServerIdentity?: boolean;
}

export interface RealtimeHandlersOptions {
  storeRepo: StoreRepository;
  safetyRepo: SafetyRepository;
  communityRepo?: CommunityRepository;
  authRepo?: AuthRepository;
  transport: RealtimeTransport;
  features?: FeatureFlags;
  initialUnlockedBlocks?: TownBlockRecord[];
  now?: () => number;
}

export interface RealtimeHandlers {
  registry: PlayerRegistry;
  voiceManager: VoiceManager;
  registerUnlockedBlock: (block: TownBlockRecord) => void;
  getOfficePresence: (storeSlug: string) => OfficePresencePayload | undefined;
  getDistrictOnlineCounts: () => Record<DistrictId, number>;
  getChatMessageById: (id: string) => BufferedChatMessage | undefined;
  getActorIpHash: (actorKey: string) => string | null;
  kickActorSockets: (actorKey: string, payload: ModerationKickedPayload) => number;
  refreshUserCommunityProfile: (userId: string) => Promise<void>;
  listOnlineAuthenticatedPlayers: () => PlayerRecord[];
  emitNotificationToUser: (
    userId: string,
    payload: { notification: NotificationItem; unreadCount: number },
  ) => number;
  notifyBlockUpdated: (actorA: string, actorB: string) => Promise<void>;
  handleJoin: (
    socketId: string,
    payload: PlayerJoinPayload,
    authUserOrContext?: SocketAuthUser | JoinIdentityContext | null,
  ) => Promise<PlayerJoinAck>;
  handleMove: (socketId: string, payload: PlayerMovePayload) => void;
  handleUpdateProfile: (socketId: string, payload: PlayerUpdateProfilePayload) => SocketActionAck;
  handleEnterStore: (
    socketId: string,
    payload: PlayerEnterStorePayload,
  ) => Promise<RoomTransitionAck>;
  handleExitStore: (socketId: string) => Promise<RoomTransitionAck>;
  handleTeleportLot: (
    socketId: string,
    payload: PlayerTeleportLotPayload,
  ) => Promise<PlayerTeleportAck>;
  handleTeleportDistrict: (
    socketId: string,
    payload: PlayerTeleportDistrictPayload,
  ) => Promise<PlayerTeleportAck>;
  handleChatSend: (socketId: string, payload: ChatSendPayload) => Promise<ChatSendAck>;
  handleEmote: (
    socketId: string,
    payload: { emote: EmoteKind; toggleOff?: boolean },
  ) => Promise<SocketActionAck>;
  handleDisconnect: (socketId: string) => void;
}

export function createRealtimeHandlers(options: RealtimeHandlersOptions): RealtimeHandlers {
  const { storeRepo, safetyRepo, communityRepo, authRepo, transport } = options;
  const now = options.now ?? (() => Date.now());
  const registry = new PlayerRegistry();
  const chatService = new ChatService();
  const lastTeleportAtByActor = new Map<string, number>();
  const lastProfileUpdateAtByActor = new Map<string, number>();
  const emoteTimestampsByActor = new Map<string, number[]>();
  const voiceManager = createVoiceManager({
    registry,
    storeRepo,
    safetyRepo,
    transport,
    features: options.features ?? DEFAULT_FEATURE_FLAGS,
    now,
  });

  const unlockedBlocks: TownBlockRecord[] = [...(options.initialUnlockedBlocks ?? [])];
  const registerUnlockedBlock = (block: TownBlockRecord): void => {
    const exists = unlockedBlocks.some(
      (b) => b.streetId === block.streetId && b.blockIndex === block.blockIndex,
    );
    if (!exists) {
      unlockedBlocks.push(block);
    }
  };

  const getDistrictOnlineCounts = (): Record<DistrictId, number> => {
    const counts: Record<DistrictId, number> = {
      'vendas-marketing': 0,
      'ia-dados': 0,
      'dev-produto': 0,
      'financas-ops': 0,
      'praca-central': 0,
    };
    for (const player of registry.listByRoom(STREET_ROOM_ID)) {
      const districtId = getDistrictAtPoint({ x: player.x, y: player.y });
      counts[districtId] += 1;
    }
    return counts;
  };

  const officePresences = new Map<string, OfficePresencePayload>();

  const updateOfficePresence = async (record: PlayerRecord): Promise<void> => {
    if (!record.authUser || !record.roomId.startsWith('store:')) {
      return;
    }
    const slug = record.roomId.slice('store:'.length);
    const store = await storeRepo.findStoreByIdOrSlug(slug);
    if (!store || store.ownerId !== record.authUser.id) {
      return;
    }
    const interior = getStoreInteriorLayout(slug);
    const inOfficeArea = record.y <= (interior?.partitionY ?? 112);
    const next: OfficePresencePayload = {
      storeSlug: slug,
      ownerOnline: true,
      inOfficeArea,
      ownerDisplayName: record.displayName,
    };
    const prev = officePresences.get(slug);
    if (
      !prev ||
      prev.ownerOnline !== next.ownerOnline ||
      prev.inOfficeArea !== next.inOfficeArea ||
      prev.ownerDisplayName !== next.ownerDisplayName
    ) {
      officePresences.set(slug, next);
      transport.emitAll('office:presence_changed', next);
    }
  };

  const clearOfficePresenceIfOwnerLeft = async (
    record: PlayerRecord,
    previousRoomId: RoomId,
  ): Promise<void> => {
    if (!record.authUser || !previousRoomId.startsWith('store:')) {
      return;
    }
    const slug = previousRoomId.slice('store:'.length);
    const store = await storeRepo.findStoreByIdOrSlug(slug);
    if (!store || store.ownerId !== record.authUser.id) {
      return;
    }
    const stillPresent = registry
      .listByRoom(previousRoomId)
      .some((other) => other.authUser?.id === record.authUser?.id);
    if (!stillPresent) {
      const next: OfficePresencePayload = {
        storeSlug: slug,
        ownerOnline: false,
        inOfficeArea: false,
        ownerDisplayName: null,
      };
      officePresences.delete(slug);
      transport.emitAll('office:presence_changed', next);
    }
  };

  const emitOnlineCount = (roomId: RoomId): void => {
    const payload: RoomOnlineCountPayload = {
      roomId,
      roomCount: registry.getRoomCount(roomId),
      totalCount: registry.getTotalCount(),
    };
    transport.emitAll('room:online_count', payload);
  };

  const buildSnapshotFor = (record: PlayerRecord): PlayerSnapshotEventPayload => {
    const others = registry
      .listByRoom(record.roomId, record.socketId)
      .map((other) => registry.toSnapshot(other));

    return {
      self: registry.toSnapshot(record),
      players: others,
      roomId: record.roomId,
      onlineCount: registry.getTotalCount(),
    };
  };

  const notifyBlockUpdated = async (actorA: string, actorB: string): Promise<void> => {
    voiceManager.handleBlock(actorA, actorB);
    const targets = new Set<string>([actorA, actorB]);
    for (const actorKey of targets) {
      const socketIds = registry.getSocketsByActorKey(actorKey);
      if (socketIds.length === 0) {
        continue;
      }
      const blockedActorKeys = await safetyRepo.listBlockedRelatedKeys(actorKey);
      const payload: SafetyBlockUpdatedPayload = { blockedActorKeys };
      for (const socketId of socketIds) {
        transport.emitToSocket(socketId, 'safety:block_updated', payload);
      }
    }
  };

  const getActorIpHash = (actorKey: string): string | null => {
    const socketIds = registry.getSocketsByActorKey(actorKey);
    for (const socketId of socketIds) {
      const record = registry.getBySocket(socketId);
      if (record?.ipHash) {
        return record.ipHash;
      }
    }
    return null;
  };

  const kickActorSockets = (actorKey: string, payload: ModerationKickedPayload): number => {
    const socketIds = registry.getSocketsByActorKey(actorKey);
    for (const socketId of socketIds) {
      transport.emitToSocket(socketId, 'moderation:kicked', payload);
      handleDisconnect(socketId);
      transport.disconnectSocket?.(socketId);
    }
    return socketIds.length;
  };

  const resolveJoinContext = (
    input: SocketAuthUser | JoinIdentityContext | null | undefined,
  ): {
    authUser: SocketAuthUser | null;
    serverActorKey: string | null;
    ipHash: string | null;
    enforceServerIdentity: boolean;
  } => {
    if (!input) {
      return {
        authUser: null,
        serverActorKey: null,
        ipHash: null,
        enforceServerIdentity: false,
      };
    }
    if ('id' in input && 'displayName' in input && 'role' in input) {
      return {
        authUser: input,
        serverActorKey: input.id,
        ipHash: null,
        enforceServerIdentity: false,
      };
    }
    return {
      authUser: input.authUser ?? null,
      serverActorKey: input.serverActorKey ?? null,
      ipHash: input.ipHash ?? null,
      enforceServerIdentity: input.enforceServerIdentity ?? false,
    };
  };

  const handleJoin = async (
    socketId: string,
    payload: PlayerJoinPayload,
    authUserOrContext: SocketAuthUser | JoinIdentityContext | null = null,
  ): Promise<PlayerJoinAck> => {
    try {
      const ctx = resolveJoinContext(authUserOrContext);
      const authUser = ctx.authUser;
      const actorKey =
        authUser?.id ??
        (ctx.enforceServerIdentity
          ? (ctx.serverActorKey ?? `guest:${randomUUID()}`)
          : sanitizeActorKey(payload.actorKey, socketId));

      const activeSanction = await safetyRepo.findActiveSanction({
        actorKey,
        userId: authUser?.id ?? null,
        ipHash: ctx.ipHash,
      });
      if (activeSanction) {
        const kickedPayload: ModerationKickedPayload = {
          action: 'suspend',
          reason: activeSanction.reason,
          expiresAt: activeSanction.expiresAt,
        };
        transport.emitToSocket(socketId, 'moderation:kicked', kickedPayload);
        transport.disconnectSocket?.(socketId);
        return { ok: false, error: `Acesso suspenso: ${activeSanction.reason}` };
      }

      const requestedRoom: RoomId = payload.roomId?.startsWith('store:')
        ? payload.roomId
        : STREET_ROOM_ID;

      let targetRoom: RoomId = STREET_ROOM_ID;
      if (requestedRoom !== STREET_ROOM_ID) {
        const slug = requestedRoom.slice('store:'.length);
        const store = await storeRepo.getPublicStoreBySlug(slug);
        const interior = getStoreInteriorLayout(slug);
        if (store?.hasInterior && interior) {
          targetRoom = storeRoomId(slug);
        }
      }

      const roomCtx =
        getRoomCollisionContext(targetRoom) ?? getRoomCollisionContext(STREET_ROOM_ID);
      if (!roomCtx) {
        return { ok: false, error: 'Sala invalida.' };
      }

      const previous = registry.getBySocket(socketId);
      if (previous && previous.roomId !== targetRoom) {
        await transport.leaveRoom(socketId, previous.roomId);
        const leftPayload: PlayerLeftPayload = {
          actorKey: previous.actorKey,
          roomId: previous.roomId,
        };
        transport.emitToRoom(previous.roomId, 'player:left', leftPayload, socketId);
      }

      const safeSpawn = clampPositionToBounds(roomCtx.spawn, roomCtx.bounds);

      let offerTopics: PlayerRecord['offerTopics'];
      let needTopics: PlayerRecord['needTopics'];
      let helpfulRepliesCount: number | undefined;
      if (authUser && communityRepo) {
        const [topics, helpfulCount] = await Promise.all([
          communityRepo.getUserTopics(authUser.id),
          communityRepo.countHelpfulRepliesForUser(authUser.id),
        ]);
        offerTopics = topics.offer;
        needTopics = topics.need;
        helpfulRepliesCount = helpfulCount;
      }

      const record = registry.upsert({
        socketId,
        actorKey,
        displayName: sanitizeDisplayName(payload.displayName ?? authUser?.displayName ?? ''),
        skin: normalizeSkin(payload.skin),
        intentTag: sanitizeIntentTag(payload.intentTag),
        roomId: targetRoom,
        x: safeSpawn.x,
        y: safeSpawn.y,
        direction: 'down',
        isMoving: false,
        lastMoveAtMs: now(),
        authUser,
        ipHash: ctx.ipHash,
        offerTopics,
        needTopics,
        helpfulRepliesCount,
        isHost: Boolean(authUser?.isHost),
        activeEmote: null,
      });

      await transport.joinRoom(socketId, targetRoom);

      const snapshot = buildSnapshotFor(record);
      transport.emitToSocket(socketId, 'player:snapshot', snapshot);
      transport.emitToRoom(targetRoom, 'player:joined', snapshot.self, socketId);
      emitOnlineCount(targetRoom);
      if (previous && previous.roomId !== targetRoom) {
        emitOnlineCount(previous.roomId);
      }

      const blockedActorKeys = await safetyRepo.listBlockedRelatedKeys(actorKey);
      transport.emitToSocket(socketId, 'safety:block_updated', { blockedActorKeys });
      transport.emitToSocket(socketId, 'office:presence_snapshot', {
        presences: Array.from(officePresences.values()),
      });
      await updateOfficePresence(record);

      return {
        ok: true,
        self: snapshot.self,
        players: snapshot.players,
        onlineCount: snapshot.onlineCount,
      };
    } catch {
      return { ok: false, error: 'Falha ao entrar na cidade.' };
    }
  };

  const handleMove = (socketId: string, payload: PlayerMovePayload): void => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      return;
    }

    if (
      typeof payload.x !== 'number' ||
      typeof payload.y !== 'number' ||
      !Number.isFinite(payload.x) ||
      !Number.isFinite(payload.y)
    ) {
      return;
    }

    const roomCtx = getRoomCollisionContext(record.roomId);
    if (!roomCtx) {
      return;
    }

    const timestampMs = now();
    const prev: Point = { x: record.x, y: record.y };
    const requested: Point = { x: payload.x, y: payload.y };
    const direction = normalizeDirection(payload.direction, record.direction);
    const isMoving = Boolean(payload.isMoving);

    const elapsedSec = Math.min(
      MAX_MOVE_ELAPSED_SEC,
      Math.max(MIN_MOVE_ELAPSED_SEC, (timestampMs - record.lastMoveAtMs) / 1000),
    );
    const maxDist = PLAYER_MAX_SPEED_PX_PER_SEC * elapsedSec;
    const dx = requested.x - prev.x;
    const dy = requested.y - prev.y;
    const dist = Math.hypot(dx, dy);

    let candidate: Point = requested;
    let speedClamped = false;
    if (dist > maxDist && dist > 0) {
      const scale = maxDist / dist;
      candidate = {
        x: prev.x + dx * scale,
        y: prev.y + dy * scale,
      };
      speedClamped = true;
    }

    const outOfBounds = isOutOfBounds(requested, roomCtx.bounds);
    const solids =
      record.roomId === STREET_ROOM_ID
        ? getActiveColliders(unlockedBlocks).map((collider) => collider.rect)
        : roomCtx.colliders.map((collider) => collider.rect);

    // Sub-stepping evita tunelamento atraves de paredes finas (ex.: divisoria de vidro de 16 px)
    const maxStepPx = 4;
    const moveDx = candidate.x - prev.x;
    const moveDy = candidate.y - prev.y;
    const moveDist = Math.hypot(moveDx, moveDy);
    const steps = Math.max(1, Math.ceil(moveDist / maxStepPx));

    let resolved: Point = prev;
    let collisionBlocked = false;
    for (let step = 1; step <= steps; step += 1) {
      const target: Point = {
        x: prev.x + (moveDx * step) / steps,
        y: prev.y + (moveDy * step) / steps,
      };
      const next = resolveMovementCollision(resolved, target, solids, roomCtx.bounds);
      if (
        next.x === resolved.x &&
        next.y === resolved.y &&
        (target.x !== resolved.x || target.y !== resolved.y)
      ) {
        collisionBlocked = true;
        break;
      }
      if (Math.hypot(next.x - target.x, next.y - target.y) > 0.01) {
        collisionBlocked = true;
      }
      resolved = next;
    }

    registry.move(socketId, resolved, direction, isMoving, timestampMs);
    if (moveDist > 2 && record.activeEmote === 'sit') {
      record.activeEmote = null;
      void broadcastEmote(record, {
        actorKey: record.actorKey,
        roomId: record.roomId,
        emote: 'sit',
        active: false,
        timestamp: new Date(timestampMs).toISOString(),
      });
    }
    voiceManager.handlePlayerMoved(record);
    void updateOfficePresence(record);

    const divergence = Math.hypot(requested.x - resolved.x, requested.y - resolved.y);
    if (divergence > POSITION_CORRECTION_THRESHOLD_PX || outOfBounds) {
      const reason: PositionCorrectionReason = outOfBounds
        ? 'bounds'
        : collisionBlocked
          ? 'collision'
          : speedClamped
            ? 'speed'
            : 'collision';

      const correction: PlayerPositionCorrectedPayload = {
        x: resolved.x,
        y: resolved.y,
        direction,
        roomId: record.roomId,
        reason,
      };
      transport.emitToSocket(socketId, 'player:position_corrected', correction);
    }

    const movedPayload: PlayerMovedPayload = {
      actorKey: record.actorKey,
      x: resolved.x,
      y: resolved.y,
      direction,
      isMoving,
      roomId: record.roomId,
    };

    if (record.roomId === STREET_ROOM_ID) {
      const nearby = registry.queryRoomRadius(STREET_ROOM_ID, resolved, MOVE_BROADCAST_RADIUS_PX);
      for (const target of nearby) {
        if (target.socketId !== socketId) {
          transport.emitToSocket(target.socketId, 'player:moved', movedPayload);
        }
      }
    } else {
      transport.emitToRoom(record.roomId, 'player:moved', movedPayload, socketId);
    }
  };

  const handleUpdateProfile = (
    socketId: string,
    payload: PlayerUpdateProfilePayload,
  ): SocketActionAck => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      return { ok: false, error: 'Jogador ainda nao entrou na cidade.' };
    }

    const currentMs = now();
    const lastUpdateAt = lastProfileUpdateAtByActor.get(record.actorKey);
    if (lastUpdateAt !== undefined && currentMs - lastUpdateAt < PROFILE_UPDATE_RATE_LIMIT_MS) {
      const message = 'Aguarde alguns segundos antes de alterar o perfil novamente.';
      transport.emitToSocket(socketId, 'player:rate_limited', {
        action: 'profile',
        message,
      });
      return { ok: false, error: message };
    }

    let nextDisplayName: string | undefined;
    if (payload.displayName !== undefined) {
      const validation = validateDisplayName(payload.displayName);
      if (!validation.ok) {
        return { ok: false, error: validation.reason };
      }
      nextDisplayName = validation.value;
    }

    lastProfileUpdateAtByActor.set(record.actorKey, currentMs);

    const updated = registry.updateProfile(socketId, {
      displayName: nextDisplayName,
      skin: payload.skin !== undefined ? normalizeSkin(payload.skin) : undefined,
      intentTag: payload.intentTag !== undefined ? sanitizeIntentTag(payload.intentTag) : undefined,
    });

    if (!updated) {
      return { ok: false, error: 'Falha ao atualizar perfil.' };
    }

    const snapshot: PlayerSnapshot = registry.toSnapshot(updated);
    transport.emitToRoom(updated.roomId, 'player:profile_updated', snapshot);
    return { ok: true, self: snapshot };
  };

  const handleEnterStore = async (
    socketId: string,
    payload: PlayerEnterStorePayload,
  ): Promise<RoomTransitionAck> => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      return { ok: false, error: 'Jogador ainda nao entrou na cidade.' };
    }

    const slug =
      typeof payload.storeSlug === 'string' ? payload.storeSlug.trim().toLowerCase() : '';
    const store = await storeRepo.getPublicStoreBySlug(slug);
    const interior = getStoreInteriorLayout(slug);

    if (!store?.hasInterior || !interior) {
      return { ok: false, error: 'Esta loja ainda nao possui interior visitavel.' };
    }

    const nextRoomId = storeRoomId(slug);
    const previousRoomId = record.roomId;

    if (previousRoomId !== nextRoomId) {
      voiceManager.handlePlayerLeftRoomOrDisconnected(record.actorKey, 'moved_away');
      await transport.leaveRoom(socketId, previousRoomId);
      transport.emitToRoom(
        previousRoomId,
        'player:left',
        { actorKey: record.actorKey, roomId: previousRoomId },
        socketId,
      );
      await clearOfficePresenceIfOwnerLeft(record, previousRoomId);
    }

    registry.setRoom(socketId, nextRoomId, interior.spawn, 'up', now());
    await transport.joinRoom(socketId, nextRoomId);
    await updateOfficePresence(record);

    const snapshot = buildSnapshotFor(record);
    transport.emitToSocket(socketId, 'player:snapshot', snapshot);
    transport.emitToRoom(nextRoomId, 'player:joined', snapshot.self, socketId);
    emitOnlineCount(previousRoomId);
    emitOnlineCount(nextRoomId);

    return {
      ok: true,
      self: snapshot.self,
      players: snapshot.players,
      onlineCount: snapshot.onlineCount,
    };
  };

  const handleExitStore = async (socketId: string): Promise<RoomTransitionAck> => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      return { ok: false, error: 'Jogador ainda nao entrou na cidade.' };
    }

    if (!record.roomId.startsWith('store:')) {
      const snapshot = buildSnapshotFor(record);
      return {
        ok: true,
        self: snapshot.self,
        players: snapshot.players,
        onlineCount: snapshot.onlineCount,
      };
    }

    const previousRoomId = record.roomId;
    const storeSlug = previousRoomId.slice('store:'.length);
    let exitPos: Point | null = null;
    const exitedStore = await storeRepo.getPublicStoreBySlug(storeSlug);
    if (exitedStore && exitedStore.lotIndex !== null) {
      exitPos = getSafeLotEntryPoint(exitedStore.streetId, exitedStore.lotIndex, unlockedBlocks);
    }
    if (!exitPos) {
      exitPos = getSafeStoreExitPoint(storeSlug, unlockedBlocks);
    }

    voiceManager.handlePlayerLeftRoomOrDisconnected(record.actorKey, 'moved_away');
    await transport.leaveRoom(socketId, previousRoomId);
    transport.emitToRoom(
      previousRoomId,
      'player:left',
      { actorKey: record.actorKey, roomId: previousRoomId },
      socketId,
    );

    registry.setRoom(socketId, STREET_ROOM_ID, exitPos, 'down', now());
    await transport.joinRoom(socketId, STREET_ROOM_ID);
    await clearOfficePresenceIfOwnerLeft(record, previousRoomId);

    const snapshot = buildSnapshotFor(record);
    transport.emitToSocket(socketId, 'player:snapshot', snapshot);
    transport.emitToRoom(STREET_ROOM_ID, 'player:joined', snapshot.self, socketId);
    emitOnlineCount(previousRoomId);
    emitOnlineCount(STREET_ROOM_ID);

    return {
      ok: true,
      self: snapshot.self,
      players: snapshot.players,
      onlineCount: snapshot.onlineCount,
    };
  };

  const moveToStreetTarget = async (
    socketId: string,
    record: PlayerRecord,
    targetPos: Point,
  ): Promise<PlayerTeleportAck> => {
    const previousRoomId = record.roomId;
    voiceManager.handlePlayerLeftRoomOrDisconnected(record.actorKey, 'moved_away');
    if (previousRoomId !== STREET_ROOM_ID) {
      await transport.leaveRoom(socketId, previousRoomId);
      transport.emitToRoom(
        previousRoomId,
        'player:left',
        { actorKey: record.actorKey, roomId: previousRoomId },
        socketId,
      );
      registry.setRoom(socketId, STREET_ROOM_ID, targetPos, 'down', now());
      await transport.joinRoom(socketId, STREET_ROOM_ID);
      await clearOfficePresenceIfOwnerLeft(record, previousRoomId);

      const snapshot = buildSnapshotFor(record);
      transport.emitToSocket(socketId, 'player:snapshot', snapshot);
      transport.emitToRoom(STREET_ROOM_ID, 'player:joined', snapshot.self, socketId);
      emitOnlineCount(previousRoomId);
      emitOnlineCount(STREET_ROOM_ID);

      return {
        ok: true,
        self: snapshot.self,
        players: snapshot.players,
        onlineCount: snapshot.onlineCount,
      };
    }

    registry.move(socketId, targetPos, 'down', false, now());
    const snapshot = registry.toSnapshot(record);

    transport.emitToSocket(socketId, 'player:position_corrected', {
      x: targetPos.x,
      y: targetPos.y,
      direction: 'down',
      roomId: STREET_ROOM_ID,
      reason: 'teleport',
    });
    transport.emitToRoom(
      STREET_ROOM_ID,
      'player:moved',
      {
        actorKey: record.actorKey,
        x: targetPos.x,
        y: targetPos.y,
        direction: 'down',
        isMoving: false,
        roomId: STREET_ROOM_ID,
      },
      socketId,
    );

    return { ok: true, self: snapshot };
  };

  const checkTeleportRateLimit = (socketId: string, actorKey: string): string | null => {
    const currentMs = now();
    const lastAt = lastTeleportAtByActor.get(actorKey);
    if (lastAt !== undefined && currentMs - lastAt < TELEPORT_RATE_LIMIT_MS) {
      const message = 'Aguarde alguns segundos antes de teleportar novamente.';
      transport.emitToSocket(socketId, 'player:rate_limited', {
        action: 'teleport',
        message,
      });
      return message;
    }
    lastTeleportAtByActor.set(actorKey, currentMs);
    return null;
  };

  const handleTeleportLot = async (
    socketId: string,
    payload: PlayerTeleportLotPayload,
  ): Promise<PlayerTeleportAck> => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      return { ok: false, error: 'Jogador ainda nao entrou na cidade.' };
    }

    const limitMessage = checkTeleportRateLimit(socketId, record.actorKey);
    if (limitMessage) {
      return { ok: false, error: limitMessage };
    }

    let targetPos: Point | null = null;
    if ('storeSlug' in payload) {
      const store = await storeRepo.getPublicStoreBySlug(payload.storeSlug);
      if (store && store.lotIndex !== null) {
        targetPos = getSafeLotEntryPoint(store.streetId, store.lotIndex, unlockedBlocks);
      } else {
        targetPos = getSafeStoreExitPoint(payload.storeSlug, unlockedBlocks);
      }
    } else {
      const streetId = payload.streetId?.trim() || STREET_1_ID;
      targetPos = getSafeLotEntryPoint(streetId, payload.lotIndex, unlockedBlocks);
    }

    if (!targetPos) {
      return { ok: false, error: 'Lote invalido na metropole.' };
    }

    return moveToStreetTarget(socketId, record, targetPos);
  };

  const handleTeleportDistrict = async (
    socketId: string,
    payload: PlayerTeleportDistrictPayload,
  ): Promise<PlayerTeleportAck> => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      return { ok: false, error: 'Jogador ainda nao entrou na cidade.' };
    }

    const limitMessage = checkTeleportRateLimit(socketId, record.actorKey);
    if (limitMessage) {
      return { ok: false, error: limitMessage };
    }

    const district = BLOCK0_LAYOUT.districts.find((d) => d.id === payload.districtId);
    if (!district) {
      return { ok: false, error: 'Distrito invalido.' };
    }

    const solids = getActiveColliders(unlockedBlocks).map((c) => c.rect);
    const targetPos = resolveMovementCollision(
      BLOCK0_LAYOUT.spawn,
      district.fastTravelPoint,
      solids,
      BLOCK0_LAYOUT.worldBounds,
    );

    return moveToStreetTarget(socketId, record, targetPos);
  };

  const handleChatSend = async (
    socketId: string,
    payload: ChatSendPayload,
  ): Promise<ChatSendAck> => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      const errorPayload: ChatErrorPayload = {
        code: 'not_joined',
        message: 'Entre na cidade antes de enviar mensagens.',
      };
      transport.emitToSocket(socketId, 'chat:error', errorPayload);
      return { ok: false, code: 'not_joined', error: errorPayload.message };
    }

    const result = chatService.submit(record, payload?.text, now());
    if (!result.ok) {
      transport.emitToSocket(socketId, 'chat:error', {
        code: result.code,
        message: result.error,
        retryAfterMs: result.retryAfterMs,
      });
      return result;
    }

    const candidates =
      record.roomId === STREET_ROOM_ID
        ? registry.queryRoomRadius(STREET_ROOM_ID, { x: record.x, y: record.y }, CHAT_RADIUS_PX)
        : registry.listByRoom(record.roomId);

    const message: ChatMessagePayload = result.message;
    for (const candidate of candidates) {
      if (candidate.actorKey === record.actorKey) {
        transport.emitToSocket(candidate.socketId, 'chat:message', message);
        continue;
      }
      const blocked = await safetyRepo.isBlockedBetween(record.actorKey, candidate.actorKey);
      if (!blocked) {
        transport.emitToSocket(candidate.socketId, 'chat:message', message);
      }
    }

    return result;
  };

  const broadcastEmote = async (
    sender: PlayerRecord,
    payload: PlayerEmotePayload,
  ): Promise<void> => {
    const roomPlayers = registry.listByRoom(sender.roomId);
    for (const candidate of roomPlayers) {
      if (candidate.actorKey === sender.actorKey) {
        transport.emitToSocket(candidate.socketId, 'player:emote', payload);
        continue;
      }
      const blocked = await safetyRepo.isBlockedBetween(sender.actorKey, candidate.actorKey);
      if (!blocked) {
        transport.emitToSocket(candidate.socketId, 'player:emote', payload);
      }
    }
  };

  const handleEmote = async (
    socketId: string,
    payload: { emote: EmoteKind; toggleOff?: boolean },
  ): Promise<SocketActionAck> => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      return { ok: false, error: 'Entre na cidade antes de usar emotes.' };
    }

    if (!payload || typeof payload.emote !== 'string' || !isValidEmoteKind(payload.emote)) {
      return { ok: false, error: 'Emote inválido.' };
    }

    const currentMs = now();
    const recent = (emoteTimestampsByActor.get(record.actorKey) ?? []).filter(
      (ts) => currentMs - ts < EMOTE_RATE_LIMIT_WINDOW_MS,
    );
    if (recent.length >= EMOTE_RATE_LIMIT_MAX) {
      emoteTimestampsByActor.set(record.actorKey, recent);
      const message = 'Muitos emotes em pouco tempo. Aguarde um instante.';
      transport.emitToSocket(socketId, 'player:rate_limited', {
        action: 'emote',
        message,
      });
      return { ok: false, error: message };
    }
    recent.push(currentMs);
    emoteTimestampsByActor.set(record.actorKey, recent);

    let active = true;
    if (payload.emote === 'sit') {
      active = payload.toggleOff ? false : record.activeEmote !== 'sit';
      record.activeEmote = active ? 'sit' : null;
    } else if (record.activeEmote === 'sit') {
      record.activeEmote = null;
    }

    const eventPayload: PlayerEmotePayload = {
      actorKey: record.actorKey,
      roomId: record.roomId,
      emote: payload.emote,
      active,
      timestamp: new Date(currentMs).toISOString(),
    };
    await broadcastEmote(record, eventPayload);

    return { ok: true, self: registry.toSnapshot(record) };
  };

  const handleDisconnect = (socketId: string): void => {
    const removed = registry.remove(socketId);
    if (!removed) {
      return;
    }
    voiceManager.handlePlayerLeftRoomOrDisconnected(removed.actorKey, 'disconnected');
    void clearOfficePresenceIfOwnerLeft(removed, removed.roomId);
    transport.emitToRoom(
      removed.roomId,
      'player:left',
      { actorKey: removed.actorKey, roomId: removed.roomId },
      socketId,
    );
    emitOnlineCount(removed.roomId);
  };

  const refreshUserCommunityProfile = async (userId: string): Promise<void> => {
    const matching = registry
      .listAllAuthenticated()
      .filter((record) => record.authUser?.id === userId);
    if (matching.length === 0) {
      return;
    }
    const [topics, helpfulCount, internalUser] = await Promise.all([
      communityRepo ? communityRepo.getUserTopics(userId) : Promise.resolve(null),
      communityRepo ? communityRepo.countHelpfulRepliesForUser(userId) : Promise.resolve(null),
      authRepo ? authRepo.findUserById(userId) : Promise.resolve(null),
    ]);
    for (const record of matching) {
      if (topics) {
        record.offerTopics = topics.offer;
        record.needTopics = topics.need;
      }
      if (helpfulCount !== null) {
        record.helpfulRepliesCount = helpfulCount;
      }
      if (internalUser && record.authUser) {
        record.authUser.isHost = internalUser.isHost;
        record.isHost = internalUser.isHost;
      }
      transport.emitToRoom(record.roomId, 'player:profile_updated', registry.toSnapshot(record));
    }
  };

  const listOnlineAuthenticatedPlayers = (): PlayerRecord[] => {
    const seenUsers = new Set<string>();
    const unique: PlayerRecord[] = [];
    for (const record of registry.listAllAuthenticated()) {
      const userId = record.authUser?.id;
      if (!userId || seenUsers.has(userId)) {
        continue;
      }
      seenUsers.add(userId);
      unique.push(record);
    }
    return unique;
  };

  const emitNotificationToUser = (
    userId: string,
    payload: { notification: NotificationItem; unreadCount: number },
  ): number => {
    const matching = registry
      .listAllAuthenticated()
      .filter((record) => record.authUser?.id === userId);
    for (const record of matching) {
      transport.emitToSocket(record.socketId, 'notification:new', payload);
    }
    return matching.length;
  };

  return {
    registry,
    voiceManager,
    registerUnlockedBlock,
    getOfficePresence: (storeSlug) => officePresences.get(storeSlug),
    getDistrictOnlineCounts,
    getChatMessageById: (id) => chatService.getMessageById(id),
    getActorIpHash,
    kickActorSockets,
    refreshUserCommunityProfile,
    listOnlineAuthenticatedPlayers,
    emitNotificationToUser,
    notifyBlockUpdated,
    handleJoin,
    handleMove,
    handleUpdateProfile,
    handleEnterStore,
    handleExitStore,
    handleTeleportLot,
    handleTeleportDistrict,
    handleChatSend,
    handleEmote,
    handleDisconnect,
  };
}

export interface SocketServerOptions {
  allowedOrigins: Set<string>;
  storeRepo: StoreRepository;
  safetyRepo: SafetyRepository;
  authRepo?: AuthRepository;
  communityRepo?: CommunityRepository;
  cookieSecret: string;
  features?: FeatureFlags;
  initialUnlockedBlocks?: TownBlockRecord[];
}

export interface RealtimeController {
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  registry: PlayerRegistry;
  voiceManager: VoiceManager;
  getOfficePresence: (storeSlug: string) => OfficePresencePayload | undefined;
  getDistrictOnlineCounts: () => Record<DistrictId, number>;
  getChatMessageById: (id: string) => BufferedChatMessage | undefined;
  getActorIpHash: (actorKey: string) => string | null;
  kickActorSockets: (actorKey: string, payload: ModerationKickedPayload) => number;
  refreshUserCommunityProfile: (userId: string) => Promise<void>;
  listOnlineAuthenticatedPlayers: () => PlayerRecord[];
  emitNotificationToUser: (
    userId: string,
    payload: { notification: NotificationItem; unreadCount: number },
  ) => number;
  notifyBlockUpdated: (actorA: string, actorB: string) => Promise<void>;
  emitStoreCreated: (store: PublicStoreDetail) => void;
  emitStoreUpdated: (store: PublicStoreDetail) => void;
  emitStoreRemoved: (payload: StoreRemovedPayload) => void;
  emitBlockUnlocked: (payload: BlockUnlockedPayload) => void;
  emitBillboardsRotated: (payload: BillboardsRotatedPayload) => void;
  close: () => Promise<void>;
}

export function attachSocketServer(
  app: FastifyInstance,
  options: SocketServerOptions,
): RealtimeController {
  const { allowedOrigins, storeRepo, safetyRepo, authRepo, communityRepo, cookieSecret, features } =
    options;
  const normalizeOrigin = (origin: string): string => origin.replace(/\/+$/, '');

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(app.server, {
    cors: {
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(normalizeOrigin(origin))) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS'), false);
      },
      credentials: true,
      methods: ['GET', 'POST'],
    },
  });

  const transport: RealtimeTransport = {
    joinRoom: (socketId, roomId) => {
      io.sockets.sockets.get(socketId)?.join(roomId);
    },
    leaveRoom: (socketId, roomId) => {
      io.sockets.sockets.get(socketId)?.leave(roomId);
    },
    disconnectSocket: (socketId) => {
      io.sockets.sockets.get(socketId)?.disconnect(true);
    },
    emitToSocket: (socketId, event, payload) => {
      const target = io.sockets.sockets.get(socketId);
      if (target) {
        (target.emit as (ev: string, data: unknown) => boolean)(event, payload);
      }
    },
    emitToRoom: (roomId, event, payload, excludeSocketId) => {
      const emitter = excludeSocketId ? io.to(roomId).except(excludeSocketId) : io.to(roomId);
      (emitter.emit as (ev: string, data: unknown) => boolean)(event, payload);
    },
    emitAll: (event, payload) => {
      (io.emit as (ev: string, data: unknown) => boolean)(event, payload);
    },
  };

  const handlers = createRealtimeHandlers({
    storeRepo,
    safetyRepo,
    communityRepo,
    authRepo,
    transport,
    features,
    initialUnlockedBlocks: options.initialUnlockedBlocks,
  });

  const resolveSocketIdentity = async (
    cookieHeader: string | undefined,
    remoteAddress: string | undefined,
    forwardedForHeader: string | string[] | undefined,
  ): Promise<JoinIdentityContext> => {
    const clientIp = resolveSocketClientIp(remoteAddress, forwardedForHeader);
    const ipHash = hashClientIp(clientIp, cookieSecret);
    if (authRepo) {
      const rawToken = parseCookieValue(cookieHeader, SESSION_COOKIE_NAME);
      if (rawToken) {
        const session = await authRepo.findValidSessionByTokenHash(hashToken(rawToken));
        if (session && session.user.status !== 'suspended') {
          return {
            authUser: {
              id: session.user.id,
              displayName: session.user.displayName,
              role: session.user.role,
              emailVerified: session.user.emailVerified,
              isHost: Boolean(session.user.isHost),
            },
            serverActorKey: session.user.id,
            ipHash,
            enforceServerIdentity: true,
          };
        }
      }
    }

    const rawGuestCookie = parseCookieValue(cookieHeader, GUEST_COOKIE_NAME);
    const verifiedGuest = verifyGuestActorKey(rawGuestCookie, cookieSecret);
    return {
      authUser: null,
      serverActorKey: verifiedGuest ?? `guest:${randomUUID()}`,
      ipHash,
      enforceServerIdentity: true,
    };
  };

  io.on('connection', (socket) => {
    const identityPromise = resolveSocketIdentity(
      socket.handshake.headers.cookie,
      socket.handshake.address,
      socket.handshake.headers['x-forwarded-for'],
    );

    void identityPromise.then(async (identity) => {
      const sanction = await safetyRepo.findActiveSanction({
        actorKey: identity.serverActorKey,
        userId: identity.authUser?.id ?? null,
        ipHash: identity.ipHash,
      });
      if (sanction) {
        socket.emit('moderation:kicked', {
          action: 'suspend',
          reason: sanction.reason,
          expiresAt: sanction.expiresAt,
        });
        socket.disconnect(true);
      }
    });

    socket.on('player:join', (payload, ack) => {
      void identityPromise
        .then((identity) => handlers.handleJoin(socket.id, payload, identity))
        .then((res) => ack?.(res));
    });
    socket.on('player:move', (payload) => {
      handlers.handleMove(socket.id, payload);
    });
    socket.on('player:update_profile', (payload, ack) => {
      ack?.(handlers.handleUpdateProfile(socket.id, payload));
    });
    socket.on('player:enter_store', (payload, ack) => {
      void handlers.handleEnterStore(socket.id, payload).then((res) => ack?.(res));
    });
    socket.on('player:exit_store', (ack) => {
      void handlers.handleExitStore(socket.id).then((res) => ack?.(res));
    });
    socket.on('player:teleport_lot', (payload, ack) => {
      void handlers.handleTeleportLot(socket.id, payload).then((res) => ack?.(res));
    });
    socket.on('player:teleport_district', (payload, ack) => {
      void handlers.handleTeleportDistrict(socket.id, payload).then((res) => ack?.(res));
    });
    socket.on('chat:send', (payload, ack) => {
      void handlers.handleChatSend(socket.id, payload).then((res) => ack?.(res));
    });
    socket.on('player:emote', (payload, ack) => {
      void handlers.handleEmote(socket.id, payload).then((res) => ack?.(res));
    });
    socket.on('voice:invite', (payload) => {
      void handlers.voiceManager.handleInvite(socket.id, payload);
    });
    socket.on('voice:accept', (payload) => {
      void handlers.voiceManager.handleAccept(socket.id, payload);
    });
    socket.on('voice:decline', (payload) => {
      handlers.voiceManager.handleDecline(socket.id, payload);
    });
    socket.on('voice:leave', (payload) => {
      handlers.voiceManager.handleLeave(socket.id, payload);
    });
    socket.on('voice:mute_state', (payload) => {
      handlers.voiceManager.handleMuteState(socket.id, payload);
    });
    socket.on('voice:offer', (payload) => {
      void handlers.voiceManager.handleSignal(socket.id, 'voice:offer', payload);
    });
    socket.on('voice:answer', (payload) => {
      void handlers.voiceManager.handleSignal(socket.id, 'voice:answer', payload);
    });
    socket.on('voice:ice', (payload) => {
      void handlers.voiceManager.handleSignal(socket.id, 'voice:ice', payload);
    });
    socket.on('disconnect', () => {
      handlers.handleDisconnect(socket.id);
    });
  });

  const close = async (): Promise<void> => {
    await new Promise<void>((resolveClose) => {
      io.close(() => {
        resolveClose();
      });
    });
  };

  return {
    io,
    registry: handlers.registry,
    voiceManager: handlers.voiceManager,
    getOfficePresence: handlers.getOfficePresence,
    getDistrictOnlineCounts: handlers.getDistrictOnlineCounts,
    getChatMessageById: handlers.getChatMessageById,
    getActorIpHash: handlers.getActorIpHash,
    kickActorSockets: handlers.kickActorSockets,
    refreshUserCommunityProfile: handlers.refreshUserCommunityProfile,
    listOnlineAuthenticatedPlayers: handlers.listOnlineAuthenticatedPlayers,
    emitNotificationToUser: handlers.emitNotificationToUser,
    notifyBlockUpdated: handlers.notifyBlockUpdated,
    emitStoreCreated: (store) => {
      io.emit('store:created', { store });
    },
    emitStoreUpdated: (store) => {
      io.emit('store:updated', { store });
    },
    emitStoreRemoved: (payload) => {
      io.emit('store:removed', payload);
    },
    emitBlockUnlocked: (payload) => {
      handlers.registerUnlockedBlock({
        streetId: payload.streetId,
        blockIndex: payload.blockIndex,
        unlockedAt: payload.unlockedAt,
      });
      io.emit('block:unlocked', payload);
    },
    emitBillboardsRotated: (payload) => {
      io.emit('billboards:rotated', payload);
    },
    close,
  };
}
