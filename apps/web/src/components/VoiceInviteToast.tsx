import { useSessionStore } from '../store/useSessionStore.js';
import { useVoiceStore } from '../store/useVoiceStore.js';
import { voiceTransport } from '../voice/WebRTCVoiceTransport.js';

export function VoiceInviteToast() {
  const pendingInvite = useVoiceStore((state) => state.pendingInvite);
  const activeRoom = useVoiceStore((state) => state.activeRoom);
  const voiceConfig = useVoiceStore((state) => state.voiceConfig);
  const authUser = useSessionStore((state) => state.authUser);
  const openModal = useSessionStore((state) => state.openModal);

  if (!pendingInvite) {
    return null;
  }

  const isInAnotherCall = Boolean(
    activeRoom && activeRoom.voiceRoomId !== pendingInvite.voiceRoomId,
  );
  const turnText = voiceConfig?.forceRelay
    ? 'Relay TURN ativo (IP protegido).'
    : voiceConfig?.turnConfigured
      ? 'Chamada WebRTC (STUN/TURN).'
      : 'Chamada P2P: seu endereço IP pode ficar visível aos participantes.';

  const needsEmailVerification = Boolean(authUser && !authUser.emailVerified);

  const handleAccept = () => {
    if (!authUser) {
      voiceTransport.showNotice('Entre na sua conta para conversar por voz.');
      openModal('auth', { authMode: 'login' });
      return;
    }
    if (!authUser.emailVerified) {
      voiceTransport.showNotice('Verifique seu e-mail para conversar por voz.');
      openModal('auth', { authMode: 'verify_email' });
      return;
    }
    void voiceTransport.accept(pendingInvite.voiceRoomId, pendingInvite.inviteId);
  };

  const handleDecline = () => {
    voiceTransport.decline(pendingInvite.voiceRoomId, pendingInvite.inviteId);
  };

  return (
    <aside
      aria-label="Convite de voz"
      role="status"
      className="pointer-events-auto fixed right-3 bottom-20 z-40 w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-emerald-400/60 bg-slate-950/95 p-4 text-xs text-slate-100 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold text-emerald-300">Convite para conversa por voz</p>
          <p className="mt-0.5 text-sm font-semibold text-white">
            {pendingInvite.fromDisplayName}{' '}
            <span className="font-normal text-slate-300">({pendingInvite.roomLabel})</span> convidou
            para voz
          </p>
        </div>
      </div>

      {/* Prévia de quem já está na conversa */}
      <div className="mt-2.5 rounded-xl border border-slate-800 bg-slate-900/90 p-2.5">
        <p className="text-[11px] font-medium text-slate-400">
          Já na conversa ({pendingInvite.participants.length}):
        </p>
        {pendingInvite.participants.length === 0 ? (
          <p className="mt-1 text-[11px] text-slate-300">
            Apenas {pendingInvite.fromDisplayName} até o momento.
          </p>
        ) : (
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {pendingInvite.participants.map((p) => (
              <li
                key={p.actorKey}
                className="rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-200"
              >
                {p.displayName}
              </li>
            ))}
          </ul>
        )}
      </div>

      {isInAnotherCall ? (
        <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-200">
          Você está em outra chamada ({activeRoom?.roomLabel}). Deseja trocar para esta chamada?
        </p>
      ) : null}

      {needsEmailVerification ? (
        <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-200">
          Verifique seu e-mail para conversar por voz.
        </p>
      ) : null}

      <p className="mt-2 text-[10px] leading-snug text-slate-400">{turnText}</p>

      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={handleDecline}
          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500 hover:text-white"
        >
          Recusar
        </button>
        <button
          type="button"
          onClick={handleAccept}
          className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
        >
          {isInAnotherCall ? 'Trocar para esta chamada' : 'Aceitar'}
        </button>
      </div>
    </aside>
  );
}
