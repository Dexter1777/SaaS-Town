import {
  CHAT_MAX_LENGTH,
  EMOTE_ICONS,
  EMOTE_KINDS,
  EMOTE_LABELS,
  STREET_ROOM_ID,
} from '@saas-town/shared';
import { type FormEvent, useState } from 'react';
import { socketClient } from '../network/socketClient.js';
import { useChatStore } from '../store/useChatStore.js';
import { useSessionStore } from '../store/useSessionStore.js';

export function ChatBar() {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const actorKey = useSessionStore((state) => state.actorKey);
  const activeRoomId = useSessionStore((state) => state.activeRoomId);
  const activeEmote = useSessionStore((state) => state.activeEmote);
  const blockedKeys = useSessionStore((state) => state.blockedKeys);
  const blockedRelatedKeys = useSessionStore((state) => state.blockedRelatedKeys);
  const mutedKeys = useSessionStore((state) => state.mutedKeys);

  const messages = useChatStore((state) => state.messages);
  const isHistoryOpen = useChatStore((state) => state.isHistoryOpen);
  const rateLimitNotice = useChatStore((state) => state.rateLimitNotice);
  const toggleHistory = useChatStore((state) => state.toggleHistory);
  const openPlayerMenu = useChatStore((state) => state.openPlayerMenu);

  const visibleMessages = messages.filter(
    (msg) =>
      msg.senderKey === actorKey ||
      (!blockedKeys.includes(msg.senderKey) &&
        !blockedRelatedKeys.includes(msg.senderKey) &&
        !mutedKeys.includes(msg.senderKey)),
  );

  const placeholder =
    activeRoomId === STREET_ROOM_ID
      ? 'Digite para falar na rua...'
      : 'Digite para falar na loja...';

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) {
      return;
    }

    setSending(true);
    try {
      const ack = await socketClient.sendChat(trimmed);
      if (ack.ok) {
        setDraft('');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="pointer-events-auto mx-auto flex w-full max-w-xl flex-col gap-1.5">
      {rateLimitNotice ? (
        <div
          role="status"
          className="self-center rounded-full border border-amber-400/50 bg-slate-950/90 px-3 py-1 text-xs text-amber-200 shadow"
        >
          {rateLimitNotice}
        </div>
      ) : null}

      {isHistoryOpen ? (
        <section
          aria-label="Histórico do chat"
          className="max-h-48 overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-950/90 p-2.5 text-xs text-slate-200 shadow-xl backdrop-blur-md"
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-slate-800 pb-1">
            <span className="font-semibold text-slate-300">
              Histórico recente ({visibleMessages.length})
            </span>
            <button
              type="button"
              onClick={toggleHistory}
              className="rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              Recolher
            </button>
          </div>

          {visibleMessages.length === 0 ? (
            <p className="py-3 text-center text-slate-400">
              Nenhuma mensagem ainda. Diga olá para quem estiver por perto!
            </p>
          ) : (
            <ul className="space-y-1.5">
              {visibleMessages.map((msg) => {
                const isSelf = msg.senderKey === actorKey;
                return (
                  <li
                    key={msg.id}
                    className="flex items-start justify-between gap-2 rounded-lg bg-slate-900/80 px-2 py-1.5"
                  >
                    <div className="min-w-0 break-words">
                      <span
                        className={`font-semibold ${isSelf ? 'text-sky-300' : 'text-emerald-300'}`}
                      >
                        {msg.senderName}
                      </span>
                      <span className="mx-1 text-slate-500">:</span>
                      <span className="text-slate-100">{msg.text}</span>
                    </div>
                    {!isSelf ? (
                      <button
                        type="button"
                        onClick={() =>
                          openPlayerMenu({
                            type: 'user',
                            actorKey: msg.senderKey,
                            displayName: msg.senderName,
                            skin: msg.senderSkin,
                            messageId: msg.id,
                            messageText: msg.text,
                          })
                        }
                        className="shrink-0 rounded-md border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-slate-500 hover:text-white"
                        title="Silenciar, bloquear ou denunciar"
                      >
                        Ações
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {EMOTE_KINDS.map((emote) => {
          const isSitting = emote === 'sit' && activeEmote === 'sit';
          const label = isSitting ? 'Levantar' : EMOTE_LABELS[emote];
          return (
            <button
              key={emote}
              type="button"
              onClick={() => socketClient.sendEmote(emote, isSitting ? true : undefined)}
              aria-pressed={isSitting}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium shadow backdrop-blur-sm transition ${
                isSitting
                  ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                  : 'border-slate-700/80 bg-slate-950/85 text-slate-200 hover:border-sky-400 hover:text-white'
              }`}
            >
              <span aria-hidden="true">{EMOTE_ICONS[emote]}</span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-1.5 rounded-2xl border border-slate-700/85 bg-slate-950/90 p-1.5 shadow-xl backdrop-blur-md"
      >
        <button
          type="button"
          onClick={toggleHistory}
          aria-expanded={isHistoryOpen}
          className="shrink-0 rounded-xl border border-slate-700/90 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          Histórico
          {visibleMessages.length > 0 ? ` (${visibleMessages.length})` : ''}
        </button>

        <label htmlFor="city-chat-input" className="sr-only">
          Mensagem de chat
        </label>
        <input
          id="city-chat-input"
          type="text"
          maxLength={CHAT_MAX_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none sm:text-sm"
        />

        <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">
          {draft.length}/{CHAT_MAX_LENGTH}
        </span>

        <button
          type="submit"
          disabled={sending || draft.trim().length === 0}
          className="shrink-0 rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-sky-300"
        >
          Enviar
        </button>
      </form>
    </div>
  );
}
