import type { CommunityTopic } from './communityTypes.js';
import type { FounderStoreRecord, QuestionLeadKind, QuestionLeadStatus } from './founderTypes.js';
import type { NotificationItem, NotificationPreferences } from './notificationTypes.js';
import type { AvatarSkinId, ReportTargetType } from './types.js';

export type UserRole = 'member' | 'admin';

export type UserStatus = 'active' | 'suspended';

export type ConsentType = 'terms' | 'privacy' | 'lead_email_share';

export interface AuthUser {
  id: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  skin: AvatarSkinId;
  intentTag: string;
  createdAt: string;
  offerTopics?: CommunityTopic[];
  needTopics?: CommunityTopic[];
  helpfulRepliesCount?: number;
  isHost?: boolean;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  skin?: AvatarSkinId;
  intentTag?: string;
  acceptedTerms: boolean;
  acceptedPrivacy: boolean;
  policyVersion?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface VerifyEmailInput {
  token: string;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetPasswordInput {
  token: string;
  newPassword: string;
}

export interface AuthMeResponse {
  user: AuthUser | null;
}

export interface UserConsentRecord {
  type: ConsentType;
  version: string;
  acceptedAt: string;
}

export interface UserDataExportQuestionLead {
  id: string;
  storeId: string;
  kind: QuestionLeadKind;
  message: string;
  shareEmail: boolean;
  contactEmail: string | null;
  answer: string | null;
  status: QuestionLeadStatus;
  createdAt: string;
  answeredAt: string | null;
}

export interface UserDataExportStoreLink {
  storeId: string;
  createdAt: string;
}

export interface UserDataExportCouponClaim {
  storeId: string;
  couponCode: string | null;
  claimedAt: string;
}

export interface UserDataExportBlock {
  blockedActorKey: string;
  createdAt: string;
}

export interface UserDataExportReport {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  status: 'open' | 'hidden' | 'dismissed';
  createdAt: string;
}

export interface UserDataExport {
  exportedAt: string;
  policyVersion: string;
  user: AuthUser;
  consents: UserConsentRecord[];
  stores: FounderStoreRecord[];
  questionsAndLeads: UserDataExportQuestionLead[];
  recommendations: UserDataExportStoreLink[];
  favorites: UserDataExportStoreLink[];
  couponClaims: UserDataExportCouponClaim[];
  blocks: UserDataExportBlock[];
  reports: UserDataExportReport[];
  notificationPreferences?: NotificationPreferences;
  notifications?: NotificationItem[];
  guestbookEntries?: Array<{
    id: string;
    storeId: string;
    message: string;
    isHidden: boolean;
    createdAt: string;
  }>;
  eventRsvps?: Array<{
    eventId: string;
    eventTitle: string | null;
    reminderEnabled: boolean;
    createdAt: string;
  }>;
}

export type LgpdExportPayload = UserDataExport;
