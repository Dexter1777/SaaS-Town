import {
  CHAT_BUBBLE_MAX_LENGTH,
  CHAT_RATE_LIMIT_MS,
  type ChatMessagePayload,
  type ChatSendAck,
  type ClientToServerEvents,
  type DistrictId,
  type EmoteKind,
  type PlayerEmotePayload,
  type PlayerMovedPayload,
  type PlayerMovePayload,
  type PlayerPositionCorrectedPayload,
  type PlayerSnapshot,
  type PlayerSnapshotEventPayload,
  type PlayerTeleportAck,
  type PlayerUpdateProfilePayload,
  type RoomId,
  type RoomTransitionAck,
  type ServerToClientEvents,
  STREET_ROOM_ID,
  truncateBubbleText,
} from '@saas-town/shared';
import { io, type Socket } from 'socket.io-client';
import { useChatStore } from '../store/useChatStore.js';
import { useSessionStore } from '../store/useSessionStore.js';
import { useVoiceStore } from '../store/useVoiceStore.js';
import { voiceTransport } from '../voice/WebRTCVoiceTransport.js';
import { fetchBlocks } from './apiClient.js';

export interface SceneRealtimeHandlers {
  roomId: RoomId;
  onSnapshot?: (players: PlayerSnapshot[], self: PlayerSnapshot) => void;
  onPlayerJoined?: (player: PlayerSnapshot) => void;
  onPlayerMoved?: (payload: PlayerMovedPayload) => void;
  onPlayerLeft?: (actorKey: string) => void;
  onPlayerProfileUpdated?: (player: PlayerSnapshot) => void;
  onPositionCorrected?: (payload: PlayerPositionCorrectedPayload) => void;
  onChatMessage?: (message: ChatMessagePayload) => void;
  onPlayerEmote?: (payload: PlayerEmotePayload) => void;
  onTriggerNearbyAction?: () => void;
  onRequestExitStore?: () => void;
  onTownStoresChanged?: () => void;
}

class SaaSTownSocketClient {
  private socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  private handlers: SceneRealtimeHandlers | null = null;
  private readonly roomPlayers = new Map<RoomId, Map<string, PlayerSnapshot>>();
  private pendingInitialLotIndex: number | null = null;
  private lastLocalChatMs = 0;
  private rateLimitTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private moderationBlocked = false;

