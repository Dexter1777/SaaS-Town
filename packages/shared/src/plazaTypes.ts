import type { CommunityTopic, HelpRequestKind, HelpRequestStatus } from './communityTypes.js';
import type { EventFormat, EventVenueKind } from './eventTypes.js';

export interface PlazaRequestReplyItem {
  id: string;
  requestId: string;
  authorId: string;
  authorName: string;
  storeId: string | null;
  storeSlug: string | null;
  storeName: string | null;
  message: string;
  createdAt: string;
  isHelpful: boolean;
  markedHelpfulAt: string | null;
  authorHelpfulCount?: number;
}

export interface PlazaRequestItem {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  description: string;
  category: string | null;
  kind: HelpRequestKind;
  topic: CommunityTopic;
  status: HelpRequestStatus;
  helpfulReplyId: string | null;
  createdAt: string;
  replies: PlazaRequestReplyItem[];
}

export interface CreatePlazaRequestInput {
  title: string;
  description: string;
  category?: string | null;
  kind?: HelpRequestKind;
  topic?: CommunityTopic;
}

export interface CreatePlazaReplyInput {
  message: string;
  storeId?: string | null;
}

export interface PlazaEventItem {
  id: string;
  title: string;
  description: string;
  category: string | null;
  format: EventFormat;
  topic: CommunityTopic | null;
  startsAt: string;
  durationMinutes: number;
  timezone: string;
  recurrence: string | null;
  venueKind: EventVenueKind;
  venueStoreSlug: string | null;
  venueLabel: string;
  externalUrl: string | null;
  rsvpCount: number;
  viewerRsvped?: boolean;
  viewerReminderEnabled?: boolean;
  createdBy: string;
  createdAt: string;
}

export interface CreatePlazaEventInput {
  title: string;
  description: string;
  category?: string | null;
  format?: EventFormat;
  topic?: CommunityTopic | null;
  startsAt: string;
  durationMinutes?: number;
  timezone?: string;
  recurrence?: string | null;
  venueKind?: EventVenueKind;
  venueStoreSlug?: string | null;
  externalUrl?: string | null;
}
