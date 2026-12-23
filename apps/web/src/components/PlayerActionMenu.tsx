import { COMMUNITY_TOPIC_LABELS, streetVoiceRoomId } from '@saas-town/shared';
import { type FormEvent, useState } from 'react';
import { createBlock, createReport, deleteBlock } from '../network/apiClient.js';
import { useChatStore } from '../store/useChatStore.js';
import { useSessionStore } from '../store/useSessionStore.js';
import { voiceTransport } from '../voice/WebRTCVoiceTransport.js';

const REPORT_REASONS = [
  'Spam ou propaganda abusiva',
  'Assédio ou linguagem ofensiva',
  'Conteúdo enganoso ou suspeito',
  'Outro motivo',
] as const;

export function PlayerActionMenu() {
  const selectedTarget = useChatStore((state) => state.selectedTarget);
  const closeTargetMenu = useChatStore((state) => state.closeTargetMenu);

  const authUser = useSessionStore((state) => state.authUser);
  const features = useSessionStore((state) => state.features);
  const openModal = useSessionStore((state) => state.openModal);
  const blockedKeys = useSessionStore((state) => state.blockedKeys);
  const mutedKeys = useSessionStore((state) => state.mutedKeys);
  const toggleMuteKey = useSessionStore((state) => state.toggleMuteKey);
  const addBlockedKey = useSessionStore((state) => state.addBlockedKey);
  const removeBlockedKey = useSessionStore((state) => state.removeBlockedKey);
  const setBlockedKeys = useSessionStore((state) => state.setBlockedKeys);

  const [showReportForm, setShowReportForm] = useState(false);
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!selectedTarget) {
    return null;
  }

  const resetAndClose = () => {
    setShowReportForm(false);
    setDetails('');
    setFeedback(null);
    closeTargetMenu();
  };

  const isStore = selectedTarget.type === 'store';
  const targetUserKey = selectedTarget.type === 'user' ? selectedTarget.actorKey : null;
  const isMuted = targetUserKey ? mutedKeys.includes(targetUserKey) : false;
  const isBlocked = targetUserKey ? blockedKeys.includes(targetUserKey) : false;

  const handleToggleBlock = async () => {
    if (!targetUserKey || busy) {
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (isBlocked) {
        const updated = await deleteBlock(targetUserKey);
        setBlockedKeys(updated);
        setFeedback('Usuário desbloqueado nos dois sentidos.');
      } else {
        const updated = await createBlock(targetUserKey);
        setBlockedKeys(updated);
        setFeedback('Usuário bloqueado: chat e balões ocultos nos dois sentidos.');
      }
    } catch {
      if (isBlocked) {
        removeBlockedKey(targetUserKey);
      } else {
        addBlockedKey(targetUserKey);
      }
      setFeedback(
        isBlocked
          ? 'Desbloqueio aplicado localmente (servidor indisponível).'
          : 'Bloqueio aplicado localmente (servidor indisponível).',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReport = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) {
      return;
    }

    setBusy(true);
    setFeedback(null);

    const finalReason = details.trim() ? `${reason}: ${details.trim()}` : reason;
    const targetType = isStore ? 'store' : selectedTarget.messageId ? 'chat_message' : 'user';
    const targetId = isStore
      ? selectedTarget.slug
      : (selectedTarget.messageId ?? selectedTarget.actorKey);
    const contextSnapshot = isStore
      ? `Loja: ${selectedTarget.name} (${selectedTarget.slug})`
      : selectedTarget.messageText
        ? `Mensagem de ${selectedTarget.displayName}: ${selectedTarget.messageText}`
        : `Avatar na cidade: ${selectedTarget.displayName} (${selectedTarget.actorKey})`;

    try {
      await createReport({
        targetType,
        targetId,
        contextSnapshot,
        reason: finalReason,
      });
      setFeedback('Denúncia registrada com sucesso. Obrigado por ajudar a manter a cidade segura.');
      setShowReportForm(false);
      setDetails('');
    } catch {
      setFeedback('Não foi possível enviar a denúncia agora. Tente novamente em instantes.');
    } finally {
      setBusy(false);
    }
  };

  const isReportMode = isStore || showReportForm;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="action-menu-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-700/80 bg-slate-900 p-4 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 id="action-menu-title" className="text-base font-bold text-white">
                {isStore ? `Denunciar ${selectedTarget.name}` : selectedTarget.displayName}
              </h2>
              {!isStore && selectedTarget.isHost ? (
                <span className="rounded-full border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  ★ Anfitrião
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {isStore
                ? 'Envie um relato de segurança ou conteúdo impróprio.'
                : 'Opções de segurança e convivência'}
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar menu"
          >
            ✕
          </button>
        </div>

        {!isStore &&
        ((selectedTarget.offerTopics?.length ?? 0) > 0 ||
          (selectedTarget.needTopics?.length ?? 0) > 0 ||
          selectedTarget.helpfulRepliesCount !== undefined) ? (
          <div className="mt-3 space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px]">
            {(selectedTarget.offerTopics?.length ?? 0) > 0 ? (
              <div>
                <p className="mb-1 font-semibold text-emerald-300">Posso ajudar em:</p>
                <div className="flex flex-wrap gap-1">
                  {selectedTarget.offerTopics?.map((topic) => (
                    <span
                      key={`card-offer-${topic}`}
                      className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-emerald-100"
                    >
                      {COMMUNITY_TOPIC_LABELS[topic]}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {(selectedTarget.needTopics?.length ?? 0) > 0 ? (
              <div>
                <p className="mb-1 font-semibold text-sky-300">Preciso de ajuda em:</p>
                <div className="flex flex-wrap gap-1">
                  {selectedTarget.needTopics?.map((topic) => (
                    <span
                      key={`card-need-${topic}`}
                      className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-sky-100"
                    >
                      {COMMUNITY_TOPIC_LABELS[topic]}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {selectedTarget.helpfulRepliesCount !== undefined ? (
              <p className="text-slate-400">
                {selectedTarget.helpfulRepliesCount}{' '}
                {selectedTarget.helpfulRepliesCount === 1
                  ? 'resposta marcada como útil'
                  : 'respostas marcadas como úteis'}
              </p>
            ) : null}
          </div>
        ) : null}

        {!isStore && selectedTarget.messageText ? (
          <blockquote className="mt-3 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-300">
            “{selectedTarget.messageText}”
          </blockquote>
        ) : null}

        {feedback ? (
          <p
            role="status"
            className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200"
          >
            {feedback}
          </p>
        ) : null}

        {!isStore && !isReportMode ? (
          <div className="mt-4 flex flex-col gap-2">
            {features.streetVoice ? (
              <button
                type="button"
                onClick={() => {
                  if (!targetUserKey) return;
                  if (!authUser) {
                    resetAndClose();
                    openModal('auth', { authMode: 'login' });
                    voiceTransport.showNotice('Entre na sua conta para convidar alguém para voz.');
                    return;
                  }
                  if (!authUser.emailVerified) {
                    setFeedback('Verifique seu e-mail para conversar por voz.');
                    return;
                  }
                  const callId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
                  voiceTransport.invite(streetVoiceRoomId(callId), targetUserKey);
                  setFeedback(
                    `Convite de voz enviado para ${selectedTarget.displayName}. O microfone só abre após aceite.`,
                  );
                }}
                className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2.5 text-left text-xs font-medium text-emerald-100 hover:border-emerald-400"
              >
                <span>🎤 Convidar para voz</span>
                <span className="text-emerald-300/80">100% consentida</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                if (!targetUserKey) return;
                toggleMuteKey(targetUserKey);
                setFeedback(
                  isMuted
                    ? 'Mensagens desse visitante voltaram a aparecer para você.'
                    : 'Visitante silenciado localmente no seu chat.',
                );
              }}
              className="flex items-center justify-between rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-left text-xs font-medium text-slate-100 hover:border-slate-500"
            >
              <span>{isMuted ? 'Desilenciar chat' : 'Silenciar (local)'}</span>
              <span className="text-slate-400">{isMuted ? 'Ativo' : 'Oculta só para você'}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleToggleBlock()}
              className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-left text-xs font-medium text-amber-100 hover:border-amber-400 disabled:opacity-50"
            >
              <span>{isBlocked ? 'Desbloquear usuário' : 'Bloquear (dois sentidos)'}</span>
              <span className="text-amber-300/80">{isBlocked ? 'Bloqueado' : 'Chat + balões'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowReportForm(true)}
              className="flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-left text-xs font-medium text-rose-100 hover:border-rose-400"
            >
              <span>Denunciar</span>
              <span className="text-rose-300/80">Enviar relato</span>
            </button>
          </div>
        ) : null}

        {isReportMode ? (
          <form onSubmit={handleSubmitReport} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="report-reason-select"
                className="block text-xs font-medium text-slate-200"
              >
                Motivo
              </label>
              <select
                id="report-reason-select"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              >
                {REPORT_REASONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="report-details-input"
                className="block text-xs font-medium text-slate-200"
              >
                Detalhes (opcional)
              </label>
              <textarea
                id="report-details-input"
                rows={3}
                maxLength={300}
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                placeholder="Descreva brevemente o ocorrido..."
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              {!isStore ? (
                <button
                  type="button"
                  onClick={() => setShowReportForm(false)}
                  className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Voltar
                </button>
              ) : null}
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
              >
                {busy ? 'Enviando...' : 'Enviar denúncia'}
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}
