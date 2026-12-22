import type { VoiceConfigResponse } from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';

function parseUrlList(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function buildVoiceConfig(env: NodeJS.ProcessEnv = process.env): VoiceConfigResponse {
  const stunUrls = parseUrlList(env.STUN_URLS);
  const effectiveStun = stunUrls.length > 0 ? stunUrls : ['stun:stun.l.google.com:19302'];

  const turnUrls = parseUrlList(env.TURN_URLS);
  const turnUsername = env.TURN_USERNAME?.trim();
  const turnCredential = env.TURN_CREDENTIAL?.trim();

  const iceServers: VoiceConfigResponse['iceServers'] = [{ urls: effectiveStun }];
  const turnConfigured = turnUrls.length > 0;
  if (turnConfigured) {
    iceServers.push({
      urls: turnUrls,
      ...(turnUsername ? { username: turnUsername } : {}),
      ...(turnCredential ? { credential: turnCredential } : {}),
    });
  }

  const forceRelay = env.VOICE_FORCE_TURN === 'true' && turnConfigured;
  const privacyNotice = forceRelay
    ? 'A voz é transmitida via servidor relay (TURN), ocultando seu IP direto dos demais participantes. Não há gravação.'
    : turnConfigured
      ? 'A voz usa conexão direta (WebRTC P2P) com fallback TURN: seu endereço IP pode ficar visível aos participantes da sala. Não há gravação.'
      : 'A voz usa conexão direta (WebRTC P2P): seu endereço IP pode ficar visível aos participantes da sala. Não há gravação.';

  return {
    iceServers,
    forceRelay,
    turnConfigured,
    privacyNotice,
  };
}

export function registerVoiceRoutes(
  app: FastifyInstance,
  env: NodeJS.ProcessEnv = process.env,
): void {
  app.get('/api/voice/config', async (): Promise<VoiceConfigResponse> => {
    return buildVoiceConfig(env);
  });
}
