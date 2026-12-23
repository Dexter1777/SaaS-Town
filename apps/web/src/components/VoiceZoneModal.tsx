import { VOICE_MAX_PARTICIPANTS, type VoiceRoomId } from '@saas-town/shared';
import { useEffect } from 'react';
import { socketClient } from '../network/socketClient.js';
import { useSessionStore } from '../store/useSessionStore.js';
import { useVoiceStore } from '../store/useVoiceStore.js';
import { voiceTransport } from '../voice/WebRTCVoiceTransport.js';

export function VoiceZoneModal() {
  const activeModal = useSessionStore((state) => state.activeModal);
  const voiceRoomId = useSessionStore((state) => state.activeVoiceZoneId) as VoiceRoomId | null;
  const voiceRoomLabel = useSessionStore((state) => state.activeVoiceZoneLabel) ?? 'Zona de Voz';
  const authUser = useSessionStore((state) => state.authUser);
  const activeRoomId = useSessionStore((state) => state.activeRoomId);
  const openModal = useSessionStore((state) => state.openModal);
  const closeModal = useSessionStore((state) => state.closeModal);

  const activeCall = useVoiceStore((state) => state.activeRoom);
  const voiceConfig = useVoiceStore((state) => state.voiceConfig);

  useEffect(() => {
    if (activeModal === 'voice_zone') {
      void voiceTransport.loadConfig();
    }
  }, [activeModal]);

  if (activeModal !== 'voice_zone' || !voiceRoomId) {
    return null;
  }

  const remotePlayers = socketClient.getRemotePlayers(activeRoomId);
  const isInThisRoom = activeCall?.voiceRoomId === voiceRoomId;
  const privacyText =
    voiceConfig?.privacyNotice ??
    'Em chamadas P2P seu endereço IP pode ficar visível aos outros participantes. O microfone só é ativado após sua confirmação.';

  const needsEmailVerification = Boolean(authUser && !authUser.emailVerified);

  const handleJoinVoice = async () => {
    if (!authUser) {
      closeModal();
      openModal('auth', { authMode: 'login' });
      voiceTransport.showNotice('Entre na sua conta para conversar por voz.');
      return;
    }
    if (!authUser.emailVerified) {
      closeModal();
      openModal('auth', { authMode: 'verify_email' });
      voiceTransport.showNotice('Verifique seu e-mail para conversar por voz.');
      return;
    }
    const ok = await voiceTransport.joinZone(voiceRoomId);
    if (ok) {
      closeModal();
    }
  };

  const handleInvitePlayer = (targetActorKey: string, displayName: string) => {
    if (!authUser) {
      closeModal();
      openModal('auth', { authMode: 'login' });
      voiceTransport.showNotice('Entre na sua conta para convidar alguém para voz.');
      return;
    }
    if (!authUser.emailVerified) {
      closeModal();
      openModal('auth', { authMode: 'verify_email' });
      voiceTransport.showNotice('Verifique seu e-mail para conversar por voz.');
      return;
    }
    voiceTransport.invite(voiceRoomId, targetActorKey);
    voiceTransport.showNotice(`Convite de voz enviado para ${displayName}.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-zone-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-emerald-500/40 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="voice-zone-title" className="text-base font-bold text-white">
              🎤 {voiceRoomLabel}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Voz consentida em grupo (máximo {VOICE_MAX_PARTICIPANTS} pessoas, sem gravação).
            </p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs leading-relaxed text-slate-300">
          <p className="font-semibold text-emerald-300">Aviso de privacidade de voz</p>
          <p className="mt-1">{privacyText}</p>
        </div>

        {needsEmailVerification ? (
          <div className="mt-4 rounded-xl border border-amber-500/50 bg-amber-950/35 p-3 text-xs text-amber-100">
            <p className="font-semibold">Verifique seu e-mail para conversar por voz.</p>
            <button
              type="button"
              onClick={() => {
                closeModal();
                openModal('auth', { authMode: 'verify_email' });
              }}
              className="mt-2 rounded-lg bg-amber-500 px-3 py-1 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Verificar e-mail agora
            </button>
          </div>
        ) : null}

        <div className="mt-4 flex flex-col gap-2">
          {isInThisRoom ? (
            <button
              type="button"
              onClick={() => {
                voiceTransport.leave();
                closeModal();
              }}
              className="w-full rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-500"
            >
              Sair da conversa por voz
            </button>
          ) : (
            <button
              type="button"
              disabled={needsEmailVerification}
              onClick={() => void handleJoinVoice()}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {!authUser
                ? 'Entrar na conta para usar voz'
                : needsEmailVerification
                  ? 'Verifique seu e-mail para usar voz'
                  : 'Entrar na conversa por voz'}
            </button>
          )}
        </div>

        <div className="mt-4 border-t border-slate-800 pt-3">
          <h3 className="text-xs font-semibold text-slate-200">
            Pessoas online nesta sala ({remotePlayers.length})
          </h3>
          {remotePlayers.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">
              Ninguém mais por perto agora. Abra outra aba ou aguarde outros visitantes!
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {remotePlayers.map((p) => (
                <li
                  key={p.actorKey}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-white">{p.displayName}</span>
                    {p.intentTag ? (
                      <span className="ml-1.5 text-[11px] text-slate-400">· {p.intentTag}</span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleInvitePlayer(p.actorKey, p.displayName)}
                    className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    Convidar para voz
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
