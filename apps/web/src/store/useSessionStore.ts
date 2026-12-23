import {
  type ActiveBillboardSlot,
  type AuthUser,
  AVATAR_SKIN_IDS,
  type AvatarSkinId,
  DEFAULT_FEATURE_FLAGS,
  type DistrictId,
  type EmoteKind,
  type FeatureFlags,
  INTENT_TAG_MAX_LENGTH,
  type ModerationAction,
  type NotificationItem,
  type PublicStoreDetail,
  type RoomId,
  STREET_1_ID,
  STREET_ROOM_ID,
  sanitizeDisplayName,
  type TownBlockRecord,
} from '@saas-town/shared';
import { create } from 'zustand';
import {
  buildDemoFallbackStores,
  type TownLotState,
  type TownStateResponse,
} from '../network/apiClient.js';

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
  | 'voice_zone'
  | 'help_finder'
  | 'notifications'
  | 'welcome_matches';

export type AuthModalMode = 'login' | 'register' | 'forgot' | 'verify_email' | 'reset_password';

interface PersistedSession {
  actorKey: string;
  displayName: string;
  skin: AvatarSkinId;
  intentTag: string;
  hasCompletedOnboarding: boolean;
  hasSeenWelcomeMatches: boolean;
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
    hasSeenWelcomeMatches: false,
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
      hasSeenWelcomeMatches: Boolean(parsed.hasSeenWelcomeMatches),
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

export interface ModerationNotice {
  action: ModerationAction;
  reason: string;
  expiresAt: string | null;
}

interface SessionState extends PersistedSession {
  blockedKeys: string[];
  blockedRelatedKeys: string[];
  activeRoomId: RoomId;
  totalOnline: number;
  socketConnected: boolean;
  isProfileModalOpen: boolean;

  // Plano Comunidade Fase 0, 1 & 2: Feature flags, moderação, ajuda & notificações
  features: FeatureFlags;
  moderationNotice: ModerationNotice | null;
  rateLimitToast: string | null;
  highlightedActorKeys: string[];
  notifications: NotificationItem[];
  unreadNotificationsCount: number;
  focusedPlazaRequestId: string | null;
  activeEmote: EmoteKind | null;

  // Phase 2 & 4: Auth, Town State, Expansion, Billboards & Modals
  authUser: AuthUser | null;
  authLoading: boolean;
  founderStoresCount: number;
  townStores: PublicStoreDetail[];
  townLots: TownLotState[];
  reservedLotIndices: number[];
  reservedLotKeys: string[];
  unlockedBlocks: TownBlockRecord[];
  billboards: ActiveBillboardSlot[];
  districtOnlineCounts: Record<DistrictId, number>;
  selectedOutdoor: ActiveBillboardSlot | null;
  isMinimapOpen: boolean;
  activeStoreSlug: string | null;
  activeModal: ActiveModalKind;
  authModalMode: AuthModalMode;
  authModalToken: string | null;
  preselectedLotIndex: number | null;
  preselectedStreetId: string | null;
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
  setActorKey: (actorKey: string) => void;
  setFeatures: (features: Partial<FeatureFlags>) => void;
  setModerationNotice: (notice: ModerationNotice | null) => void;
  setRateLimitToast: (message: string | null) => void;
  setHighlightedActorKeys: (keys: string[]) => void;
  setNotificationsState: (items: NotificationItem[], unreadCount: number) => void;
  pushNotification: (notification: NotificationItem, unreadCount: number) => void;
  markNotificationReadLocal: (id: string, unreadCount?: number) => void;
  markAllNotificationsReadLocal: () => void;
  clearNotifications: () => void;
  setFocusedPlazaRequestId: (id: string | null) => void;
  setActiveEmote: (emote: EmoteKind | null) => void;
  markWelcomeMatchesSeen: () => void;
  setActiveStoreSlug: (slug: string | null) => void;
  applyTownState: (state: TownStateResponse) => void;
  upsertTownStore: (store: PublicStoreDetail) => void;
  removeTownStore: (slug: string, lotIndex?: number | null) => void;
  markLotReserved: (lotIndex: number, streetId?: string) => void;
  addUnlockedBlock: (block: TownBlockRecord) => void;
  setBillboards: (slots: ActiveBillboardSlot[]) => void;
  setDistrictOnlineCounts: (counts: Partial<Record<DistrictId, number>>) => void;
  setSelectedOutdoor: (slot: ActiveBillboardSlot | null) => void;
  setMinimapOpen: (open: boolean) => void;
  toggleMinimap: () => void;
  openModal: (
    modal: ActiveModalKind,
    opts?: {
      authMode?: AuthModalMode;
      token?: string | null;
      lotIndex?: number | null;
      streetId?: string | null;
      voiceRoomId?: string | null;
      voiceRoomLabel?: string | null;
    },
  ) => void;
  closeModal: () => void;
}

const initial = loadPersistedSession();
const fallbackStores = buildDemoFallbackStores();
const DEFAULT_DISTRICT_COUNTS: Record<DistrictId, number> = {
  'vendas-marketing': 0,
  'ia-dados': 0,
  'dev-produto': 0,
  'financas-ops': 0,
  'praca-central': 0,
};

function defaultMinimapOpen(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  return window.innerWidth >= 768;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  ...initial,
  blockedKeys: [],
  blockedRelatedKeys: [],
  activeRoomId: STREET_ROOM_ID,
  totalOnline: 1,
  socketConnected: false,
  isProfileModalOpen: !initial.hasCompletedOnboarding,

  features: { ...DEFAULT_FEATURE_FLAGS },
  moderationNotice: null,
  rateLimitToast: null,
  highlightedActorKeys: [],
  notifications: [],
  unreadNotificationsCount: 0,
  focusedPlazaRequestId: null,
  activeEmote: null,

  authUser: null,
  authLoading: true,
  founderStoresCount: 0,
  townStores: fallbackStores,
  townLots: [],
  reservedLotIndices: [],
  reservedLotKeys: [],
  unlockedBlocks: [],
  billboards: [],
  districtOnlineCounts: { ...DEFAULT_DISTRICT_COUNTS },
  selectedOutdoor: null,
  isMinimapOpen: defaultMinimapOpen(),
  activeStoreSlug: null,
  activeModal: null,
  authModalMode: 'login',
  authModalToken: null,
  preselectedLotIndex: null,
  preselectedStreetId: null,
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
      hasSeenWelcomeMatches: curr.hasSeenWelcomeMatches,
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
      hasSeenWelcomeMatches: curr.hasSeenWelcomeMatches,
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
      set({
        authUser: null,
        authLoading: false,
        founderStoresCount: 0,
        notifications: [],
        unreadNotificationsCount: 0,
      });
      return;
    }

