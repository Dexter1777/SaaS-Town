import {
  type ActiveBillboardSlot,
  type AdminReportActionInput,
  type AdminReportItem,
  type AdminStoreAction,
  type AdminStoreReviewItem,
  type AdminUserSummary,
  type AnalyticsEventType,
  type AuthMeResponse,
  type AuthUser,
  type CommunityTopic,
  type CouponClaimResponse,
  type CreatePlazaEventInput,
  type CreatePlazaReplyInput,
  type CreatePlazaRequestInput,
  type CreateStoreInput,
  DEMO_STORE_SEEDS,
  type DistrictId,
  type EmoteKind,
  type FeatureFlags,
  type ForgotPasswordInput,
  type FounderStoreRecord,
  type HealthResponse,
  type HelpRequestKind,
  type HelpRequestStatus,
  LOGO_MAX_BYTES,
  type LoginInput,
  type MatchedPlazaRequestsResponse,
  type ModerationAction,
  type ModerationSanctionItem,
  type NotificationItem,
  type NotificationPreferences,
  type OnlineHelperItem,
  type PlazaEventItem,
  type PlazaRequestItem,
  type PlazaRequestReplyItem,
  type PublicStoreDetail,
  type PublicStoreQuestion,
  type PublicStoreSummary,
  type QuestionLeadKind,
  type QuestionLeadStatus,
  type RegisterInput,
  type ReportTargetType,
  type ResetPasswordInput,
  type StoreDashboardResponse,
  type StoreGuestbookEntry,
  type StoreInteractionState,
  type TownBlockRecord,
  type UnsubscribeScope,
  type UpdateStoreInput,
  type UserDataExport,
  type UserStatus,
  type UserTopicsProfile,
  type VerifyEmailInput,
  type VoiceConfigResponse,
} from '@saas-town/shared';

export interface CreateReportInput {
  reporterKey?: string;
  targetType: ReportTargetType;
  targetId: string;
  targetActorKey?: string;
  contextSnapshot?: string;
  reason: string;
}

export interface GuestSessionResponse {
  actorKey: string;
  isAuthenticated: boolean;
  banned: false;
}

export interface CreateReportResponse {
  id: string;
  createdAt: string;
}

export interface TownLotState {
  streetId?: string;
  lotIndex: number;
  blockIndex?: number;
  status: 'demo' | 'approved' | 'pending' | 'free' | 'locked';
  store: PublicStoreSummary | null;
}

export interface TownStateResponse {
  street?: {
    id: string;
    name: string;
    lotCount: number;
  };
  streets?: ReadonlyArray<{ id: string; name: string; shortName: string }>;
  lots: TownLotState[];
  unlockedBlocks?: TownBlockRecord[];
  billboards?: ActiveBillboardSlot[];
  districtOnlineCounts?: Partial<Record<DistrictId, number>>;
  features?: FeatureFlags;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly reason?: string;
  public readonly expiresAt?: string | null;

  constructor(
    message: string,
    status: number,
    details?: { reason?: string; expiresAt?: string | null },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.reason = details?.reason;
    this.expiresAt = details?.expiresAt;
  }
}

async function parseErrorDetails(
  response: Response,
  fallback: string,
): Promise<{ message: string; reason?: string; expiresAt?: string | null }> {
  try {
    const data = (await response.json()) as {
      error?: string;
      message?: string;
      reason?: string;
      expiresAt?: string | null;
    };
    return {
      message: data.error || data.message || fallback,
      reason: data.reason,
      expiresAt: data.expiresAt,
    };
  } catch {
    return { message: fallback };
  }
}

async function apiFetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
    ...init,
  });

  if (!response.ok) {
    const details = await parseErrorDetails(
      response,
      `Erro na requisição (HTTP ${response.status})`,
    );
    throw new ApiError(details.message, response.status, details);
  }

  return (await response.json()) as T;
}

export function buildDemoFallbackStores(): PublicStoreSummary[] {
  return DEMO_STORE_SEEDS.map((seed) => ({
    slug: seed.slug,
    name: seed.name,
    tagline: seed.tagline,
    description: seed.description,
    highlights: [...seed.highlights],
    streetId: seed.streetId,
    streetName: seed.streetName,
    lotIndex: seed.lotIndex,
    category: seed.category,
    websiteUrl: seed.websiteUrl,
    demoUrl: seed.demoUrl,
    accentColor: seed.accentColor,
    facadeStyle: seed.facadeStyle,
    isDemo: seed.isDemo,
    couponDescription: seed.couponDescription,
    hasInterior: seed.hasInterior,
  }));
}

