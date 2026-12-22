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
}

export interface PlazaRequestItem {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  description: string;
  category: string | null;
  createdAt: string;
  replies: PlazaRequestReplyItem[];
}

export interface CreatePlazaRequestInput {
  title: string;
  description: string;
  category?: string | null;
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