  public connect(initialLotIndex?: number | null): void {
    if (this.moderationBlocked) {
      return;
    }

    if (typeof initialLotIndex === 'number') {
      this.pendingInitialLotIndex = initialLotIndex;
    }

    if (this.socket) {
      if (!this.socket.connected) {
        this.socket.connect();
      }
      return;
    }

    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io('/', {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      withCredentials: true,
      reconnection: true,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 5000,
    });

    this.socket = socket;

    voiceTransport.bindSender({
      emitInvite: (payload) => {
        if (this.socket?.connected) {
          this.socket.emit('voice:invite', payload);
        }
      },
      emitAccept: (payload) => {
        if (this.socket?.connected) {
          this.socket.emit('voice:accept', payload);
        }
      },
      emitDecline: (payload) => {
        if (this.socket?.connected) {
          this.socket.emit('voice:decline', payload);
        }
      },
      emitLeave: (payload) => {
        if (this.socket?.connected) {
          this.socket.emit('voice:leave', payload);
        }
      },
      emitMuteState: (payload) => {
        if (this.socket?.connected) {
          this.socket.emit('voice:mute_state', payload);
        }
      },
      emitOffer: (payload) => {
        if (this.socket?.connected) {
          this.socket.emit('voice:offer', payload);
        }
      },
      emitAnswer: (payload) => {
        if (this.socket?.connected) {
          this.socket.emit('voice:answer', payload);
        }
      },
      emitIce: (payload) => {
        if (this.socket?.connected) {
          this.socket.emit('voice:ice', payload);
        }
      },
    });

    socket.on('connect', () => {
      useSessionStore.getState().setSocketConnected(true);
      this.emitJoin();
      void this.syncBlocksFromServer();
    });

    socket.on('disconnect', () => {
      useSessionStore.getState().setSocketConnected(false);
    });

    socket.on('connect_error', () => {
      useSessionStore.getState().setSocketConnected(false);
    });

    socket.on('player:snapshot', (payload: PlayerSnapshotEventPayload) => {
      this.handleSnapshot(payload);
    });

    socket.on('player:joined', (player: PlayerSnapshot) => {
      const selfKey = useSessionStore.getState().actorKey;
      if (player.actorKey === selfKey) {
        return;
      }
      const bucket = this.getOrCreateRoomMap(player.roomId);
      bucket.set(player.actorKey, player);
      if (this.handlers?.roomId === player.roomId) {
        this.handlers.onPlayerJoined?.(player);
      }
    });

    socket.on('player:moved', (payload: PlayerMovedPayload) => {
      const selfKey = useSessionStore.getState().actorKey;
      if (payload.actorKey === selfKey) {
        return;
      }
      const bucket = this.getOrCreateRoomMap(payload.roomId);
      const existing = bucket.get(payload.actorKey);
      if (existing) {
        bucket.set(payload.actorKey, {
          ...existing,
          x: payload.x,
          y: payload.y,
          direction: payload.direction,
          isMoving: payload.isMoving,
        });
      }
      if (this.handlers?.roomId === payload.roomId) {
        this.handlers.onPlayerMoved?.(payload);
      }
    });

    socket.on('player:left', (payload) => {
      const bucket = this.roomPlayers.get(payload.roomId);
      bucket?.delete(payload.actorKey);
      if (this.handlers?.roomId === payload.roomId) {
        this.handlers.onPlayerLeft?.(payload.actorKey);
      }
    });

    socket.on('player:profile_updated', (player: PlayerSnapshot) => {
      const bucket = this.getOrCreateRoomMap(player.roomId);
      if (player.actorKey !== useSessionStore.getState().actorKey) {
        bucket.set(player.actorKey, player);
      }
      if (this.handlers?.roomId === player.roomId) {
        this.handlers.onPlayerProfileUpdated?.(player);
      }
    });

    socket.on('player:position_corrected', (payload: PlayerPositionCorrectedPayload) => {
      if (this.handlers?.roomId === payload.roomId) {
        this.handlers.onPositionCorrected?.(payload);
      }
    });

    socket.on('room:online_count', (payload) => {
      useSessionStore.getState().setTotalOnline(payload.totalCount);
    });

    socket.on('chat:message', (message: ChatMessagePayload) => {
      const session = useSessionStore.getState();
      const isSelf = message.senderKey === session.actorKey;
      if (
        !isSelf &&
        (session.blockedKeys.includes(message.senderKey) ||
          session.blockedRelatedKeys.includes(message.senderKey) ||
          session.mutedKeys.includes(message.senderKey))
      ) {
        return;
      }

      useChatStore.getState().pushMessage(message);
      if (this.handlers?.roomId === message.roomId) {
        this.handlers.onChatMessage?.(message);
      }
    });

    socket.on('chat:error', (payload) => {
      const notice =
        payload.code === 'rate_limited'
          ? 'Aguarde 1 segundo antes de enviar outra mensagem.'
          : payload.message || 'Não foi possível enviar a mensagem.';
      this.showRateLimitNotice(notice);
    });

    socket.on('safety:block_updated', (payload) => {
      useSessionStore.getState().setBlockedRelatedKeys(payload.blockedActorKeys);
    });

    // Fase 2: atualizações em tempo real de fachadas/lojas na Rua 1
    socket.on('store:created', (payload) => {
      useSessionStore.getState().upsertTownStore(payload.store);
      this.handlers?.onTownStoresChanged?.();
    });

    socket.on('store:updated', (payload) => {
      useSessionStore.getState().upsertTownStore(payload.store);
      this.handlers?.onTownStoresChanged?.();
    });

    socket.on('store:removed', (payload) => {
      useSessionStore.getState().removeTownStore(payload.slug, payload.lotIndex);
      this.handlers?.onTownStoresChanged?.();
    });

    // Fase 3: Voz consentida & presença "De plantão"
    socket.on('voice:invite', (payload) => {
      useVoiceStore.getState().setPendingInvite(payload);
    });

    socket.on('voice:declined', (payload) => {
      voiceTransport.showNotice(`${payload.byDisplayName} recusou o convite de voz.`);
    });

    socket.on('voice:room_state', (payload) => {
      void voiceTransport.handleRoomState(payload);
    });

    socket.on('voice:participant_joined', (payload) => {
      useVoiceStore.getState().upsertParticipant(payload.voiceRoomId, payload.participant);
      void voiceTransport.handleParticipantJoined(
        payload.voiceRoomId,
        payload.participant.actorKey,
      );
    });

    socket.on('voice:participant_left', (payload) => {
      const selfKey = useSessionStore.getState().actorKey;
      if (payload.actorKey === selfKey) {
        if (payload.reason === 'switched') {
          return;
        }
        const activeRoom = useVoiceStore.getState().activeRoom;
        if (!activeRoom || activeRoom.voiceRoomId === payload.voiceRoomId) {
          voiceTransport.stopAll();
        }
        if (payload.reason === 'moved_away') {
          voiceTransport.showNotice('Você se afastou da mesa e saiu da conversa por voz.');
        } else if (payload.reason === 'blocked') {
          voiceTransport.showNotice('Chamada encerrada por bloqueio de segurança.');
        }
        return;
      }
      useVoiceStore.getState().removeParticipant(payload.voiceRoomId, payload.actorKey);
      voiceTransport.handleParticipantLeft(payload.actorKey);
    });

    socket.on('voice:mute_state', (payload) => {
      useVoiceStore
        .getState()
        .setParticipantMuted(payload.voiceRoomId, payload.actorKey, payload.muted);
    });

    socket.on('voice:offer', (payload) => {
      void voiceTransport.handleOffer(payload);
    });

    socket.on('voice:answer', (payload) => {
      void voiceTransport.handleAnswer(payload);
    });

    socket.on('voice:ice', (payload) => {
      void voiceTransport.handleIce(payload);
    });

    socket.on('voice:error', (payload) => {
      voiceTransport.showNotice(payload.message);
      if (payload.code === 'AUTH_REQUIRED') {
        useSessionStore.getState().openModal('auth', { authMode: 'login' });
      }
    });

    socket.on('office:presence_changed', (payload) => {
      useVoiceStore.getState().setOfficePresence(payload);
      this.handlers?.onTownStoresChanged?.();
    });

    socket.on('office:presence_snapshot', (payload) => {
      useVoiceStore.getState().setOfficePresenceSnapshot(payload.presences);
      this.handlers?.onTownStoresChanged?.();
    });

    // Fase 4: Expansão automática de blocos e rodízio de outdoors
    socket.on('block:unlocked', (payload) => {
      useSessionStore.getState().addUnlockedBlock({
        streetId: payload.streetId,
        blockIndex: payload.blockIndex,
        unlockedAt: payload.unlockedAt,
      });
      this.handlers?.onTownStoresChanged?.();
    });

    socket.on('billboards:rotated', (payload) => {
      useSessionStore.getState().setBillboards(payload.slots);
      this.handlers?.onTownStoresChanged?.();
    });

    // Plano Comunidade Fase 2: Notificações em tempo real
    socket.on('notification:new', (payload) => {
      useSessionStore.getState().pushNotification(payload.notification, payload.unreadCount);
    });

    // Plano Comunidade Fase 3: Emotes
    socket.on('player:emote', (payload: PlayerEmotePayload) => {
      const session = useSessionStore.getState();
      const isSelf = payload.actorKey === session.actorKey;
      if (isSelf) {
        if (payload.emote === 'sit') {
          session.setActiveEmote(payload.active ? 'sit' : null);
        } else if (payload.active) {
          session.setActiveEmote(payload.emote);
        }
      } else if (
        session.blockedKeys.includes(payload.actorKey) ||
        session.blockedRelatedKeys.includes(payload.actorKey)
      ) {
        return;
      }

      if (this.handlers?.roomId === payload.roomId) {
        this.handlers.onPlayerEmote?.(payload);
      }
    });

    // Plano Comunidade Fase 0: Moderação e limites de frequência
    socket.on('moderation:kicked', (payload) => {
      this.moderationBlocked = true;
      useSessionStore.getState().setModerationNotice({
        action: payload.action,
        reason: payload.reason,
        expiresAt: payload.expiresAt,
      });
      this.disconnect();
    });

    socket.on('player:rate_limited', (payload) => {
      this.showRateLimitNotice(payload.message);
      useSessionStore.getState().setRateLimitToast(payload.message);
      if (this.toastTimer) {
        clearTimeout(this.toastTimer);
      }
      this.toastTimer = setTimeout(() => {
        useSessionStore.getState().setRateLimitToast(null);
      }, 4000);
    });
  }

