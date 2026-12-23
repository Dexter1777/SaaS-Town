import {
  type AvatarSkinId,
  type Direction,
  type PlayerSnapshot,
  type Point,
  type RoomId,
  SpatialGrid,
  type UserRole,
} from '@saas-town/shared';

export interface SocketAuthUser {
  id: string;
  displayName: string;
  role: UserRole;
  emailVerified: boolean;
  isHost?: boolean;
}

export interface PlayerRecord extends PlayerSnapshot {
  socketId: string;
  lastMoveAtMs: number;
  authUser?: SocketAuthUser | null;
  ipHash?: string | null;
}

export class PlayerRegistry {
  private readonly playersBySocket = new Map<string, PlayerRecord>();
  private readonly socketsByActorKey = new Map<string, Set<string>>();
  private readonly roomGrids = new Map<RoomId, SpatialGrid>();
  private readonly roomSockets = new Map<RoomId, Set<string>>();

  get size(): number {
    return this.playersBySocket.size;
  }

  getBySocket(socketId: string): PlayerRecord | undefined {
    return this.playersBySocket.get(socketId);
  }

  getSocketsByActorKey(actorKey: string): string[] {
    const sockets = this.socketsByActorKey.get(actorKey);
    return sockets ? Array.from(sockets) : [];
  }

  upsert(record: PlayerRecord): PlayerRecord {
    const existing = this.playersBySocket.get(record.socketId);
    if (existing) {
      this.removeFromIndexes(existing);
    }

    const stored: PlayerRecord = { ...record };
    this.playersBySocket.set(stored.socketId, stored);

    let actorSet = this.socketsByActorKey.get(stored.actorKey);
    if (!actorSet) {
      actorSet = new Set<string>();
      this.socketsByActorKey.set(stored.actorKey, actorSet);
    }
    actorSet.add(stored.socketId);

    this.getOrCreateRoomSockets(stored.roomId).add(stored.socketId);
    this.getOrCreateRoomGrid(stored.roomId).upsert(stored.socketId, { x: stored.x, y: stored.y });

    return stored;
  }

  move(
    socketId: string,
    position: Point,
    direction: Direction,
    isMoving: boolean,
    timestampMs: number,
  ): PlayerRecord | undefined {
    const record = this.playersBySocket.get(socketId);
    if (!record) {
      return undefined;
    }

    record.x = position.x;
    record.y = position.y;
    record.direction = direction;
    record.isMoving = isMoving;
    record.lastMoveAtMs = timestampMs;

    this.getOrCreateRoomGrid(record.roomId).upsert(socketId, position);
    return record;
  }

  setRoom(
    socketId: string,
    nextRoomId: RoomId,
    position: Point,
    direction: Direction,
    timestampMs: number,
  ): { previousRoomId: RoomId; record: PlayerRecord } | undefined {
    const record = this.playersBySocket.get(socketId);
    if (!record) {
      return undefined;
    }

    const previousRoomId = record.roomId;
    if (previousRoomId !== nextRoomId) {
      this.removeSocketFromRoom(previousRoomId, socketId);
      this.getOrCreateRoomSockets(nextRoomId).add(socketId);
    }

    record.roomId = nextRoomId;
    record.x = position.x;
    record.y = position.y;
    record.direction = direction;
    record.isMoving = false;
    record.lastMoveAtMs = timestampMs;

    this.getOrCreateRoomGrid(nextRoomId).upsert(socketId, position);
    return { previousRoomId, record };
  }

  updateProfile(
    socketId: string,
    patch: { displayName?: string; skin?: AvatarSkinId; intentTag?: string },
  ): PlayerRecord | undefined {
    const record = this.playersBySocket.get(socketId);
    if (!record) {
      return undefined;
    }

    if (patch.displayName !== undefined) {
      record.displayName = patch.displayName;
    }
    if (patch.skin !== undefined) {
      record.skin = patch.skin;
    }
    if (patch.intentTag !== undefined) {
      record.intentTag = patch.intentTag;
    }

    return record;
  }

