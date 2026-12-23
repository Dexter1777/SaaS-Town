import { useState } from 'react';
import { createBlock, createReport } from '../network/apiClient.js';
import { useSessionStore } from '../store/useSessionStore.js';
import { useVoiceStore } from '../store/useVoiceStore.js';
import { voiceTransport } from '../voice/WebRTCVoiceTransport.js';

export function VoiceCallBar() {
  const activeRoom = useVoiceStore((state) => state.activeRoom);
  const isMuted = useVoiceStore((state) => state.isMuted);
  const remoteMutedKeys = useVoiceStore((state) => state.remoteMutedKeys);
  const speakingKeys = useVoiceStore((state) => state.speakingKeys);
  const notice = useVoiceStore((state) => state.notice);

  const actorKey = useSessionStore((state) => state.actorKey);
  const setBlockedKeys = useSessionStore((state) => state.setBlockedKeys);

  const [reportFeedback, setReportFeedback] = useState<string | null>(null);
  const [busyReport, setBusyReport] = useState(false);

  const handleReportCall = async (targetActorKey?: string, targetName?: string) => {
    if (!activeRoom || busyReport) return;
    setBusyReport(true);
    setReportFeedback(null);
    try {
      const names = activeRoom.participants.map((p) => p.displayName).join(', ');
      await createReport({
        targetType: 'voice_call',
        targetId: activeRoom.voiceRoomId,
        ...(targetActorKey ? { targetActorKey } : {}),
        contextSnapshot: `Sala: ${activeRoom.roomLabel} (${activeRoom.voiceRoomId}) | Participantes: ${names} | Horário: ${new Date().toISOString()}`,
        reason: targetName
          ? `Denúncia contra ${targetName} em conversa por voz (sem gravação de áudio)`
          : 'Denúncia em conversa por voz (sem gravação de áudio)',
      });
      setReportFeedback(
        targetName
          ? `Denúncia contra ${targetName} registrada.`
          : 'Denúncia da chamada registrada.',
      );
    } catch {
      setReportFeedback('Falha ao denunciar chamada.');
    } finally {
      setBusyReport(false);
    }
  };

  const handleBlockParticipant = async (targetActorKey: string) => {
    try {
      const updated = await createBlock(targetActorKey);
      setBlockedKeys(updated);
      voiceTransport.showNotice('Usuário bloqueado — voz e chat encerrados nos dois sentidos.');
    } catch {
      voiceTransport.showNotice('Não foi possível bloquear o usuário agora.');
    }
  };

  if (!activeRoom && !notice) {
    return null;
  }

  return (
    <div className="pointer-events-auto mx-auto flex w-full max-w-2xl flex-col gap-1.5">
      {notice ? (
        <div
          role="status"
          className="self-center rounded-full border border-sky-400/50 bg-slate-950/90 px-3.5 py-1 text-xs text-sky-200 shadow-lg"
        >
          {notice}
        </div>
      ) : null}

      {activeRoom ? (
        <section
          aria-label="Chamada de voz ativa"
          className="rounded-2xl border border-emerald-500/50 bg-slate-950/92 px-3.5 py-2.5 text-xs text-slate-100 shadow-2xl backdrop-blur-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
              <span className="font-bold text-emerald-300">{activeRoom.roomLabel}</span>
              <span className="text-slate-400">({activeRoom.participants.length}/5)</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => voiceTransport.toggleMute()}
                className={`rounded-xl border px-2.5 py-1 font-semibold ${
                  isMuted
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-100 hover:border-slate-500'
                }`}
              >
                {isMuted ? '🔇 Ativar mic' : '🎤 Silenciar mic'}
              </button>
              <button
                type="button"
                disabled={busyReport}
                onClick={() => void handleReportCall()}
                className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-2.5 py-1 font-semibold text-rose-200 hover:border-rose-400 disabled:opacity-50"
              >
                Denunciar chamada
              </button>
              <button
                type="button"
                onClick={() => voiceTransport.leave()}
                className="rounded-xl bg-rose-600 px-3 py-1 font-bold text-white hover:bg-rose-500"
              >
                Sair da voz
              </button>
            </div>
          </div>

          {reportFeedback ? (
            <p className="mt-1.5 text-[11px] text-emerald-300">{reportFeedback}</p>
          ) : null}

          <ul className="mt-2 flex flex-wrap gap-1.5">
            {activeRoom.participants.map((p) => {
              const isSelf = p.actorKey === actorKey;
              const isSpeaking = speakingKeys.includes(p.actorKey);
              const isLocalMuted = remoteMutedKeys.includes(p.actorKey);

              return (
                <li
                  key={p.actorKey}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${
                    isSpeaking
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                      : 'border-slate-700 bg-slate-900 text-slate-200'
                  }`}
                >
                  <span className="font-semibold">
                    {p.displayName}
                    {isSelf ? ' (você)' : ''}
                  </span>
                  {p.muted ? <span className="text-amber-300">🔇</span> : null}
                  {!isSelf ? (
                    <>
                      <button
                        type="button"
                        onClick={() => voiceTransport.setRemoteMuted(p.actorKey, !isLocalMuted)}
                        className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
                        title="Silenciar localmente"
                      >
                        {isLocalMuted ? 'Ouvir' : 'Silenciar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBlockParticipant(p.actorKey)}
                        className="rounded border border-rose-500/40 px-1.5 py-0.5 text-[10px] text-rose-200 hover:border-rose-400"
                        title="Bloquear e encerrar voz"
                      >
                        Bloquear
                      </button>
                      <button
                        type="button"
                        disabled={busyReport}
                        onClick={() => void handleReportCall(p.actorKey, p.displayName)}
                        className="rounded border border-amber-500/40 px-1.5 py-0.5 text-[10px] text-amber-200 hover:border-amber-400 disabled:opacity-50"
                        title={`Denunciar ${p.displayName}`}
                      >
                        Denunciar
                      </button>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