  public disconnect(): void {
    voiceTransport.stopAll();
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.roomPlayers.clear();
    useSessionStore.getState().setSocketConnected(false);
  }

  /**
   * Reabre o handshake Socket.IO após login/cadastro/logout para atualizar o cookie `st_session`
   * no servidor (essencial para voz autenticada e presença "De plantão").
   */
  public reconnect(): void {
    if (this.moderationBlocked) {
      return;
    }
    if (!this.socket) {
      this.connect();
      return;
    }
    this.disconnect();
    this.connect();
  }

  public setSceneHandlers(handlers: SceneRealtimeHandlers): PlayerSnapshot[] {
    this.handlers = handlers;
    useSessionStore.getState().setActiveRoomId(handlers.roomId);
    const bucket = this.roomPlayers.get(handlers.roomId);
    return bucket ? Array.from(bucket.values()) : [];
  }

  public clearSceneHandlers(roomId: RoomId): void {
    if (this.handlers?.roomId === roomId) {
      this.handlers = null;
    }
  }

  public notifyTownStoresChanged(): void {
    this.handlers?.onTownStoresChanged?.();
  }

  public emitMove(payload: PlayerMovePayload): void {
    if (!this.socket?.connected) {
      return;
    }
    this.socket.emit('player:move', payload);
  }

