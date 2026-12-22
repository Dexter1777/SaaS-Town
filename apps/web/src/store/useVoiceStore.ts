import type {
  OfficePresencePayload,
  VoiceConfigResponse,
  VoiceInvitePayload,
  VoiceParticipant,
  VoiceRoomId,
  VoiceRoomStatePayload,
} from '@saas-town/shared';
import { create } from 'zustand';

interface VoiceState {
  voiceConfig: VoiceConfigResponse | null;
  pendingInvite: VoiceInvitePayload | null;
  activeRoom: VoiceRoomStatePayload | null;
  isMuted: boolean;
  remoteMutedKeys: string[];
  speakingKeys: string[];
  notice: string | null;
  officePresences: Record<string, OfficePresencePayload>;

  setVoiceConfig: (config: VoiceConfigResponse) => void;
  setPendingInvite: (invite: VoiceInvitePayload | null) => void;
  setActiveRoom: (room: VoiceRoomStatePayload | null) => void;
  upsertParticipant: (voiceRoomId: VoiceRoomId, participant: VoiceParticipant) => void;
  removeParticipant: (voiceRoomId: VoiceRoomId, actorKey: string) => void;
  setParticipantMuted: (voiceRoomId: VoiceRoomId, actorKey: string, muted: boolean) => void;
  setSelfMuted: (muted: boolean) => void;
  toggleRemoteMuted: (actorKey: string) => void;
  setSpeakingKeys: (keys: string[]) => void;
  setNotice: (notice: string | null) => void;
  setOfficePresence: (presence: OfficePresencePayload) => void;
  setOfficePresenceSnapshot: (presences: OfficePresencePayload[]) => void;
  resetActiveCall: () => void;
}

export const useVoiceStore = create<VoiceState>((set, get) => ({
  voiceConfig: null,
  pendingInvite: null,
  activeRoom: null,
  isMuted: false,
  remoteMutedKeys: [],
  speakingKeys: [],
  notice: null,
  officePresences: {},

  setVoiceConfig: (config) => set({ voiceConfig: config }),
  setPendingInvite: (invite) => set({ pendingInvite: invite }),
  setActiveRoom: (room) =>
    set({
      activeRoom: room,
      speakingKeys: room ? get().speakingKeys : [],
      isMuted: room ? get().isMuted : false,
    }),

  upsertParticipant: (voiceRoomId, participant) => {
    const curr = get().activeRoom;
    if (!curr || curr.voiceRoomId !== voiceRoomId) {
      return;
    }
    const exists = curr.participants.some((p) => p.actorKey === participant.actorKey);
    const participants = exists
      ? curr.participants.map((p) => (p.actorKey === participant.actorKey ? participant : p))
      : [...curr.participants, participant];
    set({ activeRoom: { ...curr, participants } });
  },

  removeParticipant: (voiceRoomId, actorKey) => {
    const curr = get().activeRoom;
    if (!curr || curr.voiceRoomId !== voiceRoomId) {
      return;
    }
    set({
      activeRoom: {
        ...curr,
        participants: curr.participants.filter((p) => p.actorKey !== actorKey),
      },
      speakingKeys: get().speakingKeys.filter((key) => key !== actorKey),
    });
  },

  setParticipantMuted: (voiceRoomId, actorKey, muted) => {
    const curr = get().activeRoom;
    if (!curr || curr.voiceRoomId !== voiceRoomId) {
      return;
    }
    set({
      activeRoom: {
        ...curr,
        participants: curr.participants.map((p) => (p.actorKey === actorKey ? { ...p, muted } : p)),
      },
    });
  },

  setSelfMuted: (muted) => set({ isMuted: muted }),

  toggleRemoteMuted: (actorKey) => {
    const curr = get().remoteMutedKeys;
    const exists = curr.includes(actorKey);
    set({
      remoteMutedKeys: exists ? curr.filter((k) => k !== actorKey) : [...curr, actorKey],
    });
  },

  setSpeakingKeys: (keys) => set({ speakingKeys: keys }),
  setNotice: (notice) => set({ notice }),

  setOfficePresence: (presence) =>
    set((state) => ({
      officePresences: {
        ...state.officePresences,
        [presence.storeSlug]: presence,
      },
    })),

  setOfficePresenceSnapshot: (presences) => {
    const map: Record<string, OfficePresencePayload> = {};
    for (const p of presences) {
      map[p.storeSlug] = p;
    }
    set({ officePresences: map });
  },

  resetActiveCall: () =>
    set({
      activeRoom: null,
      isMuted: false,
      speakingKeys: [],
    }),
}));