  remove(socketId: string): PlayerRecord | undefined {
    const record = this.playersBySocket.get(socketId);
    if (!record) {
      return undefined;
    }

    this.removeFromIndexes(record);
    this.playersBySocket.delete(socketId);
    return record;
  }

  listByRoom(roomId: RoomId, excludeSocketId?: string): PlayerRecord[] {
    const sockets = this.roomSockets.get(roomId);
    if (!sockets) {
      return [];
    }

    const list: PlayerRecord[] = [];
    for (const socketId of sockets) {
      if (socketId === excludeSocketId) {
        continue;
      }
      const record = this.playersBySocket.get(socketId);
      if (record) {
        list.push(record);
      }
    }
    return list;
  }

  queryRoomRadius(roomId: RoomId, center: Point, radiusPx: number): PlayerRecord[] {
    const grid = this.roomGrids.get(roomId);
    if (!grid) {
      return [];
    }

    const nearbySocketIds = grid.queryRadius(center, radiusPx);
    const records: PlayerRecord[] = [];
    for (const socketId of nearbySocketIds) {
      const record = this.playersBySocket.get(socketId);
      if (record && record.roomId === roomId) {
        records.push(record);
      }
    }
    return records;
  }

  listAllAuthenticated(): PlayerRecord[] {
    const list: PlayerRecord[] = [];
    for (const record of this.playersBySocket.values()) {
      if (record.authUser) {
        list.push(record);
      }
    }
    return list;
  }

  getRoomCount(roomId: RoomId): number {
    return this.roomSockets.get(roomId)?.size ?? 0;
  }

  getTotalCount(): number {
    return this.playersBySocket.size;
  }

  toSnapshot(record: PlayerRecord): PlayerSnapshot {
    return {
      actorKey: record.actorKey,
      displayName: record.displayName,
      skin: record.skin,
      intentTag: record.intentTag,
      x: record.x,
      y: record.y,
      direction: record.direction,
      isMoving: record.isMoving,
      roomId: record.roomId,
      serverRole: record.authUser ? record.authUser.role : null,
      ...(record.offerTopics !== undefined ? { offerTopics: record.offerTopics } : {}),
      ...(record.needTopics !== undefined ? { needTopics: record.needTopics } : {}),
      ...(record.helpfulRepliesCount !== undefined
        ? { helpfulRepliesCount: record.helpfulRepliesCount }
        : {}),
      isHost: Boolean(record.authUser?.isHost ?? record.isHost),
      activeEmote: record.activeEmote ?? null,
    };
  }

  private removeFromIndexes(record: PlayerRecord): void {
    const actorSet = this.socketsByActorKey.get(record.actorKey);
    if (actorSet) {
      actorSet.delete(record.socketId);
      if (actorSet.size === 0) {
        this.socketsByActorKey.delete(record.actorKey);
      }
    }
    this.removeSocketFromRoom(record.roomId, record.socketId);
  }

  private removeSocketFromRoom(roomId: RoomId, socketId: string): void {
    const sockets = this.roomSockets.get(roomId);
    if (sockets) {
      sockets.delete(socketId);
      if (sockets.size === 0) {
        this.roomSockets.delete(roomId);
      }
    }

    const grid = this.roomGrids.get(roomId);
    if (grid) {
      grid.remove(socketId);
      if (grid.size === 0) {
        this.roomGrids.delete(roomId);
      }
    }
  }

  private getOrCreateRoomSockets(roomId: RoomId): Set<string> {
    let set = this.roomSockets.get(roomId);
    if (!set) {
      set = new Set<string>();
      this.roomSockets.set(roomId, set);
    }
    return set;
  }

  private getOrCreateRoomGrid(roomId: RoomId): SpatialGrid {
    let grid = this.roomGrids.get(roomId);
    if (!grid) {
      grid = new SpatialGrid(160);
      this.roomGrids.set(roomId, grid);
    }
    return grid;
  }
}
