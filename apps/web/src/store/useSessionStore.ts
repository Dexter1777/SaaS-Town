import {
  AVATAR_SKIN_IDS,
  type AvatarSkinId,
  INTENT_TAG_MAX_LENGTH,
  type RoomId,
  STREET_ROOM_ID,
  sanitizeDisplayName,
} from '@saas-town/shared';
import { create } from 'zustand';

const STORAGE_KEY = 'saas_town_session_v1';

interface PersistedSession {
  actorKey: string;
  displayName: string;
  skin: AvatarSkinId;
  intentTag: string;
  hasCompletedOnboarding: boolean;
  mutedKeys: string[];
}

function generateActorKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isValidSkin(value: unknown): value is AvatarSkinId {
  return typeof value === 'string' && (AVATAR_SKIN_IDS as readonly string[]).includes(value);
}

function sanitizeIntentTag(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  return cleaned.slice(0, INTENT_TAG_MAX_LENGTH) || 'Visitante';
}

function loadPersistedSession(): PersistedSession {
  const fallback: PersistedSession = {
    actorKey: generateActorKey(),
    displayName: 'Visitante',
    skin: 'indigo',
    intentTag: 'Visitante',
    hasCompletedOnboarding: false,
    mutedKeys: [],
  };

  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback));
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    const hydrated: PersistedSession = {
      actorKey:
        typeof parsed.actorKey === 'string' && parsed.actorKey.trim().length >= 6
          ? parsed.actorKey
          : fallback.actorKey,
      displayName:
        typeof parsed.displayName === 'string'
          ? sanitizeDisplayName(parsed.displayName)
          : fallback.displayName,
      skin: isValidSkin(parsed.skin) ? parsed.skin : fallback.skin,
      intentTag:
        typeof parsed.intentTag === 'string'
          ? sanitizeIntentTag(parsed.intentTag)
          : fallback.intentTag,
      hasCompletedOnboarding: Boolean(parsed.hasCompletedOnboarding),
      mutedKeys: Array.isArray(parsed.mutedKeys)
        ? parsed.mutedKeys.filter((item): item is string => typeof item === 'string')
        : [],
    };
    return hydrated;
  } catch {
    return fallback;
  }
}

function persistSession(session: PersistedSession): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors in private browsing modes
  }
}

interface SessionState extends PersistedSession {
  blockedKeys: string[];
  blockedRelatedKeys: string[];
  activeRoomId: RoomId;
  totalOnline: number;
  socketConnected: boolean;
  isProfileModalOpen: boolean;
  updateProfile: (partial: {
    displayName?: string;
    skin?: AvatarSkinId;
    intentTag?: string;
    completeOnboarding?: boolean;
  }) => void;
  openProfileModal: () => void;
  closeProfileModal: () => void;
  setBlockedKeys: (keys: string[]) => void;
  setBlockedRelatedKeys: (keys: string[]) => void;
  addBlockedKey: (key: string) => void;
  removeBlockedKey: (key: string) => void;
  toggleMuteKey: (key: string) => void;
  setActiveRoomId: (roomId: RoomId) => void;
  setTotalOnline: (count: number) => void;
  setSocketConnected: (connected: boolean) => void;
}

const initial = loadPersistedSession();

export const useSessionStore = create<SessionState>((set, get) => ({
  ...initial,
  blockedKeys: [],
  blockedRelatedKeys: [],
  activeRoomId: STREET_ROOM_ID,
  totalOnline: 1,
  socketConnected: false,
  isProfileModalOpen: !initial.hasCompletedOnboarding,

  updateProfile: (partial) => {
    const curr = get();
    const nextPersisted: PersistedSession = {
      actorKey: curr.actorKey,
      displayName:
        partial.displayName !== undefined
          ? sanitizeDisplayName(partial.displayName)
          : curr.displayName,
      skin: partial.skin && isValidSkin(partial.skin) ? partial.skin : curr.skin,
      intentTag:
        partial.intentTag !== undefined ? sanitizeIntentTag(partial.intentTag) : curr.intentTag,
      hasCompletedOnboarding: partial.completeOnboarding ? true : curr.hasCompletedOnboarding,
      mutedKeys: curr.mutedKeys,
    };
    persistSession(nextPersisted);
    set({
      ...nextPersisted,
      isProfileModalOpen: partial.completeOnboarding ? false : curr.isProfileModalOpen,
    });
  },

  openProfileModal: () => set({ isProfileModalOpen: true }),
  closeProfileModal: () => set({ isProfileModalOpen: false }),

  setBlockedKeys: (keys) => {
    const unique = Array.from(new Set(keys));
    set({ blockedKeys: unique });
  },

  setBlockedRelatedKeys: (keys) => {
    const unique = Array.from(new Set(keys));
    set({ blockedRelatedKeys: unique });
  },

  addBlockedKey: (key) => {
    const curr = get().blockedKeys;
    if (!curr.includes(key)) {
      set({ blockedKeys: [...curr, key] });
    }
  },

  removeBlockedKey: (key) => {
    set({ blockedKeys: get().blockedKeys.filter((item) => item !== key) });
  },

  toggleMuteKey: (key) => {
    const curr = get();
    const exists = curr.mutedKeys.includes(key);
    const mutedKeys = exists
      ? curr.mutedKeys.filter((item) => item !== key)
      : [...curr.mutedKeys, key];
    persistSession({
      actorKey: curr.actorKey,
      displayName: curr.displayName,
      skin: curr.skin,
      intentTag: curr.intentTag,
      hasCompletedOnboarding: curr.hasCompletedOnboarding,
      mutedKeys,
    });
    set({ mutedKeys });
  },

  setActiveRoomId: (roomId) => set({ activeRoomId: roomId }),
  setTotalOnline: (count) => set({ totalOnline: Math.max(1, count) }),
  setSocketConnected: (connected) => set({ socketConnected: connected }),
}));
