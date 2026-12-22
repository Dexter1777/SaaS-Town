import type { AvatarSkinId } from './types.js';

/**
 * Identificador de sala de voz. Fase 3 usa zonas (`voice:plaza:*`, `voice:office:*`);
 * mantido extensível (`voice:${string}`) para a Fase 4 (voz por rua).
 */
export type VoiceRoomId = `voice:${string}`;

export type ZoneVoiceRoomId = `voice:plaza:${string}` | `voice:office:${string}`;
export type StreetVoiceRoomId = `voice:street:${string}`;

const PLAZA_PREFIX = 'voice:plaza:';
const OFFICE_PREFIX = 'voice:office:';
const STREET_PREFIX = 'voice:street:';

export function plazaVoiceRoomId(tableId: string): VoiceRoomId {
  return `${PLAZA_PREFIX}${tableId}`;
}

export function officeVoiceRoomId(storeSlug: string): VoiceRoomId {
  return `${OFFICE_PREFIX}${storeSlug}`;
}

export function streetVoiceRoomId(callId: string): VoiceRoomId {
  return `${STREET_PREFIX}${callId}`;
}

export function isZoneVoiceRoom(roomId: VoiceRoomId): roomId is ZoneVoiceRoomId {
  return (
    (roomId.startsWith(PLAZA_PREFIX) && roomId.length > PLAZA_PREFIX.length) ||
    (roomId.startsWith(OFFICE_PREFIX) && roomId.length > OFFICE_PREFIX.length)
  );
}

export function isStreetVoiceRoom(roomId: VoiceRoomId): roomId is StreetVoiceRoomId {
  return roomId.startsWith(STREET_PREFIX) && roomId.length > STREET_PREFIX.length;
}

export function isValidVoiceRoomId(roomId: string): roomId is VoiceRoomId {
  if (!roomId.startsWith('voice:')) {
    return false;
  }
  const candidate = roomId as VoiceRoomId;
  return isZoneVoiceRoom(candidate) || isStreetVoiceRoom(candidate);
}

export function parseOfficeVoiceSlug(roomId: VoiceRoomId): string | null {
  if (!roomId.startsWith(OFFICE_PREFIX)) {
    return null;
  }
  const slug = roomId.slice(OFFICE_PREFIX.length);
  return slug.length > 0 ? slug : null;
}

export function parsePlazaVoiceTableId(roomId: VoiceRoomId): string | null {
  if (!roomId.startsWith(PLAZA_PREFIX)) {
    return null;
  }
  const tableId = roomId.slice(PLAZA_PREFIX.length);
  return tableId.length > 0 ? tableId : null;
}

export interface VoiceParticipant {
  actorKey: string;
  displayName: string;
  skin: AvatarSkinId;
  muted: boolean;
  joinedAt: string;
}

export interface VoiceInvitePayload {
  inviteId: string;
  voiceRoomId: VoiceRoomId;
  roomLabel: string;
  fromActorKey: string;
  fromDisplayName: string;
  participants: VoiceParticipant[];
  createdAt: string;
}

export interface VoiceRoomStatePayload {
  voiceRoomId: VoiceRoomId;
  roomLabel: string;
  participants: VoiceParticipant[];
}

export interface VoiceSignalPayload {
  voiceRoomId: VoiceRoomId;
  fromActorKey: string;
  targetActorKey: string;
  sdp?: { type: 'offer' | 'answer'; sdp: string };
  candidate?: {
    candidate: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
  };
}

export interface VoiceConfigResponse {
  iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>;
  forceRelay: boolean;
  turnConfigured: boolean;
  privacyNotice: string;
}

export interface OfficePresencePayload {
  storeSlug: string;
  ownerOnline: boolean;
  inOfficeArea: boolean;
  ownerDisplayName: string | null;
}
