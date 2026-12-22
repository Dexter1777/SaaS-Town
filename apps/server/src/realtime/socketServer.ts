import {
  AVATAR_SKIN_IDS,
  type AvatarSkinId,
  BLOCK0_LAYOUT,
  CHAT_RADIUS_PX,
  type ChatErrorPayload,
  type ChatMessagePayload,
  type ChatSendAck,
  type ChatSendPayload,
  type ClientToServerEvents,
  clampPositionToBounds,
  type Direction,
  getRoomCollisionContext,
  getStoreInteriorLayout,
  INTENT_TAG_MAX_LENGTH,
  PLAYER_HITBOX,
  PLAYER_MAX_SPEED_PX_PER_SEC,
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
  type PlayerTeleportLotPayload,
  type PlayerUpdateProfilePayload,
  type Point,
  type PositionCorrectionReason,
  type PublicStoreDetail,
  type RoomId,
  type RoomOnlineCountPayload,
  type RoomTransitionAck,
  resolveMovementCollision,
  type SafetyBlockUpdatedPayload,
  type ServerToClientEvents,
  type SocketActionAck,
  STREET_ROOM_ID,
  type StoreRemovedPayload,
  sanitizeDisplayName,
  storeRoomId,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import type { SafetyRepository } from '../db/safetyRepository.js';
import type { StoreRepository } from '../db/storeRepository.js';
import { ChatService } from './chatService.js';
import { type PlayerRecord, PlayerRegistry } from './playerRegistry.js';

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

function getSafeLotEntryPoint(lotIndex: number): Point | null {
  const lot = BLOCK0_LAYOUT.lots.find((item) => item.lotIndex === lotIndex);
  if (!lot) {
    return null;
  }

  const desired: Point = lot.doorRect
    ? {
        x: lot.doorRect.x + lot.doorRect.width / 2,
        y: lot.doorRect.y + lot.doorRect.height + 12,
      }
    : {
        x: lot.bounds.x + lot.bounds.width / 2,
        y: lot.bounds.y + lot.bounds.height + 12,
      };

  const solids = BLOCK0_LAYOUT.colliders.map((c) => c.rect);
  return resolveMovementCollision(BLOCK0_LAYOUT.spawn, desired, solids, BLOCK0_LAYOUT.worldBounds);
}

function getSafeStoreExitPoint(storeSlug: string): Point {
  const lot = BLOCK0_LAYOUT.lots.find((item) => item.storeSlug === storeSlug);
  if (!lot) {
    return { ...BLOCK0_LAYOUT.spawn };
  }
  return getSafeLotEntryPoint(lot.lotIndex) ?? { ...BLOCK0_LAYOUT.spawn };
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

export interface RealtimeHandlersOptions {
  storeRepo: StoreRepository;
  safetyRepo: SafetyRepository;
  transport: RealtimeTransport;
  now?: () => number;
}

export interface RealtimeHandlers {
  registry: PlayerRegistry;
  notifyBlockUpdated: (actorA: string, actorB: string) => Promise<void>;
  handleJoin: (socketId: string, payload: PlayerJoinPayload) => Promise<PlayerJoinAck>;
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
  handleChatSend: (socketId: string, payload: ChatSendPayload) => Promise<ChatSendAck>;
  handleDisconnect: (socketId: string) => void;
}

export function createRealtimeHandlers(options: RealtimeHandlersOptions): RealtimeHandlers {
  const { storeRepo, safetyRepo, transport } = options;
  const now = options.now ?? (() => Date.now());
  const registry = new PlayerRegistry();
  const chatService = new ChatService();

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

  const handleJoin = async (
    socketId: string,
    payload: PlayerJoinPayload,
  ): Promise<PlayerJoinAck> => {
    try {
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

      const actorKey = sanitizeActorKey(payload.actorKey, socketId);
      const safeSpawn = clampPositionToBounds(roomCtx.spawn, roomCtx.bounds);

      const record = registry.upsert({
        socketId,
        actorKey,
        displayName: sanitizeDisplayName(payload.displayName ?? ''),
        skin: normalizeSkin(payload.skin),
        intentTag: sanitizeIntentTag(payload.intentTag),
        roomId: targetRoom,
        x: safeSpawn.x,
        y: safeSpawn.y,
        direction: 'down',
        isMoving: false,
        lastMoveAtMs: now(),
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
    const solids = roomCtx.colliders.map((collider) => collider.rect);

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

    const updated = registry.updateProfile(socketId, {
      displayName:
        payload.displayName !== undefined
          ? sanitizeDisplayName(payload.displayName, record.displayName)
          : undefined,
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
      await transport.leaveRoom(socketId, previousRoomId);
      transport.emitToRoom(
        previousRoomId,
        'player:left',
        { actorKey: record.actorKey, roomId: previousRoomId },
        socketId,
      );
    }

    registry.setRoom(socketId, nextRoomId, interior.spawn, 'up', now());
    await transport.joinRoom(socketId, nextRoomId);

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
    const exitPos = getSafeStoreExitPoint(storeSlug);

    await transport.leaveRoom(socketId, previousRoomId);
    transport.emitToRoom(
      previousRoomId,
      'player:left',
      { actorKey: record.actorKey, roomId: previousRoomId },
      socketId,
    );

    registry.setRoom(socketId, STREET_ROOM_ID, exitPos, 'down', now());
    await transport.joinRoom(socketId, STREET_ROOM_ID);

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

  const handleTeleportLot = async (
    socketId: string,
    payload: PlayerTeleportLotPayload,
  ): Promise<PlayerTeleportAck> => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      return { ok: false, error: 'Jogador ainda nao entrou na cidade.' };
    }

    const targetPos = getSafeLotEntryPoint(payload.lotIndex);
    if (!targetPos) {
      return { ok: false, error: 'Lote invalido na Rua 1.' };
    }

    const previousRoomId = record.roomId;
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

  const handleDisconnect = (socketId: string): void => {
    const removed = registry.remove(socketId);
    if (!removed) {
      return;
    }
    transport.emitToRoom(
      removed.roomId,
      'player:left',
      { actorKey: removed.actorKey, roomId: removed.roomId },
      socketId,
    );
    emitOnlineCount(removed.roomId);
  };

  return {
    registry,
    notifyBlockUpdated,
    handleJoin,
    handleMove,
    handleUpdateProfile,
    handleEnterStore,
    handleExitStore,
    handleTeleportLot,
    handleChatSend,
    handleDisconnect,
  };
}

export interface SocketServerOptions {
  allowedOrigins: Set<string>;
  storeRepo: StoreRepository;
  safetyRepo: SafetyRepository;
}

export interface RealtimeController {
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  registry: PlayerRegistry;
  notifyBlockUpdated: (actorA: string, actorB: string) => Promise<void>;
  emitStoreCreated: (store: PublicStoreDetail) => void;
  emitStoreUpdated: (store: PublicStoreDetail) => void;
  emitStoreRemoved: (payload: StoreRemovedPayload) => void;
  close: () => Promise<void>;
}

export function attachSocketServer(
  app: FastifyInstance,
  options: SocketServerOptions,
): RealtimeController {
  const { allowedOrigins, storeRepo, safetyRepo } = options;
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
    transport,
  });

  io.on('connection', (socket) => {
    socket.on('player:join', (payload, ack) => {
      void handlers.handleJoin(socket.id, payload).then((res) => ack?.(res));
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
    socket.on('chat:send', (payload, ack) => {
      void handlers.handleChatSend(socket.id, payload).then((res) => ack?.(res));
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
    close,
  };
}