export function validateLogoFileClient(file: File): string | null {
  if (file.size > LOGO_MAX_BYTES) {
    return 'O logo deve ter no máximo 512 KB.';
  }
  const lowerName = file.name.toLowerCase();
  const isSvg = file.type === 'image/svg+xml' || lowerName.endsWith('.svg');
  if (isSvg) {
    return 'Arquivos SVG não são aceitos por segurança. Envie PNG ou WEBP.';
  }
  const allowedMime = file.type === 'image/png' || file.type === 'image/webp';
  const allowedExt = lowerName.endsWith('.png') || lowerName.endsWith('.webp');
  if (!allowedMime && !allowedExt) {
    return 'Formato inválido. Envie apenas imagem PNG ou WEBP.';
  }
  return null;
}

// --- Saúde & Estado Público ---

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiFetchJson<HealthResponse>('/api/health', { signal });
}

export async function fetchGuestSession(signal?: AbortSignal): Promise<GuestSessionResponse> {
  return apiFetchJson<GuestSessionResponse>('/api/session/guest', { signal });
}

export async function fetchFeatures(signal?: AbortSignal): Promise<FeatureFlags> {
  const data = await apiFetchJson<{ features: FeatureFlags }>('/api/features', { signal });
  return data.features;
}

export async function fetchTownState(signal?: AbortSignal): Promise<TownStateResponse> {
  return apiFetchJson<TownStateResponse>('/api/town/state', { signal });
}

export async function fetchPublicStores(
  filters?: { q?: string; streetId?: string },
  signal?: AbortSignal,
): Promise<PublicStoreSummary[]> {
  const params = new URLSearchParams();
  if (filters?.q?.trim()) {
    params.set('q', filters.q.trim());
  }
  if (filters?.streetId?.trim()) {
    params.set('streetId', filters.streetId.trim());
  }
  const query = params.toString();
  const url = query ? `/api/stores?${query}` : '/api/stores';

  const data = await apiFetchJson<PublicStoreSummary[] | { stores: PublicStoreSummary[] }>(url, {
    signal,
  });
  return Array.isArray(data) ? data : data.stores;
}

export async function fetchPublicStoreBySlug(
  slug: string,
  signal?: AbortSignal,
): Promise<PublicStoreDetail | null> {
  const response = await fetch(`/api/stores/${encodeURIComponent(slug)}`, {
    credentials: 'include',
    signal,
  });
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    const details = await parseErrorDetails(
      response,
      `Falha ao carregar loja "${slug}" (HTTP ${response.status})`,
    );
    throw new ApiError(details.message, response.status, details);
  }

  const data = (await response.json()) as PublicStoreDetail | { store: PublicStoreDetail };
  return 'store' in data ? data.store : data;
}

// --- Segurança (Bloqueios & Denúncias) ---

function extractBlockedKeys(payload: unknown): string[] {
  if (Array.isArray(payload)) {
    return payload.filter((item): item is string => typeof item === 'string');
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const list = obj.blockedKeys ?? obj.blockedActorKeys ?? obj.blocks;
    if (Array.isArray(list)) {
      return list.filter((item): item is string => typeof item === 'string');
    }
  }
  return [];
}

export async function fetchBlocks(signal?: AbortSignal): Promise<string[]> {
  const data = await apiFetchJson<unknown>('/api/blocks', {
    signal,
  });
  return extractBlockedKeys(data);
}

export async function createBlock(blockedKey: string): Promise<string[]> {
  const data = await apiFetchJson<unknown>('/api/blocks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blockedKey }),
  });
  return extractBlockedKeys(data);
}

export async function deleteBlock(blockedKey: string): Promise<string[]> {
  const data = await apiFetchJson<unknown>('/api/blocks', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blockedKey }),
  });
  return extractBlockedKeys(data);
}

