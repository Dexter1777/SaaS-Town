import type { VoiceRoomId, VoiceRoomStatePayload } from '@saas-town/shared';

export type SpeakingListener = (speakingActorKeys: string[]) => void;
export type VoiceStateListener = (activeRoom: VoiceRoomStatePayload | null) => void;

/**
 * Contrato abstrato de transporte de voz (Fase 3: WebRTC mesh P2P com TURN opcional;
 * preparado para futura troca por `LiveKitVoiceTransport` sem alterar UI/cenas).
 *
 * REGRA 1 INEGOCIÁVEL: `getUserMedia({ audio: true })` só pode ser acionado dentro de
 * `accept()` ou `joinZone()`, após confirmação explícita do usuário.
 */
export interface VoiceTransport {
  invite(voiceRoomId: VoiceRoomId, targetActorKey?: string): void;
  accept(voiceRoomId: VoiceRoomId, inviteId?: string): Promise<boolean>;
  decline(voiceRoomId: VoiceRoomId, inviteId: string): void;
  joinZone(voiceRoomId: VoiceRoomId): Promise<boolean>;
  leave(): void;
  toggleMute(): boolean;
  setRemoteMuted(actorKey: string, muted: boolean): void;
  onParticipantSpeaking(listener: SpeakingListener): () => void;
  onStateChange(listener: VoiceStateListener): () => void;
}
