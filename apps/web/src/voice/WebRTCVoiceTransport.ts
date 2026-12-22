import type {
  VoiceConfigResponse,
  VoiceRoomId,
  VoiceRoomStatePayload,
  VoiceSignalPayload,
} from '@saas-town/shared';
import { fetchVoiceConfig } from '../network/apiClient.js';
import { useSessionStore } from '../store/useSessionStore.js';
import { useVoiceStore } from '../store/useVoiceStore.js';
import type { SpeakingListener, VoiceStateListener, VoiceTransport } from './VoiceTransport.js';

export interface VoiceSignalSender {
  emitInvite: (payload: { voiceRoomId: VoiceRoomId; targetActorKey?: string }) => void;
  emitAccept: (payload: { inviteId?: string; voiceRoomId: VoiceRoomId }) => void;
  emitDecline: (payload: { inviteId: string; voiceRoomId: VoiceRoomId }) => void;
  emitLeave: (payload: { voiceRoomId: VoiceRoomId }) => void;
  emitMuteState: (payload: { voiceRoomId: VoiceRoomId; muted: boolean }) => void;
  emitOffer: (payload: VoiceSignalPayload) => void;
  emitAnswer: (payload: VoiceSignalPayload) => void;
  emitIce: (payload: VoiceSignalPayload) => void;
}

const DEFAULT_FALLBACK_ICE: VoiceConfigResponse = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  forceRelay: false,
  turnConfigured: false,
  privacyNotice: 'Em chamadas P2P seu endereço IP pode ficar visível aos participantes da chamada.',
};

/**
 * Implementação WebRTC P2P (até 5 participantes por zona, com TURN opcional).
 * REGRA 1: `navigator.mediaDevices.getUserMedia({ audio: true })` é chamado EXCLUSIVAMENTE
 * em `accept()` / `joinZone()`, nunca ao receber convite, recusar ou aproximar-se de uma zona.
 */
export class WebRTCVoiceTransport implements VoiceTransport {
  private sender: VoiceSignalSender | null = null;
  private localStream: MediaStream | null = null;
  private activeRoomId: VoiceRoomId | null = null;
  private readonly peers = new Map<string, RTCPeerConnection>();
  private readonly remoteAudios = new Map<string, HTMLAudioElement>();
  private readonly speakingListeners = new Set<SpeakingListener>();
  private readonly stateListeners = new Set<VoiceStateListener>();
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;

  public bindSender(sender: VoiceSignalSender): void {
    this.sender = sender;
  }

  public invite(voiceRoomId: VoiceRoomId, targetActorKey?: string): void {
    this.sender?.emitInvite({ voiceRoomId, targetActorKey });
  }

  public async accept(voiceRoomId: VoiceRoomId, inviteId?: string): Promise<boolean> {
    const acquired = await this.acquireMicrophone();
    if (!acquired) {
      return false;
    }

    // Se estava em outra chamada, encerra conexões anteriores antes de trocar
    if (this.activeRoomId && this.activeRoomId !== voiceRoomId) {
      this.cleanupPeers();
    }

    this.activeRoomId = voiceRoomId;
    useVoiceStore.getState().setPendingInvite(null);
    useVoiceStore.getState().setSelfMuted(false);
    this.sender?.emitAccept({ inviteId, voiceRoomId });
    return true;
  }

  public async joinZone(voiceRoomId: VoiceRoomId): Promise<boolean> {
    return this.accept(voiceRoomId);
  }

  public decline(voiceRoomId: VoiceRoomId, inviteId: string): void {
    useVoiceStore.getState().setPendingInvite(null);
    this.sender?.emitDecline({ inviteId, voiceRoomId });
  }

  public leave(): void {
    const roomId = this.activeRoomId ?? useVoiceStore.getState().activeRoom?.voiceRoomId ?? null;
    if (roomId) {
      this.sender?.emitLeave({ voiceRoomId: roomId });
    }
    this.stopAll();
  }

