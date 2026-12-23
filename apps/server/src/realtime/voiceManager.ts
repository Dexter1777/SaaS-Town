import { randomUUID } from 'node:crypto';
import {
  BLOCK0_LAYOUT,
  DEFAULT_FEATURE_FLAGS,
  type FeatureFlags,
  isStreetVoiceRoom,
  isValidVoiceRoomId,
  parseOfficeVoiceSlug,
  parsePlazaVoiceTableId,
  STREET_ROOM_ID,
  VOICE_INVITE_RATE_LIMIT_MS,
  VOICE_MAX_PARTICIPANTS,
  VOICE_TABLE_MAX_DISTANCE_PX,
  type VoiceErrorCode,
  type VoiceInvitePayload,
  type VoiceLeaveReason,
  type VoiceParticipant,
  type VoiceRoomId,
  type VoiceRoomStatePayload,
  type VoiceSignalPayload,
} from '@saas-town/shared';
import type { SafetyRepository } from '../db/safetyRepository.js';
import type { StoreRepository } from '../db/storeRepository.js';
import type { PlayerRecord, PlayerRegistry } from './playerRegistry.js';
import type { RealtimeTransport } from './socketServer.js';

interface VoiceMemberInternal extends VoiceParticipant {
  socketId: string;
}

interface PendingInvite {
  inviteId: string;
  voiceRoomId: VoiceRoomId;
  fromActorKey: string;
  targetActorKey: string;
  createdAtMs: number;
}

const INVITE_TTL_MS = 60_000;

export interface VoiceManagerOptions {
  registry: PlayerRegistry;
  storeRepo: StoreRepository;
  safetyRepo: SafetyRepository;
  transport: RealtimeTransport;
  features?: FeatureFlags;
  now?: () => number;
}

export interface VoiceManager {
  handleInvite: (
    socketId: string,
    payload: { voiceRoomId: VoiceRoomId; targetActorKey?: string },
  ) => Promise<void>;
  handleAccept: (
    socketId: string,
    payload: { inviteId?: string; voiceRoomId: VoiceRoomId },
  ) => Promise<void>;
  handleDecline: (
    socketId: string,
    payload: { inviteId: string; voiceRoomId: VoiceRoomId },
  ) => void;
  handleLeave: (socketId: string, payload: { voiceRoomId: VoiceRoomId }) => void;
  handleMuteState: (
    socketId: string,
    payload: { voiceRoomId: VoiceRoomId; muted: boolean },
  ) => void;
  handleSignal: (
    socketId: string,
    event: 'voice:offer' | 'voice:answer' | 'voice:ice',
    payload: VoiceSignalPayload,
  ) => Promise<void>;
  handlePlayerMoved: (record: PlayerRecord) => void;
  handlePlayerLeftRoomOrDisconnected: (actorKey: string, reason: VoiceLeaveReason) => void;
  handleBlock: (actorA: string, actorB: string) => void;
  getActorRoom: (actorKey: string) => VoiceRoomId | undefined;
  getRoomParticipants: (voiceRoomId: VoiceRoomId) => VoiceParticipant[];
}

