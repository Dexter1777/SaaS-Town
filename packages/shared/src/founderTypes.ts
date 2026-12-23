import type { UserRole, UserStatus } from './authTypes.js';
import type { StorePresentationFields } from './communityTypes.js';
import {
  BILLBOARD_NEW_STORE_WEIGHT,
  NEW_STORE_BADGE_DAYS,
  type STORE_PROFILE_TAGS,
} from './constants.js';
import type { FacadeStyle, ReportTargetType } from './types.js';

export type StoreStatus = 'pending' | 'approved' | 'hidden' | 'inactive';

export type StoreProfileTag = (typeof STORE_PROFILE_TAGS)[number];

export interface StorePendingChanges extends StorePresentationFields {
  name?: string;
  logoUrl?: string | null;
  websiteUrl?: string;
  demoUrl?: string | null;
}

export interface CreateStoreInput extends StorePresentationFields {
  name: string;
  slug: string;
  streetId: string;
  lotIndex: number;
  category: string;
  accentColor: string;
  tagline: string;
  description: string;
  highlights?: string[];
  websiteUrl: string;
  demoUrl?: string | null;
  outdoorTagline?: string | null;
  couponCode?: string | null;
  couponDescription?: string | null;
  profileTags?: string[];
  facadeStyle?: FacadeStyle;
}

export type UpdateStoreInput = Partial<Omit<CreateStoreInput, 'slug' | 'streetId' | 'lotIndex'>>;

/**
 * DTO privado do founder (dono da loja) e administração.
 * Nunca deve ser retornado em rotas públicas de listagem ou detalhe de loja.
 */
export interface FounderStoreRecord extends StorePresentationFields {
  id: string;
  ownerId: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  highlights: string[];
  streetId: string;
  streetName: string;
  lotIndex: number | null;
  category: string;
  websiteUrl: string;
  demoUrl: string | null;
  accentColor: string;
  logoUrl: string | null;
  outdoorTagline: string | null;
  profileTags: string[];
  couponCode: string | null;
  couponDescription: string | null;
  status: StoreStatus;
  isDemo: boolean;
  hasInterior: boolean;
  facadeStyle?: FacadeStyle;
  pendingChanges: StorePendingChanges | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type QuestionLeadKind = 'question' | 'lead';

export type QuestionLeadStatus = 'open' | 'answered' | 'handled';

/**
 * Pergunta pública respondida exibida na vitrine da loja.
 * Estritamente perguntas respondidas — nunca inclui leads nem e-mails.
 */
export interface PublicStoreQuestion {
  id: string;
  storeId: string;
  authorName: string;
  message: string;
  answer: string;
  createdAt: string;
  answeredAt: string;
}

export interface FounderInboxItem {
  id: string;
  storeId: string;
  kind: QuestionLeadKind;
  authorName: string;
  message: string;
  shareEmail: boolean;
  contactEmail: string | null;
  answer: string | null;
  status: QuestionLeadStatus;
  isHidden: boolean;
  createdAt: string;
  answeredAt: string | null;
}

export type AnalyticsEventType =
  'visit' | 'outdoor_click' | 'demo_click' | 'website_click' | 'coupon_claim';

export type DashboardPeriod = '7d' | '30d' | 'total';

export interface DashboardMetricsBucket {
  visits: number;
  outdoorClicks: number;
  demoClicks: number;
  websiteClicks: number;
  couponClaims: number;
  recommendations: number;
  leads: number;
  visitToLeadRate: number;
}

export interface StoreDashboardResponse {
  store: FounderStoreRecord;
  periods: Record<DashboardPeriod, DashboardMetricsBucket>;
  inbox: FounderInboxItem[];
}

export interface CouponClaimResponse {
  storeId: string;
  couponCode: string;
  couponDescription: string | null;
  claimedAt: string;
  alreadyClaimed: boolean;
}

export interface StoreInteractionState {
  recommended: boolean;
  favorited: boolean;
  recommendationsCount: number;
  hasClaimedCoupon: boolean;
}

export type AdminStoreAction =
  'approve' | 'reject' | 'reject_pending_changes' | 'hide' | 'deactivate';

export type AdminReportAction = 'hide' | 'dismiss' | 'kick' | 'suspend';

export interface AdminReportActionInput {
  action: AdminReportAction;
  reason?: string;
  durationMinutes?: number;
}

export type AdminStoreReviewItem = FounderStoreRecord & {
  ownerEmail: string;
  ownerDisplayName: string;
};

export interface AdminReportItem {
  id: string;
  reporterKey: string;
  targetType: ReportTargetType;
  targetId: string;
  targetActorKey?: string | null;
  contextSnapshot: string;
  reason: string;
  status: 'open' | 'hidden' | 'dismissed';
  resolutionAction?: AdminReportAction | null;
  createdAt: string;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  isHost?: boolean;
  storeCount: number;
  createdAt: string;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Retorna verdadeiro se a loja foi aprovada dentro da janela do selo "Nova" (7 dias).
 */
export function isStoreRecentlyApproved(
  approvedAt: string | null,
  now: Date = new Date(),
): boolean {
  if (!approvedAt) {
    return false;
  }
  const approvedMs = Date.parse(approvedAt);
  if (Number.isNaN(approvedMs)) {
    return false;
  }
  const diffMs = now.getTime() - approvedMs;
  return diffMs >= 0 && diffMs <= NEW_STORE_BADGE_DAYS * MS_PER_DAY;
}

/**
 * Calcula a taxa visita -> lead em porcentagem (0..100) com 1 casa decimal.
 * Retorna 0 quando não há visitas válidas.
 */
export function computeVisitToLeadRate(visits: number, leads: number): number {
  if (!Number.isFinite(visits) || !Number.isFinite(leads) || visits <= 0 || leads <= 0) {
    return 0;
  }
  const rawPercentage = (leads / visits) * 100;
  const clamped = Math.min(100, Math.max(0, rawPercentage));
  return Math.round(clamped * 10) / 10;
}

/**
 * Calcula o peso de exibição de uma loja nos outdoors rotativos.
 * Lojas novas recebem peso 3; demais recebem de 1 a 2 conforme recomendações verificadas.
 */
export function computeBillboardWeight(isNew: boolean, verifiedRecommendations: number): number {
  if (isNew) {
    return BILLBOARD_NEW_STORE_WEIGHT;
  }
  const safeCount = Number.isFinite(verifiedRecommendations)
    ? Math.max(0, verifiedRecommendations)
    : 0;
  return 1 + Math.min(safeCount / 10, 1);
}
