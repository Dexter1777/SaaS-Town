import type { CommunityTopic } from './communityTypes.js';

export const NOTIFICATION_KINDS = [
  'plaza_reply',
  'store_question',
  'store_question_answer',
  'topic_request',
  'event_reminder',
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  plaza_reply: 'Respostas no Mural de Ajuda',
  store_question: 'Perguntas na sua loja',
  store_question_answer: 'Respostas às suas perguntas em lojas',
  topic_request: 'Resumo diário de pedidos nos seus temas',
  event_reminder: 'Lembrete de encontro',
};

export const UNSUBSCRIBE_SCOPES = [...NOTIFICATION_KINDS, 'weekly_digest', 'all'] as const;

export type UnsubscribeScope = (typeof UNSUBSCRIBE_SCOPES)[number];

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  referenceType: 'plaza_request' | 'store_question' | 'store' | 'plaza_event';
  referenceId: string;
  storeSlug: string | null;
  topic: CommunityTopic | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferences {
  emailPlazaReply: boolean;
  emailStoreQuestion: boolean;
  emailStoreQuestionAnswer: boolean;
  emailTopicDigest: boolean;
  emailWeeklyDigest: boolean;
  emailEventReminder: boolean;
  updatedAt: string;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: Omit<NotificationPreferences, 'updatedAt'> = {
  emailPlazaReply: true,
  emailStoreQuestion: true,
  emailStoreQuestionAnswer: true,
  emailTopicDigest: true,
  emailWeeklyDigest: false,
  emailEventReminder: true,
};

const NOTIFICATION_KIND_SET: ReadonlySet<string> = new Set(NOTIFICATION_KINDS);
const UNSUBSCRIBE_SCOPE_SET: ReadonlySet<string> = new Set(UNSUBSCRIBE_SCOPES);

export function isValidNotificationKind(raw: string): raw is NotificationKind {
  return NOTIFICATION_KIND_SET.has(raw);
}

export function isValidUnsubscribeScope(raw: string): raw is UnsubscribeScope {
  return UNSUBSCRIBE_SCOPE_SET.has(raw);
}
