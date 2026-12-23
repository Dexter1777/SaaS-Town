import type { EmoteKind, PlayerEmotePayload } from './livingCityTypes.js';
import type { NotificationItem } from './notificationTypes.js';
import type {
  ActiveBillboardSlot,
  AvatarSkinId,
  ChatMessagePayload,
  Direction,
  DistrictId,
  ModerationAction,
  PlayerSnapshot,
  PublicStoreDetail,
  RoomId,
} from './types.js';
import type {
  OfficePresencePayload,
  VoiceInvitePayload,
  VoiceParticipant,
  VoiceRoomId,
  VoiceRoomStatePayload,
  VoiceSignalPayload,
} from './voiceTypes.js';

export function storeRoomId(slug: string): RoomId {
  return `store:${slug}`;
}

export interface PlayerJoinPayload {
  /** Opcional/legado: o servidor deriva a identidade exclusivamente de cookies HttpOnly assinados. */
  actorKey?: string;
  displayName: string;
  skin: AvatarSkinId;
  intentTag: string;
  roomId?: RoomId;
}

export type PlayerJoinAck =
  | {
      ok: true;
      self: PlayerSnapshot;
      players: PlayerSnapshot[];
      onlineCount: number;
    }
  | {
      ok: false;
      error: string;
    };

export interface PlayerMovePayload {
  x: number;
  y: number;
  direction: Direction;
  isMoving: boolean;
  seq?: number;
}

export interface PlayerUpdateProfilePayload {
  displayName?: string;
  skin?: AvatarSkinId;
  intentTag?: string;
}

export type SocketActionAck =
  | {
      ok: true;
      self?: PlayerSnapshot;
    }
  | {
      ok: false;
      error: string;
    };

export interface PlayerEnterStorePayload {
  storeSlug: string;
}

export type RoomTransitionAck =
  | {
      ok: true;
      self: PlayerSnapshot;
      players: PlayerSnapshot[];
      onlineCount: number;
    }
  | {
      ok: false;
      error: string;
    };

export type PlayerTeleportLotPayload =
  | {
      streetId?: string;
      lotIndex: number;
    }
  | {
      storeSlug: string;
    };

export interface PlayerTeleportDistrictPayload {
  districtId: DistrictId;
}

export interface BlockUnlockedPayload {
  streetId: string;
  blockIndex: number;
  unlockedAt: string;
  newLotIndices: number[];
}

export interface BillboardsRotatedPayload {
  slots: ActiveBillboardSlot[];
  rotatedAt: string;
}

export type PlayerTeleportAck =
  | {
      ok: true;
      self: PlayerSnapshot;
      players?: PlayerSnapshot[];
      onlineCount?: number;
    }
  | {
      ok: false;
      error: string;
    };

export interface ChatSendPayload {
  text: string;
}

export type ChatErrorCode = 'rate_limited' | 'invalid_message' | 'not_joined' | 'blocked';

export type ChatSendAck =
  | {
      ok: true;
      message: ChatMessagePayload;
    }
  | {
      ok: false;
      code: ChatErrorCode;
      error: string;
      retryAfterMs?: number;
    };

export interface PlayerSnapshotEventPayload {
  self: PlayerSnapshot;
  players: PlayerSnapshot[];
  roomId: RoomId;
  onlineCount: number;
}

export interface PlayerMovedPayload {
  actorKey: string;
  x: number;
  y: number;
  direction: Direction;
  isMoving: boolean;
  roomId: RoomId;
}

export interface PlayerLeftPayload {
  actorKey: string;
  roomId: RoomId;
}

export type PositionCorrectionReason =
  'collision' | 'speed' | 'bounds' | 'room_mismatch' | 'teleport';

export interface PlayerPositionCorrectedPayload {
  x: number;
  y: number;
  direction: Direction;
  roomId: RoomId;
  reason: PositionCorrectionReason;
}

export interface RoomOnlineCountPayload {
  roomId: RoomId;
  roomCount: number;
  totalCount: number;
}

export interface ChatErrorPayload {
  code: ChatErrorCode;
  message: string;
  retryAfterMs?: number;
}

export interface SafetyBlockUpdatedPayload {
  blockedActorKeys: string[];
}

export interface StoreEventPayload {
  store: PublicStoreDetail;
}

export interface StoreRemovedPayload {
  slug: string;
  streetId: string;
  lotIndex: number | null;
}

export type VoiceLeaveReason = 'left' | 'moved_away' | 'blocked' | 'disconnected' | 'switched';

export type VoiceErrorCode =
  'AUTH_REQUIRED' | 'ROOM_FULL' | 'BLOCKED' | 'INVALID_ZONE' | 'NOT_IN_ZONE' | 'TARGET_UNAVAILABLE';

