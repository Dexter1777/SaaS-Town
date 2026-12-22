import {
  type AuthUser,
  AVATAR_SKIN_IDS,
  type AvatarSkinId,
  INTENT_TAG_MAX_LENGTH,
  type PublicStoreDetail,
  type RoomId,
  STREET_1_ID,
  STREET_ROOM_ID,
  sanitizeDisplayName,
} from '@saas-town/shared';
import { create } from 'zustand';
import { buildDemoFallbackStores, type TownStateResponse } from '../network/apiClient.js';

const STORAGE_KEY = 'saas_town_session_v1';

export type ActiveModalKind =
  | null
  | 'auth'
  | 'account'
  | 'create_store'
  | 'founder_dashboard'
  | 'admin'
  | 'plaza_requests'
  | 'plaza_events'
  | 'voice_zone';

export type AuthModalMode = 'login' | 'register' | 'forgot' | 'verify_email' | 'reset_password';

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

  // Phase 2: Auth, Town State & Modals
  authUser: AuthUser | null;
  authLoading: boolean;
  founderStoresCount: number;
  townStores: PublicStoreDetail[];
  reservedLotIndices: number[];
  activeStoreSlug: string | null;
  activeModal: ActiveModalKind;
  authModalMode: AuthModalMode;
  authModalToken: string | null;
  preselectedLotIndex: number | null;
  activeVoiceZoneId: string | null;
  activeVoiceZoneLabel: string | null;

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

  setAuthUser: (user: AuthUser | null) => void;
  setAuthLoading: (loading: boolean) => void;
  setFounderStoresCount: (count: number) => void;
  setActiveStoreSlug: (slug: string | null) => void;
  applyTownState: (state: TownStateResponse) => void;
  upsertTownStore: (store: PublicStoreDetail) => void;
  removeTownStore: (slug: string, lotIndex?: number | null) => void;
  markLotReserved: (lotIndex: number) => void;
  openModal: (
    modal: ActiveModalKind,
    opts?: {
      authMode?: AuthModalMode;
      token?: string | null;
      lotIndex?: number | null;
      voiceRoomId?: string | null;
      voiceRoomLabel?: string | null;
    },
  ) => void;
  closeModal: () => void;
}

const initial = loadPersistedSession();
const fallbackStreet1Stores = buildDemoFallbackStores().filter((s) => s.streetId === STREET_1_ID);

export const useSessionStore = create<SessionState>((set, get) => ({
  ...initial,
  blockedKeys: [],
  blockedRelatedKeys: [],
  activeRoomId: STREET_ROOM_ID,
  totalOnline: 1,
  socketConnected: false,
  isProfileModalOpen: !initial.hasCompletedOnboarding,

  authUser: null,
  authLoading: true,
  founderStoresCount: 0,
  townStores: fallbackStreet1Stores,
  reservedLotIndices: [],
  activeStoreSlug: null,
  activeModal: null,
  authModalMode: 'login',
  authModalToken: null,
  preselectedLotIndex: null,
  activeVoiceZoneId: null,
  activeVoiceZoneLabel: null,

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

  setAuthUser: (user) => {
    const curr = get();
    if (!user) {
      set({ authUser: null, authLoading: false, founderStoresCount: 0 });
      return;
    }

    const nextPersisted: PersistedSession = {
      actorKey: curr.actorKey,
      displayName: sanitizeDisplayName(user.displayName),
      skin: isValidSkin(user.skin) ? user.skin : curr.skin,
      intentTag: sanitizeIntentTag(user.intentTag),
      hasCompletedOnboarding: true,
      mutedKeys: curr.mutedKeys,
    };
    persistSession(nextPersisted);
    set({
      ...nextPersisted,
      authUser: user,
      authLoading: false,
      isProfileModalOpen: false,
    });
  },

  setAuthLoading: (loading) => set({ authLoading: loading }),
  setFounderStoresCount: (count) => set({ founderStoresCount: Math.max(0, count) }),
  setActiveStoreSlug: (slug) => set({ activeStoreSlug: slug }),

  applyTownState: (state) => {
    const stores: PublicStoreDetail[] = [];
    const reserved: number[] = [];

    for (const lot of state.lots) {
      if (lot.store && (lot.status === 'demo' || lot.status === 'approved')) {
        stores.push(lot.store);
      } else if (lot.status === 'pending') {
        reserved.push(lot.lotIndex);
      }
    }

    set({
      townStores: stores,
      reservedLotIndices: reserved,
    });
  },

  upsertTownStore: (store) => {
    const curr = get();
    const filtered = curr.townStores.filter(
      (existing) =>
        existing.slug !== store.slug &&
        !(
          existing.streetId === store.streetId &&
          store.lotIndex !== null &&
          existing.lotIndex === store.lotIndex
        ),
    );
    const nextReserved =
      store.lotIndex !== null
        ? curr.reservedLotIndices.filter((idx) => idx !== store.lotIndex)
        : curr.reservedLotIndices;

    set({
      townStores: [...filtered, store],
      reservedLotIndices: nextReserved,
    });
  },

  removeTownStore: (slug, lotIndex) => {
    const curr = get();
    set({
      townStores: curr.townStores.filter((existing) => existing.slug !== slug),
      reservedLotIndices:
        typeof lotIndex === 'number'
          ? curr.reservedLotIndices.filter((idx) => idx !== lotIndex)
          : curr.reservedLotIndices,
    });
  },

  markLotReserved: (lotIndex) => {
    const curr = get();
    if (!curr.reservedLotIndices.includes(lotIndex)) {
      set({ reservedLotIndices: [...curr.reservedLotIndices, lotIndex] });
    }
  },

  openModal: (modal, opts) =>
    set((state) => ({
      activeModal: modal,
      authModalMode: opts?.authMode ?? (modal === 'auth' ? 'login' : state.authModalMode),
      authModalToken: opts?.token !== undefined ? opts.token : null,
      preselectedLotIndex: opts?.lotIndex !== undefined ? opts.lotIndex : null,
      activeVoiceZoneId: opts?.voiceRoomId !== undefined ? opts.voiceRoomId : null,
      activeVoiceZoneLabel: opts?.voiceRoomLabel !== undefined ? opts.voiceRoomLabel : null,
    })),

  closeModal: () =>
    set({
      activeModal: null,
      authModalToken: null,
      preselectedLotIndex: null,
      activeVoiceZoneId: null,
      activeVoiceZoneLabel: null,
    }),
}));