  public sendEmote(emote: EmoteKind, toggleOff?: boolean): void {
    const session = useSessionStore.getState();
    if (this.socket?.connected) {
      this.socket.emit('player:emote', { emote, toggleOff }, (ack) => {
        if (!ack.ok && ack.error) {
          this.showRateLimitNotice(ack.error);
        }
      });
      return;
    }
    // Fallback local quando offline
    const active = emote === 'sit' ? !toggleOff && session.activeEmote !== 'sit' : true;
    session.setActiveEmote(emote === 'sit' ? (active ? 'sit' : null) : emote);
    this.handlers?.onPlayerEmote?.({
      actorKey: session.actorKey,
      roomId: session.activeRoomId,
      emote,
      active,
      timestamp: new Date().toISOString(),
    });
  }

  public updateProfile(payload: PlayerUpdateProfilePayload): void {
    if (!this.socket?.connected) {
      return;
    }
    this.socket.emit('player:update_profile', payload);
  }

  public async enterStore(storeSlug: string): Promise<RoomTransitionAck> {
    if (!this.socket?.connected) {
      return { ok: false, error: 'offline' };
    }
    return new Promise((resolve) => {
      this.socket?.emit('player:enter_store', { storeSlug }, (ack) => {
        if (ack.ok) {
          this.replaceRoomBucket(ack.self.roomId, ack.players, ack.self.actorKey);
          useSessionStore.getState().setActiveRoomId(ack.self.roomId);
          useSessionStore.getState().setTotalOnline(ack.onlineCount);
        }
        resolve(ack);
      });
    });
  }

  public async exitStore(): Promise<RoomTransitionAck> {
    if (!this.socket?.connected) {
      return { ok: false, error: 'offline' };
    }
    return new Promise((resolve) => {
      this.socket?.emit('player:exit_store', (ack) => {
        if (ack.ok) {
          this.replaceRoomBucket(ack.self.roomId, ack.players, ack.self.actorKey);
          useSessionStore.getState().setActiveRoomId(ack.self.roomId);
          useSessionStore.getState().setTotalOnline(ack.onlineCount);
        }
        resolve(ack);
      });
    });
  }

  public teleportToDistrict(districtId: DistrictId): void {
    if (!this.socket?.connected) {
      return;
    }
    this.socket.emit('player:teleport_district', { districtId });
  }

  public async teleportLot(
    input: number | { streetId?: string; lotIndex: number } | { storeSlug: string },
  ): Promise<PlayerTeleportAck> {
    const payload = typeof input === 'number' ? { lotIndex: input } : input;
    if (!this.socket?.connected) {
      if ('lotIndex' in payload) {
        this.pendingInitialLotIndex = payload.lotIndex;
      }
      return { ok: false, error: 'offline' };
    }
    return new Promise((resolve) => {
      this.socket?.emit('player:teleport_lot', payload, (ack) => {
        if (ack.ok && ack.players) {
          this.replaceRoomBucket(ack.self.roomId, ack.players, ack.self.actorKey);
        }
        resolve(ack);
      });
    });
  }

