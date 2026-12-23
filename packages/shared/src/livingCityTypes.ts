import type { PlazaRequestItem } from './plazaTypes.js';
import type { RoomId } from './types.js';

export const EMOTE_KINDS = ['wave', 'clap', 'sit'] as const;

export type EmoteKind = (typeof EMOTE_KINDS)[number];

export const EMOTE_LABELS: Record<EmoteKind, string> = {
  wave: 'Acenar',
  clap: 'Aplaudir',
  sit: 'Sentar',
};

export const EMOTE_ICONS: Record<EmoteKind, string> = {
  wave: '👋',
  clap: '👏',
  sit: '🪑',
};

export const EMOTE_DURATION_MS: Record<EmoteKind, number> = {
  wave: 2500,
  clap: 2500,
  sit: 0,
};

export const EMOTE_RATE_LIMIT_MAX = 6;
export const EMOTE_RATE_LIMIT_WINDOW_MS = 10_000;

export interface PlayerEmotePayload {
  actorKey: string;
  roomId: RoomId;
  emote: EmoteKind;
  active: boolean;
  timestamp: string;
}

const EMOTE_KIND_SET: ReadonlySet<string> = new Set(EMOTE_KINDS);

export function isValidEmoteKind(raw: string): raw is EmoteKind {
  return EMOTE_KIND_SET.has(raw);
}

export const GUESTBOOK_MESSAGE_MIN = 3;
export const GUESTBOOK_MESSAGE_MAX = 240;
export const GUESTBOOK_PAGE_LIMIT = 50;

export interface StoreGuestbookEntry {
  id: string;
  storeId: string;
  authorId: string;
  authorName: string;
  authorIsHost: boolean;
  message: string;
  isHidden: boolean;
  createdAt: string;
}

export const FIRST_VISIT_MATCH_LIMIT = 3;

export interface MatchedPlazaRequestsResponse {
  requests: PlazaRequestItem[];
  matchedBy: 'profile_topics' | 'intent' | 'recent';
}
