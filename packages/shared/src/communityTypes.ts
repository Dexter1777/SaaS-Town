import { COMMUNITY_TOPICS, HELP_REQUEST_KINDS, PRODUCT_STAGES } from './constants.js';
import type { AvatarSkinId, DistrictId, RoomId } from './types.js';

export type CommunityTopic = (typeof COMMUNITY_TOPICS)[number];

export type TopicKind = 'offer' | 'need';

export type HelpRequestKind = (typeof HELP_REQUEST_KINDS)[number];

export type HelpRequestStatus = 'open' | 'resolved';

export type ProductStage = (typeof PRODUCT_STAGES)[number];

export interface UserTopicsProfile {
  offer: CommunityTopic[];
  need: CommunityTopic[];
}

export type UpdateUserTopicsInput = UserTopicsProfile;

export interface OnlineHelperItem {
  actorKey: string;
  userId: string;
  displayName: string;
  skin: AvatarSkinId;
  intentTag: string;
  roomId: RoomId;
  districtId: DistrictId | null;
  x: number;
  y: number;
  offerTopics: CommunityTopic[];
  needTopics: CommunityTopic[];
  helpfulRepliesCount: number;
}

export interface StorePresentationFields {
  productStage?: ProductStage | null;
  whatILearned?: string | null;
  whereImStuck?: string | null;
  partnershipOffer?: string | null;
  partnershipSeek?: string | null;
}

const COMMUNITY_TOPIC_SET: ReadonlySet<string> = new Set(COMMUNITY_TOPICS);
const HELP_REQUEST_KIND_SET: ReadonlySet<string> = new Set(HELP_REQUEST_KINDS);
const PRODUCT_STAGE_SET: ReadonlySet<string> = new Set(PRODUCT_STAGES);

export function isValidCommunityTopic(raw: string): raw is CommunityTopic {
  return COMMUNITY_TOPIC_SET.has(raw);
}

export function isValidHelpRequestKind(raw: string): raw is HelpRequestKind {
  return HELP_REQUEST_KIND_SET.has(raw);
}

export function isValidProductStage(raw: string): raw is ProductStage {
  return PRODUCT_STAGE_SET.has(raw);
}