    const nextPersisted: PersistedSession = {
      actorKey: curr.actorKey,
      displayName: sanitizeDisplayName(user.displayName),
      skin: isValidSkin(user.skin) ? user.skin : curr.skin,
      intentTag: sanitizeIntentTag(user.intentTag),
      hasCompletedOnboarding: true,
      hasSeenWelcomeMatches: curr.hasSeenWelcomeMatches,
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
  setActorKey: (actorKey) => {
    const trimmed = actorKey.trim();
    if (!trimmed) return;
    set({ actorKey: trimmed });
  },
  setFeatures: (partial) =>
    set((curr) => ({
      features: {
        ...curr.features,
        ...partial,
      },
    })),
  setModerationNotice: (notice) => set({ moderationNotice: notice }),
  setRateLimitToast: (message) => set({ rateLimitToast: message }),
  setHighlightedActorKeys: (keys) => set({ highlightedActorKeys: Array.from(new Set(keys)) }),
  setNotificationsState: (items, unreadCount) =>
    set({
      notifications: items,
      unreadNotificationsCount: Math.max(0, unreadCount),
    }),
  pushNotification: (notification, unreadCount) =>
    set((curr) => {
      const deduped = curr.notifications.filter((n) => n.id !== notification.id);
      return {
        notifications: [notification, ...deduped],
        unreadNotificationsCount: Math.max(0, unreadCount),
      };
    }),
  markNotificationReadLocal: (id, unreadCount) =>
    set((curr) => {
      const nowIso = new Date().toISOString();
      const updated = curr.notifications.map((n) =>
        n.id === id && !n.readAt ? { ...n, readAt: nowIso } : n,
      );
      const computedUnread =
        unreadCount !== undefined
          ? Math.max(0, unreadCount)
          : updated.filter((n) => !n.readAt).length;
      return {
        notifications: updated,
        unreadNotificationsCount: computedUnread,
      };
    }),
  markAllNotificationsReadLocal: () =>
    set((curr) => {
      const nowIso = new Date().toISOString();
      return {
        notifications: curr.notifications.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })),
        unreadNotificationsCount: 0,
      };
    }),
  clearNotifications: () => set({ notifications: [], unreadNotificationsCount: 0 }),
  setFocusedPlazaRequestId: (id) => set({ focusedPlazaRequestId: id }),
  setActiveEmote: (emote) => set({ activeEmote: emote }),
  markWelcomeMatchesSeen: () => {
    const curr = get();
    if (curr.hasSeenWelcomeMatches) {
      return;
    }
    const nextPersisted: PersistedSession = {
      actorKey: curr.actorKey,
      displayName: curr.displayName,
      skin: curr.skin,
      intentTag: curr.intentTag,
      hasCompletedOnboarding: curr.hasCompletedOnboarding,
      hasSeenWelcomeMatches: true,
      mutedKeys: curr.mutedKeys,
    };
    persistSession(nextPersisted);
    set({ hasSeenWelcomeMatches: true });
  },
  setActiveStoreSlug: (slug) => set({ activeStoreSlug: slug }),

  applyTownState: (state) => {
    const stores: PublicStoreDetail[] = [];
    const reserved: number[] = [];
    const reservedKeys: string[] = [];

    for (const lot of state.lots) {
      const streetId = lot.streetId ?? STREET_1_ID;
      if (lot.store && (lot.status === 'demo' || lot.status === 'approved')) {
        stores.push(lot.store);
      } else if (lot.status === 'pending') {
        if (streetId === STREET_1_ID) {
          reserved.push(lot.lotIndex);
        }
        reservedKeys.push(`${streetId}:${lot.lotIndex}`);
      }
    }

    set((curr) => ({
      townStores: stores,
      townLots: state.lots,
      reservedLotIndices: reserved,
      reservedLotKeys: reservedKeys,
      unlockedBlocks: state.unlockedBlocks ?? curr.unlockedBlocks,
      billboards: state.billboards ?? curr.billboards,
      districtOnlineCounts: state.districtOnlineCounts
        ? { ...DEFAULT_DISTRICT_COUNTS, ...state.districtOnlineCounts }
        : curr.districtOnlineCounts,
      features: state.features ? { ...curr.features, ...state.features } : curr.features,
    }));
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
      store.lotIndex !== null && store.streetId === STREET_1_ID
        ? curr.reservedLotIndices.filter((idx) => idx !== store.lotIndex)
        : curr.reservedLotIndices;
    const nextReservedKeys =
      store.lotIndex !== null
        ? curr.reservedLotKeys.filter((k) => k !== `${store.streetId}:${store.lotIndex}`)
        : curr.reservedLotKeys;

    set({
      townStores: [...filtered, store],
      reservedLotIndices: nextReserved,
      reservedLotKeys: nextReservedKeys,
    });
  },

  removeTownStore: (slug, lotIndex) => {
    const curr = get();
    const target = curr.townStores.find((s) => s.slug === slug);
    set({
      townStores: curr.townStores.filter((existing) => existing.slug !== slug),
      reservedLotIndices:
        typeof lotIndex === 'number' && (!target || target.streetId === STREET_1_ID)
          ? curr.reservedLotIndices.filter((idx) => idx !== lotIndex)
          : curr.reservedLotIndices,
      reservedLotKeys:
        typeof lotIndex === 'number' && target
          ? curr.reservedLotKeys.filter((k) => k !== `${target.streetId}:${lotIndex}`)
          : curr.reservedLotKeys,
    });
  },

  markLotReserved: (lotIndex, streetId = STREET_1_ID) => {
    const curr = get();
    const key = `${streetId}:${lotIndex}`;
    set({
      reservedLotIndices:
        streetId === STREET_1_ID && !curr.reservedLotIndices.includes(lotIndex)
          ? [...curr.reservedLotIndices, lotIndex]
          : curr.reservedLotIndices,
      reservedLotKeys: curr.reservedLotKeys.includes(key)
        ? curr.reservedLotKeys
        : [...curr.reservedLotKeys, key],
    });
  },

  addUnlockedBlock: (block) => {
    const curr = get();
    if (
      curr.unlockedBlocks.some(
        (b) => b.streetId === block.streetId && b.blockIndex === block.blockIndex,
      )
    ) {
      return;
    }
    set({ unlockedBlocks: [...curr.unlockedBlocks, block] });
  },

  setBillboards: (slots) => set({ billboards: slots }),

  setDistrictOnlineCounts: (counts) =>
    set({ districtOnlineCounts: { ...DEFAULT_DISTRICT_COUNTS, ...counts } }),

  setSelectedOutdoor: (slot) => set({ selectedOutdoor: slot }),
  setMinimapOpen: (open) => set({ isMinimapOpen: open }),
  toggleMinimap: () => set((state) => ({ isMinimapOpen: !state.isMinimapOpen })),

  openModal: (modal, opts) =>
    set((state) => ({
      activeModal: modal,
      authModalMode: opts?.authMode ?? (modal === 'auth' ? 'login' : state.authModalMode),
      authModalToken: opts?.token !== undefined ? opts.token : null,
      preselectedLotIndex: opts?.lotIndex !== undefined ? opts.lotIndex : null,
      preselectedStreetId: opts?.streetId !== undefined ? opts.streetId : null,
      activeVoiceZoneId: opts?.voiceRoomId !== undefined ? opts.voiceRoomId : null,
      activeVoiceZoneLabel: opts?.voiceRoomLabel !== undefined ? opts.voiceRoomLabel : null,
    })),

  closeModal: () =>
    set({
      activeModal: null,
      authModalToken: null,
      preselectedLotIndex: null,
      preselectedStreetId: null,
      activeVoiceZoneId: null,
      activeVoiceZoneLabel: null,
    }),
}));
