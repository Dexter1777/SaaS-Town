import type {
  AvatarSkinId,
  ChatMessagePayload,
  CommunityTopic,
  InteriorHotspotKind,
} from '@saas-town/shared';
import { create } from 'zustand';

const MAX_LOCAL_MESSAGES = 100;

export type SelectedActionTarget =
  | {
      type: 'user';
      actorKey: string;
      displayName: string;
      skin?: AvatarSkinId;
      messageId?: string;
      messageText?: string;
      offerTopics?: CommunityTopic[];
      needTopics?: CommunityTopic[];
      helpfulRepliesCount?: number;
      isHost?: boolean;
    }
  | {
      type: 'store';
      slug: string;
      name: string;
    };

interface ChatState {
  messages: ChatMessagePayload[];
  isHistoryOpen: boolean;
  rateLimitNotice: string | null;
  selectedTarget: SelectedActionTarget | null;
  activeKiosk: InteriorHotspotKind | null;
  activeKioskStoreSlug: string | null;
  pushMessage: (message: ChatMessagePayload) => void;
  clearMessages: () => void;
  setHistoryOpen: (open: boolean) => void;
  toggleHistory: () => void;
  setRateLimitNotice: (notice: string | null) => void;
  openPlayerMenu: (target: Extract<SelectedActionTarget, { type: 'user' }>) => void;
  openStoreReportMenu: (slug: string, name: string) => void;
  closeTargetMenu: () => void;
  openKiosk: (kind: InteriorHotspotKind, storeSlug: string) => void;
  closeKiosk: () => void;
}

export const useChatStore = create<ChatState>((set) => ({
  messages: [],
  isHistoryOpen: false,
  rateLimitNotice: null,
  selectedTarget: null,
  activeKiosk: null,
  activeKioskStoreSlug: null,

  pushMessage: (message) =>
    set((state) => {
      if (state.messages.some((existing) => existing.id === message.id)) {
        return state;
      }
      const next = [...state.messages, message];
      if (next.length > MAX_LOCAL_MESSAGES) {
        next.splice(0, next.length - MAX_LOCAL_MESSAGES);
      }
      return { messages: next };
    }),

  clearMessages: () => set({ messages: [] }),
  setHistoryOpen: (open) => set({ isHistoryOpen: open }),
  toggleHistory: () => set((state) => ({ isHistoryOpen: !state.isHistoryOpen })),
  setRateLimitNotice: (notice) => set({ rateLimitNotice: notice }),
  openPlayerMenu: (target) => set({ selectedTarget: target }),
  openStoreReportMenu: (slug, name) => set({ selectedTarget: { type: 'store', slug, name } }),
  closeTargetMenu: () => set({ selectedTarget: null }),
  openKiosk: (kind, storeSlug) => set({ activeKiosk: kind, activeKioskStoreSlug: storeSlug }),
  closeKiosk: () => set({ activeKiosk: null }),
}));