  public stopAll(): void {
    this.cleanupPeers();
    this.stopLocalStream();
    this.activeRoomId = null;
    useVoiceStore.getState().resetActiveCall();
    this.emitStateChange(null);
  }

  public toggleMute(): boolean {
    const nextMuted = !useVoiceStore.getState().isMuted;
    useVoiceStore.getState().setSelfMuted(nextMuted);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }

    const roomId = this.activeRoomId ?? useVoiceStore.getState().activeRoom?.voiceRoomId;
    if (roomId) {
      const selfKey = useSessionStore.getState().actorKey;
      useVoiceStore.getState().setParticipantMuted(roomId, selfKey, nextMuted);
      this.sender?.emitMuteState({ voiceRoomId: roomId, muted: nextMuted });
    }

    return nextMuted;
  }

  public setRemoteMuted(actorKey: string, muted: boolean): void {
    const audio = this.remoteAudios.get(actorKey);
    if (audio) {
      audio.muted = muted;
    }
    const store = useVoiceStore.getState();
    const currentlyMuted = store.remoteMutedKeys.includes(actorKey);
    if (currentlyMuted !== muted) {
      store.toggleRemoteMuted(actorKey);
    }
  }

  public onParticipantSpeaking(listener: SpeakingListener): () => void {
    this.speakingListeners.add(listener);
    return () => {
      this.speakingListeners.delete(listener);
    };
  }

  public onStateChange(listener: VoiceStateListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public async handleRoomState(payload: VoiceRoomStatePayload): Promise<void> {
    this.activeRoomId = payload.voiceRoomId;
    useVoiceStore.getState().setActiveRoom(payload);
    this.emitStateChange(payload);

    if (!this.localStream) {
      return;
    }

    const selfKey = useSessionStore.getState().actorKey;
    for (const participant of payload.participants) {
      if (participant.actorKey === selfKey) {
        continue;
      }
      // Determinístico: menor actorKey cria a offer para evitar glare
      if (selfKey < participant.actorKey && !this.peers.has(participant.actorKey)) {
        await this.createOfferTo(payload.voiceRoomId, participant.actorKey);
      }
    }
  }

  public async handleParticipantJoined(voiceRoomId: VoiceRoomId, actorKey: string): Promise<void> {
    const selfKey = useSessionStore.getState().actorKey;
    if (actorKey === selfKey || this.activeRoomId !== voiceRoomId || !this.localStream) {
      return;
    }
    if (selfKey < actorKey && !this.peers.has(actorKey)) {
      await this.createOfferTo(voiceRoomId, actorKey);
    }
  }

  public handleParticipantLeft(actorKey: string): void {
    this.closePeer(actorKey);
  }

  public async handleOffer(payload: VoiceSignalPayload): Promise<void> {
    if (
      !payload.sdp ||
      payload.voiceRoomId !== this.activeRoomId ||
      typeof RTCPeerConnection === 'undefined'
    ) {
      return;
    }

    const pc = await this.getOrCreatePeer(payload.voiceRoomId, payload.fromActorKey);
    try {
      await pc.setRemoteDescription(payload.sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const selfKey = useSessionStore.getState().actorKey;
      this.sender?.emitAnswer({
        voiceRoomId: payload.voiceRoomId,
        fromActorKey: selfKey,
        targetActorKey: payload.fromActorKey,
        sdp: { type: 'answer', sdp: answer.sdp ?? '' },
      });
    } catch {
      // Ignora erro de negociação transitória
    }
  }

  public async handleAnswer(payload: VoiceSignalPayload): Promise<void> {
    if (!payload.sdp || payload.voiceRoomId !== this.activeRoomId) {
      return;
    }
    const pc = this.peers.get(payload.fromActorKey);
    if (!pc) {
      return;
    }
    try {
      await pc.setRemoteDescription(payload.sdp);
    } catch {
      // Ignora estado inválido
    }
  }

  public async handleIce(payload: VoiceSignalPayload): Promise<void> {
    if (!payload.candidate || payload.voiceRoomId !== this.activeRoomId) {
      return;
    }
    const pc = this.peers.get(payload.fromActorKey);
    if (!pc) {
      return;
    }
    try {
      await pc.addIceCandidate(payload.candidate);
    } catch {
      // Ignora candidato tardio
    }
  }

  public showNotice(message: string): void {
    useVoiceStore.getState().setNotice(message);
    if (this.noticeTimer) {
      clearTimeout(this.noticeTimer);
    }
    this.noticeTimer = setTimeout(() => {
      useVoiceStore.getState().setNotice(null);
    }, 4500);
  }

  public async loadConfig(): Promise<VoiceConfigResponse> {
    const existing = useVoiceStore.getState().voiceConfig;
    if (existing) {
      return existing;
    }
    try {
      const loaded = await fetchVoiceConfig();
      useVoiceStore.getState().setVoiceConfig(loaded);
      return loaded;
    } catch {
      useVoiceStore.getState().setVoiceConfig(DEFAULT_FALLBACK_ICE);
      return DEFAULT_FALLBACK_ICE;
    }
  }

  private async acquireMicrophone(): Promise<boolean> {
    if (this.localStream) {
      return true;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.showNotice('Seu navegador não suporta captura de microfone para voz.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.localStream = stream;
      return true;
    } catch {
      this.showNotice('Permissão de microfone negada ou dispositivo indisponível.');
      return false;
    }
  }

  private async createOfferTo(voiceRoomId: VoiceRoomId, targetActorKey: string): Promise<void> {
    if (typeof RTCPeerConnection === 'undefined') {
      return;
    }
    const pc = await this.getOrCreatePeer(voiceRoomId, targetActorKey);
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const selfKey = useSessionStore.getState().actorKey;
      this.sender?.emitOffer({
        voiceRoomId,
        fromActorKey: selfKey,
        targetActorKey,
        sdp: { type: 'offer', sdp: offer.sdp ?? '' },
      });
    } catch {
      // Ignora erro transitório
    }
  }

  private async getOrCreatePeer(
    voiceRoomId: VoiceRoomId,
    peerKey: string,
  ): Promise<RTCPeerConnection> {
    const existing = this.peers.get(peerKey);
    if (existing) {
      return existing;
    }

    const config = await this.loadConfig();
    const pc = new RTCPeerConnection({
      iceServers: config.iceServers,
      iceTransportPolicy: config.forceRelay ? 'relay' : 'all',
    });

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (!event.candidate || !this.activeRoomId) {
        return;
      }
      const selfKey = useSessionStore.getState().actorKey;
      this.sender?.emitIce({
        voiceRoomId: this.activeRoomId,
        fromActorKey: selfKey,
        targetActorKey: peerKey,
        candidate: {
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        },
      });
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0];
      if (!stream || typeof Audio === 'undefined') {
        return;
      }
      let audio = this.remoteAudios.get(peerKey);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        this.remoteAudios.set(peerKey, audio);
      }
      audio.srcObject = stream;
      audio.muted = useVoiceStore.getState().remoteMutedKeys.includes(peerKey);
      void audio.play().catch(() => {
        // Alguns navegadores exigem interação adicional para autoplay
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeer(peerKey);
      }
    };

    this.peers.set(peerKey, pc);
    if (voiceRoomId !== this.activeRoomId) {
      this.closePeer(peerKey);
    }
    return pc;
  }

  private closePeer(peerKey: string): void {
    const pc = this.peers.get(peerKey);
    if (pc) {
      pc.close();
      this.peers.delete(peerKey);
    }
    const audio = this.remoteAudios.get(peerKey);
    if (audio) {
      audio.srcObject = null;
      this.remoteAudios.delete(peerKey);
    }
  }

  private cleanupPeers(): void {
    for (const key of Array.from(this.peers.keys())) {
      this.closePeer(key);
    }
  }

  private stopLocalStream(): void {
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
  }

  private emitStateChange(room: VoiceRoomStatePayload | null): void {
    for (const listener of this.stateListeners) {
      listener(room);
    }
  }
}

export const voiceTransport = new WebRTCVoiceTransport();
