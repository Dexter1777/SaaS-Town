import type { CommunityTopic, HelpRequestKind, HelpRequestStatus } from './communityTypes.js';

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
  startsAt: string;
  recurrence: string | null;
  createdBy: string;
  createdAt: string;
}

export interface CreatePlazaEventInput {
  title: string;
  description: string;
  category?: string | null;
  startsAt: string;
  recurrence?: string | null;
}
