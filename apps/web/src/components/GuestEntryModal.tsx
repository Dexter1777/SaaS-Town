import {
  AVATAR_SKIN_IDS,
  type AvatarSkinId,
  DISPLAY_NAME_MAX_LENGTH,
  INTENT_TAG_MAX_LENGTH,
  INTENT_TAG_PRESETS,
  validateDisplayName,
} from '@saas-town/shared';
import { type FormEvent, useEffect, useState } from 'react';
import { AVATAR_SKIN_SHEETS } from '../game/assets/assetManifest.js';
import { fetchMatchedPlazaRequests } from '../network/apiClient.js';
import { socketClient } from '../network/socketClient.js';
import { useSessionStore } from '../store/useSessionStore.js';

export interface GuestEntryModalProps {
  onWelcomeMatches?: (requests: import('@saas-town/shared').PlazaRequestItem[]) => void;
}

export function GuestEntryModal({ onWelcomeMatches }: GuestEntryModalProps = {}) {
  const isOpen = useSessionStore((state) => state.isProfileModalOpen);
  const hasCompletedOnboarding = useSessionStore((state) => state.hasCompletedOnboarding);
  const hasSeenWelcomeMatches = useSessionStore((state) => state.hasSeenWelcomeMatches);
  const currentName = useSessionStore((state) => state.displayName);
  const currentSkin = useSessionStore((state) => state.skin);
  const currentIntent = useSessionStore((state) => state.intentTag);
  const updateProfile = useSessionStore((state) => state.updateProfile);
  const markWelcomeMatchesSeen = useSessionStore((state) => state.markWelcomeMatchesSeen);
  const openModal = useSessionStore((state) => state.openModal);
  const closeProfileModal = useSessionStore((state) => state.closeProfileModal);

  const [displayName, setDisplayName] = useState(currentName);
  const [skin, setSkin] = useState<AvatarSkinId>(currentSkin);
  const [intentTag, setIntentTag] = useState(currentIntent);
  const [nameError, setNameError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDisplayName(currentName);
      setSkin(currentSkin);
      setIntentTag(currentIntent);
      setNameError(null);
    }
  }, [isOpen, currentName, currentSkin, currentIntent]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const validation = validateDisplayName(displayName);
    if (!validation.ok) {
      setNameError(validation.reason);
      return;
    }
    setNameError(null);
    const isFirstVisit = !hasCompletedOnboarding && !hasSeenWelcomeMatches;
    updateProfile({
      displayName: validation.value,
      skin,
      intentTag,
      completeOnboarding: true,
    });
    const next = useSessionStore.getState();
    socketClient.updateProfile({
      displayName: next.displayName,
      skin: next.skin,
      intentTag: next.intentTag,
    });
    closeProfileModal();

    if (isFirstVisit) {
      markWelcomeMatchesSeen();
      void fetchMatchedPlazaRequests(next.intentTag, 3)
        .then((res) => {
          if (res.requests.length > 0) {
            onWelcomeMatches?.(res.requests);
            openModal('welcome_matches');
          }
        })
        .catch(() => {
          // Silencioso se offline
        });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-entry-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="guest-entry-title" className="text-lg font-bold tracking-tight text-white">
              {hasCompletedOnboarding ? 'Seu perfil na cidade' : 'Entrar na SaaS Town'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Entrada rápida sem cadastro. Escolha seu apelido, cor do avatar e o que você busca.
            </p>
          </div>
          {hasCompletedOnboarding ? (
            <button
              type="button"
              onClick={closeProfileModal}
              className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
              aria-label="Fechar"
            >
              ✕
            </button>
          ) : null}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="guest-name-input" className="text-xs font-medium text-slate-200">
                Nome ou apelido
              </label>
              <span className="font-mono text-[11px] text-slate-400">
                {displayName.length}/{DISPLAY_NAME_MAX_LENGTH}
              </span>
            </div>
            <input
              id="guest-name-input"
              type="text"
              maxLength={DISPLAY_NAME_MAX_LENGTH}
              value={displayName}
              onChange={(event) => {
                setDisplayName(event.target.value);
                if (nameError) {
                  setNameError(null);
                }
              }}
              placeholder="Ex.: Ana, João, DevCRM..."
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
            {nameError ? (
              <p
                role="alert"
                className="mt-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1.5 text-xs text-rose-200"
              >
                {nameError}
              </p>
            ) : null}
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-200">Cor do avatar</span>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {AVATAR_SKIN_IDS.map((skinId) => {
                const meta = AVATAR_SKIN_SHEETS[skinId];
                const selected = skin === skinId;
                return (
                  <button
                    key={skinId}
                    type="button"
                    onClick={() => setSkin(skinId)}
                    aria-pressed={selected}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border p-2 text-[11px] transition focus-visible:outline-2 focus-visible:outline-sky-400 ${
                      selected
                        ? 'border-sky-400 bg-sky-500/15 text-white'
                        : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <span
                      className="h-6 w-6 rounded-full border border-white/25 shadow-inner"
                      style={{ backgroundColor: meta.swatch }}
                    />
                    <span className="truncate">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="guest-intent-input" className="text-xs font-medium text-slate-200">
                Tag de intenção
              </label>
              <span className="font-mono text-[11px] text-slate-400">
                {intentTag.length}/{INTENT_TAG_MAX_LENGTH}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {INTENT_TAG_PRESETS.map((preset) => {
                const active = intentTag === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setIntentTag(preset)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] transition focus-visible:outline-2 focus-visible:outline-sky-400 ${
                      active
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <input
              id="guest-intent-input"
              type="text"
              maxLength={INTENT_TAG_MAX_LENGTH}
              value={intentTag}
              onChange={(event) => setIntentTag(event.target.value)}
              placeholder="Ou digite sua intenção..."
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            {hasCompletedOnboarding ? (
              <button
                type="button"
                onClick={closeProfileModal}
                className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancelar
              </button>
            ) : null}
            <button
              type="submit"
              className="w-full rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg transition hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 sm:w-auto"
            >
              {hasCompletedOnboarding ? 'Salvar perfil' : 'Entrar na cidade'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