export async function createReport(input: CreateReportInput): Promise<CreateReportResponse> {
  const data = await apiFetchJson<CreateReportResponse | { report: CreateReportResponse }>(
    '/api/reports',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return 'report' in data ? data.report : data;
}

// --- Auth & LGPD ---

export async function fetchAuthMe(signal?: AbortSignal): Promise<AuthUser | null> {
  const data = await apiFetchJson<AuthMeResponse>('/api/auth/me', { signal });
  return data.user ?? null;
}

export async function registerAccount(
  input: RegisterInput,
): Promise<{ user: AuthUser; emailVerificationRequired?: boolean }> {
  return apiFetchJson<{ user: AuthUser; emailVerificationRequired?: boolean }>(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export async function loginAccount(input: LoginInput): Promise<{ user: AuthUser }> {
  return apiFetchJson<{ user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function logoutAccount(): Promise<{ ok: true }> {
  return apiFetchJson<{ ok: true }>('/api/auth/logout', {
    method: 'POST',
  });
}

export async function verifyEmailToken(
  input: VerifyEmailInput,
): Promise<{ ok: true; user?: AuthUser }> {
  return apiFetchJson<{ ok: true; user?: AuthUser }>('/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function forgotPassword(input: ForgotPasswordInput): Promise<{ ok: true }> {
  return apiFetchJson<{ ok: true }>('/api/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function resetPassword(input: ResetPasswordInput): Promise<{ ok: true }> {
  return apiFetchJson<{ ok: true }>('/api/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function exportMyData(): Promise<UserDataExport> {
  return apiFetchJson<UserDataExport>('/api/auth/me/export');
}

export async function deleteMyAccount(): Promise<{ ok: true }> {
  return apiFetchJson<{ ok: true }>('/api/auth/me', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: true }),
  });
}

// --- Founder: Lojas & Upload ---

export async function fetchFounderStores(signal?: AbortSignal): Promise<FounderStoreRecord[]> {
  const data = await apiFetchJson<{ stores: FounderStoreRecord[] }>('/api/founder/stores', {
    signal,
  });
  return data.stores;
}

export async function createFounderStore(
  input: CreateStoreInput,
): Promise<{ store: FounderStoreRecord }> {
  return apiFetchJson<{ store: FounderStoreRecord }>('/api/stores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function updateFounderStore(
  storeId: string,
  input: UpdateStoreInput,
): Promise<{ store: FounderStoreRecord; pendingReview: boolean }> {
  return apiFetchJson<{ store: FounderStoreRecord; pendingReview: boolean }>(
    `/api/stores/${encodeURIComponent(storeId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export async function deactivateFounderStore(storeId: string): Promise<{ ok: true }> {
  return apiFetchJson<{ ok: true }>(`/api/stores/${encodeURIComponent(storeId)}`, {
    method: 'DELETE',
  });
}

export async function uploadStoreLogo(
  storeId: string,
  file: File,
): Promise<{ store: FounderStoreRecord; logoUrl: string; pendingReview: boolean }> {
  const validationError = validateLogoFileClient(file);
  if (validationError) {
    throw new ApiError(validationError, 400);
  }

  const formData = new FormData();
  formData.append('file', file);

  return apiFetchJson<{ store: FounderStoreRecord; logoUrl: string; pendingReview: boolean }>(
    `/api/stores/${encodeURIComponent(storeId)}/logo`,
    {
      method: 'POST',
      body: formData,
    },
  );
}

// --- Interações & Métricas ---

export async function fetchStoreQuestions(
  storeId: string,
  signal?: AbortSignal,
): Promise<PublicStoreQuestion[]> {
  const data = await apiFetchJson<{ questions: PublicStoreQuestion[] }>(
    `/api/stores/${encodeURIComponent(storeId)}/questions`,
    { signal },
  );
  return data.questions;
}

export async function createStoreQuestionOrLead(
  storeId: string,
  input: { kind: QuestionLeadKind; message: string; shareEmail?: boolean },
): Promise<{ ok?: boolean; id?: string }> {
  return apiFetchJson<{ ok?: boolean; id?: string }>(
    `/api/stores/${encodeURIComponent(storeId)}/questions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export async function moderateStoreQuestion(
  questionId: string,
  input: { answer?: string; status?: QuestionLeadStatus; isHidden?: boolean },
): Promise<{ ok?: boolean }> {
  return apiFetchJson<{ ok?: boolean }>(`/api/questions/${encodeURIComponent(questionId)}/answer`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function claimStoreCoupon(storeId: string): Promise<CouponClaimResponse> {
  return apiFetchJson<CouponClaimResponse>(
    `/api/stores/${encodeURIComponent(storeId)}/coupon/claim`,
    {
      method: 'POST',
    },
  );
}

export async function toggleStoreRecommend(
  storeId: string,
): Promise<{ recommended: boolean; recommendationsCount: number }> {
  return apiFetchJson<{ recommended: boolean; recommendationsCount: number }>(
    `/api/stores/${encodeURIComponent(storeId)}/recommend`,
    {
      method: 'POST',
    },
  );
}

export async function toggleStoreFavorite(storeId: string): Promise<{ favorited: boolean }> {
  return apiFetchJson<{ favorited: boolean }>(
    `/api/stores/${encodeURIComponent(storeId)}/favorite`,
    {
      method: 'POST',
    },
  );
}

export async function fetchStoreInteractionState(
  storeId: string,
  signal?: AbortSignal,
): Promise<StoreInteractionState> {
  return apiFetchJson<StoreInteractionState>(
    `/api/stores/${encodeURIComponent(storeId)}/interaction-state`,
    { signal },
  );
}

export async function recordStoreAnalytics(
  storeId: string,
  eventType: AnalyticsEventType,
  actorKey?: string,
): Promise<void> {
  try {
    await fetch(`/api/stores/${encodeURIComponent(storeId)}/analytics`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType, actorKey }),
    });
  } catch {
    // Analytics falham silenciosamente se offline
  }
}

export async function fetchStoreDashboard(
  storeId: string,
  signal?: AbortSignal,
): Promise<StoreDashboardResponse> {
  return apiFetchJson<StoreDashboardResponse>(
    `/api/stores/${encodeURIComponent(storeId)}/dashboard`,
    { signal },
  );
}

// --- Admin ---

export async function fetchAdminStores(signal?: AbortSignal): Promise<AdminStoreReviewItem[]> {
  const data = await apiFetchJson<{ stores: AdminStoreReviewItem[] }>('/api/admin/stores', {
    signal,
  });
  return data.stores;
}

export async function applyAdminStoreAction(
  storeId: string,
  action: AdminStoreAction,
  reason?: string,
): Promise<{ store: FounderStoreRecord }> {
  return apiFetchJson<{ store: FounderStoreRecord }>(
    `/api/admin/stores/${encodeURIComponent(storeId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reason ? { action, reason } : { action }),
    },
  );
}

export async function fetchAdminReports(signal?: AbortSignal): Promise<AdminReportItem[]> {
  const data = await apiFetchJson<{ reports: AdminReportItem[] }>('/api/admin/reports', {
    signal,
  });
  return data.reports;
}

export async function updateAdminReport(
  reportId: string,
  payload:
    | 'hidden'
    | 'dismissed'
    | ({
        status?: 'hidden' | 'dismissed';
        targetActorKey?: string;
      } & Partial<AdminReportActionInput>),
): Promise<{ ok?: boolean }> {
  const body = typeof payload === 'string' ? { status: payload } : payload;
  return apiFetchJson<{ ok?: boolean }>(`/api/admin/reports/${encodeURIComponent(reportId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function adminModerateTarget(input: {
  targetActorKey?: string;
  targetUserId?: string;
  action: ModerationAction;
  reason: string;
  durationMinutes?: number;
}): Promise<{ sanction: ModerationSanctionItem }> {
  return apiFetchJson<{ sanction: ModerationSanctionItem }>('/api/admin/moderate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function fetchAdminUsers(signal?: AbortSignal): Promise<AdminUserSummary[]> {
  const data = await apiFetchJson<{ users: AdminUserSummary[] }>('/api/admin/users', { signal });
  return data.users;
}

export async function updateAdminUser(
  userId: string,
  input: {
    status?: UserStatus;
    maxStoresLimit?: number;
    reason?: string;
    durationMinutes?: number;
    isHost?: boolean;
  },
): Promise<{ ok?: boolean }> {
  return apiFetchJson<{ ok?: boolean }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

// --- Fase 3: Voz & Praça Central ---

export async function fetchVoiceConfig(signal?: AbortSignal): Promise<VoiceConfigResponse> {
  return apiFetchJson<VoiceConfigResponse>('/api/voice/config', { signal });
}

export async function fetchPlazaRequests(
  filters?:
    | string
    | { category?: string; kind?: HelpRequestKind; topic?: CommunityTopic; unanswered?: boolean },
  signal?: AbortSignal,
): Promise<PlazaRequestItem[]> {
  const params = new URLSearchParams();
  if (typeof filters === 'string') {
    if (filters.trim()) {
      params.set('category', filters.trim());
    }
  } else if (filters) {
    if (filters.category?.trim()) params.set('category', filters.category.trim());
    if (filters.kind) params.set('kind', filters.kind);
    if (filters.topic) params.set('topic', filters.topic);
    if (filters.unanswered) params.set('unanswered', 'true');
  }
  const qs = params.toString();
  const query = qs ? `?${qs}` : '';
  const data = await apiFetchJson<{ requests: PlazaRequestItem[] }>(`/api/plaza/requests${query}`, {
    signal,
  });
  return data.requests;
}

export async function markPlazaReplyHelpful(
  requestId: string,
  replyId: string,
): Promise<{ request: PlazaRequestItem }> {
  return apiFetchJson<{ request: PlazaRequestItem }>(
    `/api/plaza/requests/${encodeURIComponent(requestId)}/helpful`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ replyId }),
    },
  );
}

export async function updatePlazaRequestStatus(
  requestId: string,
  status: HelpRequestStatus,
): Promise<{ request: PlazaRequestItem }> {
  return apiFetchJson<{ request: PlazaRequestItem }>(
    `/api/plaza/requests/${encodeURIComponent(requestId)}/status`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    },
  );
}

// --- Plano Comunidade Fase 1: Tópicos & Quem pode me ajudar ---

export interface UserTopicsResponse extends UserTopicsProfile {
  helpfulRepliesCount: number;
}

export async function fetchUserTopics(signal?: AbortSignal): Promise<UserTopicsResponse> {
  return apiFetchJson<UserTopicsResponse>('/api/profile/topics', { signal });
}

export async function updateUserTopics(input: UserTopicsProfile): Promise<UserTopicsResponse> {
  return apiFetchJson<UserTopicsResponse>('/api/profile/topics', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function fetchOnlineHelpers(
  topic?: CommunityTopic,
  signal?: AbortSignal,
): Promise<{ topic: CommunityTopic | null; helpers: OnlineHelperItem[] }> {
  const query = topic ? `?topic=${encodeURIComponent(topic)}` : '';
  return apiFetchJson<{ topic: CommunityTopic | null; helpers: OnlineHelperItem[] }>(
    `/api/community/helpers${query}`,
    { signal },
  );
}

// --- Plano Comunidade Fase 2: Notificações, Preferências & Cancelamento ---

export async function fetchNotifications(
  options?: { limit?: number; unreadOnly?: boolean },
  signal?: AbortSignal,
): Promise<{ notifications: NotificationItem[]; unreadCount: number }> {
  const params = new URLSearchParams();
  if (typeof options?.limit === 'number') {
    params.set('limit', String(options.limit));
  }
  if (options?.unreadOnly) {
    params.set('unreadOnly', 'true');
  }
  const qs = params.toString();
  const url = qs ? `/api/notifications?${qs}` : '/api/notifications';
  return apiFetchJson<{ notifications: NotificationItem[]; unreadCount: number }>(url, { signal });
}

export async function markNotificationRead(
  id: string,
): Promise<{ notification: NotificationItem; unreadCount: number }> {
  return apiFetchJson<{ notification: NotificationItem; unreadCount: number }>(
    `/api/notifications/${encodeURIComponent(id)}/read`,
    { method: 'POST' },
  );
}

export async function markAllNotificationsRead(): Promise<{ unreadCount: number }> {
  return apiFetchJson<{ unreadCount: number }>('/api/notifications/read-all', {
    method: 'POST',
  });
}

export async function fetchNotificationPreferences(
  signal?: AbortSignal,
): Promise<NotificationPreferences> {
  const data = await apiFetchJson<
    { preferences: NotificationPreferences } | NotificationPreferences
  >('/api/notifications/preferences', { signal });
  return 'preferences' in data ? data.preferences : data;
}

export async function updateNotificationPreferences(
  patch: Partial<Omit<NotificationPreferences, 'updatedAt'>>,
): Promise<NotificationPreferences> {
  const data = await apiFetchJson<
    { preferences: NotificationPreferences } | NotificationPreferences
  >('/api/notifications/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return 'preferences' in data ? data.preferences : data;
}

export async function unsubscribeNotifications(
  token: string,
): Promise<{ ok: true; scope: UnsubscribeScope; preferences: NotificationPreferences }> {
  return apiFetchJson<{ ok: true; scope: UnsubscribeScope; preferences: NotificationPreferences }>(
    '/api/notifications/unsubscribe',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    },
  );
}

// --- Plano Comunidade Fase 3: Cidade viva (Livro de visitas & Primeira visita) ---

export async function fetchStoreGuestbook(
  storeId: string,
  options?: { includeHidden?: boolean },
  signal?: AbortSignal,
): Promise<{ entries: StoreGuestbookEntry[]; canModerate: boolean }> {
  const query = options?.includeHidden ? '?includeHidden=true' : '';
  return apiFetchJson<{ entries: StoreGuestbookEntry[]; canModerate: boolean }>(
    `/api/stores/${encodeURIComponent(storeId)}/guestbook${query}`,
    { signal },
  );
}

export async function createStoreGuestbookEntry(
  storeId: string,
  message: string,
): Promise<StoreGuestbookEntry> {
  const data = await apiFetchJson<{ entry: StoreGuestbookEntry }>(
    `/api/stores/${encodeURIComponent(storeId)}/guestbook`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    },
  );
  return data.entry;
}

export async function toggleStoreGuestbookVisibility(
  storeId: string,
  entryId: string,
  isHidden: boolean,
): Promise<StoreGuestbookEntry> {
  const data = await apiFetchJson<{ entry: StoreGuestbookEntry }>(
    `/api/stores/${encodeURIComponent(storeId)}/guestbook/${encodeURIComponent(entryId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isHidden }),
    },
  );
  return data.entry;
}

export async function fetchMatchedPlazaRequests(
  intent?: string,
  limit = 3,
  signal?: AbortSignal,
): Promise<MatchedPlazaRequestsResponse> {
  const params = new URLSearchParams();
  if (intent?.trim()) {
    params.set('intent', intent.trim());
  }
  if (limit > 0) {
    params.set('limit', String(limit));
  }
  const qs = params.toString();
  const url = qs ? `/api/plaza/requests/matched?${qs}` : '/api/plaza/requests/matched';
  return apiFetchJson<MatchedPlazaRequestsResponse>(url, { signal });
}

export type { EmoteKind };

export async function createPlazaRequest(
  input: CreatePlazaRequestInput,
): Promise<{ request: PlazaRequestItem }> {
  return apiFetchJson<{ request: PlazaRequestItem }>('/api/plaza/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function createPlazaReply(
  requestId: string,
  input: CreatePlazaReplyInput,
): Promise<{ reply: PlazaRequestReplyItem }> {
  return apiFetchJson<{ reply: PlazaRequestReplyItem }>(
    `/api/plaza/requests/${encodeURIComponent(requestId)}/replies`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
}

export async function fetchPlazaEvents(signal?: AbortSignal): Promise<PlazaEventItem[]> {
  const data = await apiFetchJson<{ events: PlazaEventItem[] }>('/api/plaza/events', { signal });
  return data.events;
}

export async function createPlazaEvent(
  input: CreatePlazaEventInput,
): Promise<{ event: PlazaEventItem }> {
  return apiFetchJson<{ event: PlazaEventItem }>('/api/plaza/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function deletePlazaEvent(eventId: string): Promise<{ ok: true }> {
  return apiFetchJson<{ ok: true }>(`/api/plaza/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
  });
}

export async function setPlazaEventRsvp(
  eventId: string,
  attending: boolean,
  reminderEnabled?: boolean,
): Promise<PlazaEventItem> {
  const data = await apiFetchJson<{ event: PlazaEventItem }>(
    `/api/plaza/events/${encodeURIComponent(eventId)}/rsvp`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attending,
        ...(reminderEnabled !== undefined ? { reminderEnabled } : {}),
      }),
    },
  );
  return data.event;
}

export function getPlazaEventIcsUrl(eventId: string): string {
  return `/api/plaza/events/${encodeURIComponent(eventId)}/ics`;
}