export function createVoiceManager(options: VoiceManagerOptions): VoiceManager {
  const { registry, storeRepo, safetyRepo, transport } = options;
  const features = options.features ?? DEFAULT_FEATURE_FLAGS;
  const now = options.now ?? (() => Date.now());

  const rooms = new Map<VoiceRoomId, Map<string, VoiceMemberInternal>>();
  const actorToRoom = new Map<string, VoiceRoomId>();
  const invites = new Map<string, PendingInvite>();
  const lastInviteAtByActor = new Map<string, number>();

  const emitError = (socketId: string, code: VoiceErrorCode, message: string): void => {
    transport.emitToSocket(socketId, 'voice:error', { code, message });
  };

  const toPublicParticipant = (member: VoiceMemberInternal): VoiceParticipant => ({
    actorKey: member.actorKey,
    displayName: member.displayName,
    skin: member.skin,
    muted: member.muted,
    joinedAt: member.joinedAt,
  });

  const getRoomParticipants = (voiceRoomId: VoiceRoomId): VoiceParticipant[] => {
    const map = rooms.get(voiceRoomId);
    if (!map) {
      return [];
    }
    return Array.from(map.values()).map(toPublicParticipant);
  };

  const getRoomLabel = async (voiceRoomId: VoiceRoomId): Promise<string> => {
    if (isStreetVoiceRoom(voiceRoomId)) {
      return 'Conversa na Rua';
    }
    const tableId = parsePlazaVoiceTableId(voiceRoomId);
    if (tableId) {
      const hotspot = BLOCK0_LAYOUT.plazaHotspots.find((h) => h.voiceRoomId === voiceRoomId);
      return hotspot?.label ?? `Mesa de Voz (${tableId})`;
    }
    const slug = parseOfficeVoiceSlug(voiceRoomId);
    if (slug) {
      const store = await storeRepo.getPublicStoreBySlug(slug);
      return store ? `Escritório ${store.name}` : `Escritório ${slug}`;
    }
    return voiceRoomId;
  };

  const isActorInZone = (record: PlayerRecord, voiceRoomId: VoiceRoomId): boolean => {
    if (isStreetVoiceRoom(voiceRoomId)) {
      return record.roomId === STREET_ROOM_ID;
    }

    const slug = parseOfficeVoiceSlug(voiceRoomId);
    if (slug) {
      return record.roomId === `store:${slug}`;
    }

    const tableId = parsePlazaVoiceTableId(voiceRoomId);
    if (tableId) {
      if (record.roomId !== STREET_ROOM_ID) {
        return false;
      }
      const hotspot = BLOCK0_LAYOUT.plazaHotspots.find((h) => h.voiceRoomId === voiceRoomId);
      if (!hotspot) {
        return false;
      }
      const dist = Math.hypot(record.x - hotspot.interactX, record.y - hotspot.interactY);
      return dist <= VOICE_TABLE_MAX_DISTANCE_PX;
    }

    return false;
  };

  const hasBlockWithRoom = async (actorKey: string, voiceRoomId: VoiceRoomId): Promise<boolean> => {
    const room = rooms.get(voiceRoomId);
    if (!room) {
      return false;
    }
    for (const memberKey of room.keys()) {
      if (memberKey === actorKey) {
        continue;
      }
      if (await safetyRepo.isBlockedBetween(actorKey, memberKey)) {
        return true;
      }
    }
    return false;
  };

  const emitRoomState = async (member: VoiceMemberInternal, voiceRoomId: VoiceRoomId) => {
    const payload: VoiceRoomStatePayload = {
      voiceRoomId,
      roomLabel: await getRoomLabel(voiceRoomId),
      participants: getRoomParticipants(voiceRoomId),
    };
    transport.emitToSocket(member.socketId, 'voice:room_state', payload);
  };

  const leaveActorRoom = (actorKey: string, reason: VoiceLeaveReason): void => {
    const currentRoomId = actorToRoom.get(actorKey);
    if (!currentRoomId) {
      return;
    }
    const room = rooms.get(currentRoomId);
    const removed = room?.get(actorKey);

    room?.delete(actorKey);
    actorToRoom.delete(actorKey);

    if (removed) {
      transport.emitToSocket(removed.socketId, 'voice:participant_left', {
        voiceRoomId: currentRoomId,
        actorKey,
        reason,
      });
    }

    if (room) {
      for (const peer of room.values()) {
        transport.emitToSocket(peer.socketId, 'voice:participant_left', {
          voiceRoomId: currentRoomId,
          actorKey,
          reason,
        });
      }
      if (room.size === 0) {
        rooms.delete(currentRoomId);
      }
    }
  };

  const joinRoomDirect = async (
    record: PlayerRecord,
    voiceRoomId: VoiceRoomId,
  ): Promise<boolean> => {
    const currentRoom = actorToRoom.get(record.actorKey);
    if (currentRoom === voiceRoomId) {
      const existing = rooms.get(voiceRoomId)?.get(record.actorKey);
      if (existing) {
        existing.socketId = record.socketId;
        await emitRoomState(existing, voiceRoomId);
      }
      return true;
    }

    const blocked = await hasBlockWithRoom(record.actorKey, voiceRoomId);
    if (blocked) {
      emitError(
        record.socketId,
        'BLOCKED',
        'Não é possível entrar na sala de voz devido a um bloqueio ativo.',
      );
      return false;
    }

    let room = rooms.get(voiceRoomId);
    if (room && room.size >= VOICE_MAX_PARTICIPANTS) {
      emitError(record.socketId, 'ROOM_FULL', 'Sala de voz lotada (máximo 5 pessoas).');
      return false;
    }

    if (currentRoom && currentRoom !== voiceRoomId) {
      leaveActorRoom(record.actorKey, 'switched');
    }

    if (!room) {
      room = new Map<string, VoiceMemberInternal>();
      rooms.set(voiceRoomId, room);
    }

    const member: VoiceMemberInternal = {
      socketId: record.socketId,
      actorKey: record.actorKey,
      displayName: record.displayName,
      skin: record.skin,
      muted: false,
      joinedAt: new Date(now()).toISOString(),
    };

    room.set(record.actorKey, member);
    actorToRoom.set(record.actorKey, voiceRoomId);

    await emitRoomState(member, voiceRoomId);

    const publicParticipant = toPublicParticipant(member);
    for (const peer of room.values()) {
      if (peer.actorKey !== record.actorKey) {
        transport.emitToSocket(peer.socketId, 'voice:participant_joined', {
          voiceRoomId,
          participant: publicParticipant,
        });
      }
    }

    return true;
  };

  const cleanupExpiredInvites = (): void => {
    const currentMs = now();
    for (const [id, invite] of invites.entries()) {
      if (currentMs - invite.createdAtMs > INVITE_TTL_MS) {
        invites.delete(id);
      }
    }
  };

  const findRecordByActorKey = (actorKey: string): PlayerRecord | undefined => {
    const socketIds = registry.getSocketsByActorKey(actorKey);
    const first = socketIds[0];
    return first ? registry.getBySocket(first) : undefined;
  };

  const handleInvite: VoiceManager['handleInvite'] = async (socketId, payload) => {
    cleanupExpiredInvites();
    const sender = registry.getBySocket(socketId);
    if (!sender) {
      return;
    }

    if (!sender.authUser) {
      emitError(socketId, 'AUTH_REQUIRED', 'Faça login para usar a voz.');
      return;
    }

    if (!sender.authUser.emailVerified) {
      emitError(socketId, 'AUTH_REQUIRED', 'Verifique seu e-mail para usar a voz.');
      return;
    }

    if (!isValidVoiceRoomId(payload.voiceRoomId)) {
      emitError(socketId, 'INVALID_ZONE', 'Zona de voz inválida.');
      return;
    }

    if (isStreetVoiceRoom(payload.voiceRoomId) && !features.streetVoice) {
      emitError(socketId, 'INVALID_ZONE', 'Voz na rua desativada neste modo da comunidade.');
      return;
    }

    const currentMs = now();
    const lastInviteAt = lastInviteAtByActor.get(sender.actorKey);
    if (lastInviteAt !== undefined && currentMs - lastInviteAt < VOICE_INVITE_RATE_LIMIT_MS) {
      const message = 'Aguarde alguns segundos antes de enviar outro convite de voz.';
      transport.emitToSocket(socketId, 'player:rate_limited', {
        action: 'voice_invite',
        message,
      });
      emitError(socketId, 'TARGET_UNAVAILABLE', message);
      return;
    }

    if (!isActorInZone(sender, payload.voiceRoomId)) {
      emitError(socketId, 'NOT_IN_ZONE', 'Aproxime-se da mesa ou escritório para usar a voz.');
      return;
    }

    let target: PlayerRecord | undefined;
    if (payload.targetActorKey) {
      target = findRecordByActorKey(payload.targetActorKey);
      if (!target || target.actorKey === sender.actorKey) {
        emitError(socketId, 'TARGET_UNAVAILABLE', 'Pessoa indisponível para convite de voz.');
        return;
      }
    } else {
      const sameRoomPlayers = registry.listByRoom(sender.roomId, sender.socketId);
      target = sameRoomPlayers.find((p) => Boolean(p.authUser?.emailVerified));
      if (!target) {
        emitError(socketId, 'TARGET_UNAVAILABLE', 'Nenhuma pessoa autenticada próxima.');
        return;
      }
    }

    if (await safetyRepo.isBlockedBetween(sender.actorKey, target.actorKey)) {
      emitError(socketId, 'BLOCKED', 'Não é possível convidar este usuário.');
      return;
    }

    if (await hasBlockWithRoom(target.actorKey, payload.voiceRoomId)) {
      emitError(socketId, 'BLOCKED', 'Há um bloqueio ativo com participantes desta sala.');
      return;
    }

    const room = rooms.get(payload.voiceRoomId);
    if (room && room.size >= VOICE_MAX_PARTICIPANTS && !room.has(target.actorKey)) {
      emitError(socketId, 'ROOM_FULL', 'Sala de voz lotada (máximo 5 pessoas).');
      return;
    }

    lastInviteAtByActor.set(sender.actorKey, currentMs);
    const inviteId = randomUUID();
    invites.set(inviteId, {
      inviteId,
      voiceRoomId: payload.voiceRoomId,
      fromActorKey: sender.actorKey,
      targetActorKey: target.actorKey,
      createdAtMs: now(),
    });

    const invitePayload: VoiceInvitePayload = {
      inviteId,
      voiceRoomId: payload.voiceRoomId,
      roomLabel: await getRoomLabel(payload.voiceRoomId),
      fromActorKey: sender.actorKey,
      fromDisplayName: sender.displayName,
      participants: getRoomParticipants(payload.voiceRoomId),
      createdAt: new Date(now()).toISOString(),
    };

    transport.emitToSocket(target.socketId, 'voice:invite', invitePayload);
  };

  const handleAccept: VoiceManager['handleAccept'] = async (socketId, payload) => {
    cleanupExpiredInvites();
    const acceptor = registry.getBySocket(socketId);
    if (!acceptor) {
      return;
    }

    if (!acceptor.authUser) {
      emitError(socketId, 'AUTH_REQUIRED', 'Faça login para usar a voz.');
      return;
    }

    if (!acceptor.authUser.emailVerified) {
      emitError(socketId, 'AUTH_REQUIRED', 'Verifique seu e-mail para usar a voz.');
      return;
    }

    if (!isValidVoiceRoomId(payload.voiceRoomId)) {
      emitError(socketId, 'INVALID_ZONE', 'Zona de voz inválida.');
      return;
    }

    if (isStreetVoiceRoom(payload.voiceRoomId) && !features.streetVoice) {
      emitError(socketId, 'INVALID_ZONE', 'Voz na rua desativada neste modo da comunidade.');
      return;
    }

    let pending: PendingInvite | undefined;
    if (payload.inviteId) {
      pending = invites.get(payload.inviteId);
      if (pending) {
        invites.delete(pending.inviteId);
      }
    }

    // Convite valido permite entrar na sala mesmo sem checar micro-distancia do target se estiver no mesmo room;
    // entrada direta na zona exige estar dentro da zona.
    if (!pending && !isActorInZone(acceptor, payload.voiceRoomId)) {
      emitError(socketId, 'NOT_IN_ZONE', 'Aproxime-se da mesa ou escritório para entrar na voz.');
      return;
    }

    if (pending) {
      const inviter = findRecordByActorKey(pending.fromActorKey);
      if (inviter && (await safetyRepo.isBlockedBetween(inviter.actorKey, acceptor.actorKey))) {
        emitError(socketId, 'BLOCKED', 'Não é possível entrar na chamada devido a um bloqueio.');
        return;
      }

      if (
        inviter?.authUser &&
        isActorInZone(inviter, payload.voiceRoomId) &&
        actorToRoom.get(inviter.actorKey) !== payload.voiceRoomId
      ) {
        await joinRoomDirect(inviter, payload.voiceRoomId);
      }
    }

    await joinRoomDirect(acceptor, payload.voiceRoomId);
  };

  const handleDecline: VoiceManager['handleDecline'] = (socketId, payload) => {
    const decliner = registry.getBySocket(socketId);
    const pending = invites.get(payload.inviteId);
    if (!pending) {
      return;
    }
    invites.delete(payload.inviteId);

    const inviter = findRecordByActorKey(pending.fromActorKey);
    if (inviter) {
      transport.emitToSocket(inviter.socketId, 'voice:declined', {
        inviteId: pending.inviteId,
        voiceRoomId: pending.voiceRoomId,
        byDisplayName: decliner?.displayName ?? 'Visitante',
      });
    }
  };

  const handleLeave: VoiceManager['handleLeave'] = (socketId, payload) => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      return;
    }
    if (actorToRoom.get(record.actorKey) === payload.voiceRoomId) {
      leaveActorRoom(record.actorKey, 'left');
    }
  };

  const handleMuteState: VoiceManager['handleMuteState'] = (socketId, payload) => {
    const record = registry.getBySocket(socketId);
    if (!record) {
      return;
    }
    const room = rooms.get(payload.voiceRoomId);
    const member = room?.get(record.actorKey);
    if (!room || !member) {
      return;
    }
    member.muted = Boolean(payload.muted);
    for (const peer of room.values()) {
      transport.emitToSocket(peer.socketId, 'voice:mute_state', {
        voiceRoomId: payload.voiceRoomId,
        actorKey: record.actorKey,
        muted: member.muted,
      });
    }
  };

  const handleSignal: VoiceManager['handleSignal'] = async (socketId, event, payload) => {
    const sender = registry.getBySocket(socketId);
    if (!sender) {
      return;
    }
    const room = rooms.get(payload.voiceRoomId);
    if (!room?.has(sender.actorKey) || !room.has(payload.targetActorKey)) {
      return;
    }
    if (await safetyRepo.isBlockedBetween(sender.actorKey, payload.targetActorKey)) {
      return;
    }
    const targetMember = room.get(payload.targetActorKey);
    if (!targetMember) {
      return;
    }
    transport.emitToSocket(targetMember.socketId, event, {
      ...payload,
      fromActorKey: sender.actorKey,
    });
  };

  const handlePlayerMoved: VoiceManager['handlePlayerMoved'] = (record) => {
    const activeRoom = actorToRoom.get(record.actorKey);
    if (!activeRoom) {
      return;
    }
    if (parsePlazaVoiceTableId(activeRoom) && !isActorInZone(record, activeRoom)) {
      leaveActorRoom(record.actorKey, 'moved_away');
    }
  };

  const handlePlayerLeftRoomOrDisconnected: VoiceManager['handlePlayerLeftRoomOrDisconnected'] = (
    actorKey,
    reason,
  ) => {
    leaveActorRoom(actorKey, reason);
  };

  const handleBlock: VoiceManager['handleBlock'] = (actorA, actorB) => {
    const roomA = actorToRoom.get(actorA);
    const roomB = actorToRoom.get(actorB);
    if (roomA && roomB && roomA === roomB) {
      leaveActorRoom(actorB, 'blocked');
    }
    for (const [id, invite] of invites.entries()) {
      const matches =
        (invite.fromActorKey === actorA && invite.targetActorKey === actorB) ||
        (invite.fromActorKey === actorB && invite.targetActorKey === actorA);
      if (matches) {
        invites.delete(id);
      }
    }
  };

  return {
    handleInvite,
    handleAccept,
    handleDecline,
    handleLeave,
    handleMuteState,
    handleSignal,
    handlePlayerMoved,
    handlePlayerLeftRoomOrDisconnected,
    handleBlock,
    getActorRoom: (actorKey) => actorToRoom.get(actorKey),
    getRoomParticipants,
  };
}