  public async sendChat(rawText: string): Promise<ChatSendAck> {
    const text = rawText.trim();
    if (!text) {
      return { ok: false, code: 'invalid_message', error: 'Mensagem vazia.' };
    }

    if (this.socket?.connected) {
      return new Promise((resolve) => {
        this.socket?.emit('chat:send', { text }, (ack) => {
          if (!ack.ok) {
            const msg =
              ack.code === 'rate_limited'
                ? 'Aguarde 1 segundo antes de enviar outra mensagem.'
                : ack.error;
            this.showRateLimitNotice(msg);
          }
          resolve(ack);
        });
      });
    }

    // Fallback local gracioso quando rodando sem servidor conectado
    const now = Date.now();
    const elapsed = now - this.lastLocalChatMs;
    if (elapsed < CHAT_RATE_LIMIT_MS) {
      const retryAfterMs = CHAT_RATE_LIMIT_MS - elapsed;
      this.showRateLimitNotice('Aguarde 1 segundo antes de enviar outra mensagem.');
      return {
        ok: false,
        code: 'rate_limited',
        error: 'Aguarde 1 segundo antes de enviar outra mensagem.',
        retryAfterMs,
      };
    }

    this.lastLocalChatMs = now;
    const session = useSessionStore.getState();
    const localMessage: ChatMessagePayload = {
      id: `local-${now.toString(36)}`,
      senderKey: session.actorKey,
      senderName: session.displayName,
      senderSkin: session.skin,
      roomId: session.activeRoomId,
      text,
      bubbleText: truncateBubbleText(text, CHAT_BUBBLE_MAX_LENGTH),
      timestamp: new Date(now).toISOString(),
    };
    useChatStore.getState().pushMessage(localMessage);
    this.handlers?.onChatMessage?.(localMessage);
    return { ok: true, message: localMessage };
  }

  public triggerNearbyAction(): void {
    this.handlers?.onTriggerNearbyAction?.();
  }

  public requestExitStore(): void {
    this.handlers?.onRequestExitStore?.();
  }

  public getRemotePlayers(roomId: RoomId): PlayerSnapshot[] {
    const bucket = this.roomPlayers.get(roomId);
    return bucket ? Array.from(bucket.values()) : [];
  }

  private emitJoin(): void {
    if (!this.socket?.connected) {
      return;
    }
    const session = useSessionStore.getState();
    const targetRoom: RoomId = this.handlers?.roomId ?? session.activeRoomId ?? STREET_ROOM_ID;

    this.socket.emit(
      'player:join',
      {
        displayName: session.displayName,
        skin: session.skin,
        intentTag: session.intentTag,
        roomId: targetRoom,
      },
      (ack) => {
        if (!ack.ok) {
          return;
        }
        this.handleSnapshot({
          self: ack.self,
          players: ack.players,
          roomId: ack.self.roomId,
          onlineCount: ack.onlineCount,
        });

        if (this.pendingInitialLotIndex !== null && ack.self.roomId === STREET_ROOM_ID) {
          const lotIdx = this.pendingInitialLotIndex;
          this.pendingInitialLotIndex = null;
          void this.teleportLot(lotIdx);
        }
      },
    );
  }

  private async syncBlocksFromServer(): Promise<void> {
    try {
      const blocked = await fetchBlocks();
      useSessionStore.getState().setBlockedKeys(blocked);
    } catch {
      // Keep current local state if server is unreachable
    }
  }

  private handleSnapshot(payload: PlayerSnapshotEventPayload): void {
    this.replaceRoomBucket(payload.roomId, payload.players, payload.self.actorKey);
    const session = useSessionStore.getState();
    session.setActorKey(payload.self.actorKey);
    session.setActiveRoomId(payload.roomId);
    session.setTotalOnline(payload.onlineCount);

    if (this.handlers?.roomId === payload.roomId) {
      const remotes = this.getRemotePlayers(payload.roomId);
      this.handlers.onSnapshot?.(remotes, payload.self);
    }
  }

  private replaceRoomBucket(roomId: RoomId, players: PlayerSnapshot[], selfKey: string): void {
    const bucket = new Map<string, PlayerSnapshot>();
    for (const player of players) {
      if (player.actorKey !== selfKey) {
        bucket.set(player.actorKey, player);
      }
    }
    this.roomPlayers.set(roomId, bucket);
  }

  private getOrCreateRoomMap(roomId: RoomId): Map<string, PlayerSnapshot> {
    let bucket = this.roomPlayers.get(roomId);
    if (!bucket) {
      bucket = new Map<string, PlayerSnapshot>();
      this.roomPlayers.set(roomId, bucket);
    }
    return bucket;
  }

  private showRateLimitNotice(message: string): void {
    useChatStore.getState().setRateLimitNotice(message);
    if (this.rateLimitTimer) {
      clearTimeout(this.rateLimitTimer);
    }
    this.rateLimitTimer = setTimeout(() => {
      useChatStore.getState().setRateLimitNotice(null);
    }, 3000);
  }
}

export const socketClient = new SaaSTownSocketClient();