export interface ClientToServerEvents {
  'player:join': (payload: PlayerJoinPayload, ack?: (response: PlayerJoinAck) => void) => void;
  'player:move': (payload: PlayerMovePayload) => void;
  'player:update_profile': (
    payload: PlayerUpdateProfilePayload,
    ack?: (response: SocketActionAck) => void,
  ) => void;
  'player:enter_store': (
    payload: PlayerEnterStorePayload,
    ack?: (response: RoomTransitionAck) => void,
  ) => void;
  'player:exit_store': (ack?: (response: RoomTransitionAck) => void) => void;
  'player:teleport_lot': (
    payload: PlayerTeleportLotPayload,
    ack?: (response: PlayerTeleportAck) => void,
  ) => void;
  'player:teleport_district': (
    payload: PlayerTeleportDistrictPayload,
    ack?: (response: PlayerTeleportAck) => void,
  ) => void;
  'chat:send': (payload: ChatSendPayload, ack?: (response: ChatSendAck) => void) => void;
  'voice:invite': (payload: { voiceRoomId: VoiceRoomId; targetActorKey?: string }) => void;
  'voice:accept': (payload: { inviteId?: string; voiceRoomId: VoiceRoomId }) => void;
  'voice:decline': (payload: { inviteId: string; voiceRoomId: VoiceRoomId }) => void;
  'voice:leave': (payload: { voiceRoomId: VoiceRoomId }) => void;
  'voice:mute_state': (payload: { voiceRoomId: VoiceRoomId; muted: boolean }) => void;
  'voice:offer': (payload: VoiceSignalPayload) => void;
  'voice:answer': (payload: VoiceSignalPayload) => void;
  'voice:ice': (payload: VoiceSignalPayload) => void;
  'player:emote': (
    payload: { emote: EmoteKind; toggleOff?: boolean },
    ack?: (response: SocketActionAck) => void,
  ) => void;
}

export interface ModerationKickedPayload {
  action: ModerationAction;
  reason: string;
  expiresAt: string | null;
}

export interface PlayerRateLimitedPayload {
  action: 'teleport' | 'profile' | 'voice_invite' | 'emote';
  message: string;
}

export interface ServerToClientEvents {
  'player:snapshot': (payload: PlayerSnapshotEventPayload) => void;
  'player:joined': (player: PlayerSnapshot) => void;
  'player:moved': (payload: PlayerMovedPayload) => void;
  'player:left': (payload: PlayerLeftPayload) => void;
  'player:profile_updated': (player: PlayerSnapshot) => void;
  'player:position_corrected': (payload: PlayerPositionCorrectedPayload) => void;
  'player:rate_limited': (payload: PlayerRateLimitedPayload) => void;
  'moderation:kicked': (payload: ModerationKickedPayload) => void;
  'room:online_count': (payload: RoomOnlineCountPayload) => void;
  'chat:message': (message: ChatMessagePayload) => void;
  'chat:error': (payload: ChatErrorPayload) => void;
  'safety:block_updated': (payload: SafetyBlockUpdatedPayload) => void;
  'store:created': (payload: StoreEventPayload) => void;
  'store:updated': (payload: StoreEventPayload) => void;
  'store:removed': (payload: StoreRemovedPayload) => void;
  'voice:invite': (payload: VoiceInvitePayload) => void;
  'voice:declined': (payload: {
    inviteId: string;
    voiceRoomId: VoiceRoomId;
    byDisplayName: string;
  }) => void;
  'voice:room_state': (payload: VoiceRoomStatePayload) => void;
  'voice:participant_joined': (payload: {
    voiceRoomId: VoiceRoomId;
    participant: VoiceParticipant;
  }) => void;
  'voice:participant_left': (payload: {
    voiceRoomId: VoiceRoomId;
    actorKey: string;
    reason: VoiceLeaveReason;
  }) => void;
  'voice:mute_state': (payload: {
    voiceRoomId: VoiceRoomId;
    actorKey: string;
    muted: boolean;
  }) => void;
  'voice:offer': (payload: VoiceSignalPayload) => void;
  'voice:answer': (payload: VoiceSignalPayload) => void;
  'voice:ice': (payload: VoiceSignalPayload) => void;
  'voice:error': (payload: { code: VoiceErrorCode; message: string }) => void;
  'office:presence_changed': (payload: OfficePresencePayload) => void;
  'office:presence_snapshot': (payload: { presences: OfficePresencePayload[] }) => void;
  'block:unlocked': (payload: BlockUnlockedPayload) => void;
  'billboards:rotated': (payload: BillboardsRotatedPayload) => void;
  'notification:new': (payload: { notification: NotificationItem; unreadCount: number }) => void;
  'player:emote': (payload: PlayerEmotePayload) => void;
}
