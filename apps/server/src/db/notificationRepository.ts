import { randomUUID } from 'node:crypto';
import {
  type CommunityTopic,
  DEFAULT_NOTIFICATION_PREFERENCES,
  isValidCommunityTopic,
  isValidNotificationKind,
  NOTIFICATIONS_MAX_LIMIT,
  type NotificationItem,
  type NotificationKind,
  type NotificationPreferences,
  type UnsubscribeScope,
} from '@saas-town/shared';
import { and, desc, eq, gte, isNull, ne, sql } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import {
  emailDispatchLog,
  notificationPreferences,
  notifications,
  users,
  userTopics,
} from './schema.js';

export interface CreateNotificationInput {
  userId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  referenceType: NotificationItem['referenceType'];
  referenceId: string;
  storeSlug?: string | null;
  topic?: CommunityTopic | null;
}

export interface ListNotificationsOptions {
  limit?: number;
  unreadOnly?: boolean;
}

export interface NotificationPreferencePatch {
  emailPlazaReply?: boolean;
  emailStoreQuestion?: boolean;
  emailStoreQuestionAnswer?: boolean;
  emailTopicDigest?: boolean;
  emailWeeklyDigest?: boolean;
  emailEventReminder?: boolean;
}

export interface PendingTopicNotificationRow extends NotificationItem {
  userId: string;
}

export interface NotificationRecipient {
  userId: string;
  email: string;
  displayName: string;
}

export interface NotificationRepository {
  createNotification(input: CreateNotificationInput): Promise<NotificationItem>;
  listNotifications(
    userId: string,
    options?: ListNotificationsOptions,
  ): Promise<NotificationItem[]>;
  countUnread(userId: string): Promise<number>;
  markAsRead(userId: string, notificationId: string): Promise<NotificationItem | null>;
  markAllAsRead(userId: string): Promise<number>;
  getPreferences(userId: string): Promise<NotificationPreferences>;
  upsertPreferences(
    userId: string,
    patch: NotificationPreferencePatch,
  ): Promise<NotificationPreferences>;
  applyUnsubscribeScope(userId: string, scope: UnsubscribeScope): Promise<NotificationPreferences>;
  claimEmailDispatch(
    idempotencyKey: string,
    userId: string,
    jobKind: string,
    periodKey: string,
  ): Promise<boolean>;
  releaseEmailDispatch(idempotencyKey: string): Promise<void>;
  listUsersOfferingTopic(
    topic: CommunityTopic,
    excludeUserId: string,
  ): Promise<NotificationRecipient[]>;
  listPendingTopicNotificationsSince(sinceIso: string): Promise<PendingTopicNotificationRow[]>;
  listUsersOptedIntoWeeklyDigest(): Promise<NotificationRecipient[]>;
}

function toNotificationItem(row: typeof notifications.$inferSelect): NotificationItem {
  const kind: NotificationKind = isValidNotificationKind(row.kind) ? row.kind : 'plaza_reply';
  const referenceType: NotificationItem['referenceType'] =
    row.referenceType === 'store_question' ||
    row.referenceType === 'store' ||
    row.referenceType === 'plaza_event'
      ? row.referenceType
      : 'plaza_request';
  return {
    id: row.id,
    kind,
    title: row.title,
    body: row.body,
    referenceType,
    referenceId: row.referenceId,
    storeSlug: row.storeSlug ?? null,
    topic: row.topic && isValidCommunityTopic(row.topic) ? row.topic : null,
    readAt: row.readAt ?? null,
    createdAt: row.createdAt,
  };
}

function toPreferences(
  row: typeof notificationPreferences.$inferSelect | undefined,
): NotificationPreferences {
  if (!row) {
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      updatedAt: new Date(0).toISOString(),
    };
  }
  return {
    emailPlazaReply: row.emailPlazaReply,
    emailStoreQuestion: row.emailStoreQuestion,
    emailStoreQuestionAnswer: row.emailStoreQuestionAnswer,
    emailTopicDigest: row.emailTopicDigest,
    emailWeeklyDigest: row.emailWeeklyDigest,
    emailEventReminder: row.emailEventReminder,
    updatedAt: row.updatedAt,
  };
}

export function createSqliteNotificationRepository(db: AppDatabase): NotificationRepository {
  const getPreferencesSync = (userId: string): NotificationPreferences => {
    const row = db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .get();
    return toPreferences(row);
  };

  const upsertPreferencesSync = (
    userId: string,
    patch: NotificationPreferencePatch,
  ): NotificationPreferences => {
    const current = getPreferencesSync(userId);
    const updatedAt = new Date().toISOString();
    const next = {
      userId,
      emailPlazaReply: patch.emailPlazaReply ?? current.emailPlazaReply,
      emailStoreQuestion: patch.emailStoreQuestion ?? current.emailStoreQuestion,
      emailStoreQuestionAnswer: patch.emailStoreQuestionAnswer ?? current.emailStoreQuestionAnswer,
      emailTopicDigest: patch.emailTopicDigest ?? current.emailTopicDigest,
      emailWeeklyDigest: patch.emailWeeklyDigest ?? current.emailWeeklyDigest,
      emailEventReminder: patch.emailEventReminder ?? current.emailEventReminder,
      updatedAt,
    };

    db.insert(notificationPreferences)
      .values(next)
      .onConflictDoUpdate({
        target: notificationPreferences.userId,
        set: {
          emailPlazaReply: next.emailPlazaReply,
          emailStoreQuestion: next.emailStoreQuestion,
          emailStoreQuestionAnswer: next.emailStoreQuestionAnswer,
          emailTopicDigest: next.emailTopicDigest,
          emailWeeklyDigest: next.emailWeeklyDigest,
          emailEventReminder: next.emailEventReminder,
          updatedAt: next.updatedAt,
        },
      })
      .run();

    return {
      emailPlazaReply: next.emailPlazaReply,
      emailStoreQuestion: next.emailStoreQuestion,
      emailStoreQuestionAnswer: next.emailStoreQuestionAnswer,
      emailTopicDigest: next.emailTopicDigest,
      emailWeeklyDigest: next.emailWeeklyDigest,
      emailEventReminder: next.emailEventReminder,
      updatedAt: next.updatedAt,
    };
  };

  return {
    async createNotification(input) {
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      db.insert(notifications)
        .values({
          id,
          userId: input.userId,
          kind: input.kind,
          title: input.title.trim(),
          body: input.body.trim(),
          referenceType: input.referenceType,
          referenceId: input.referenceId,
          storeSlug: input.storeSlug ?? null,
          topic: input.topic ?? null,
          readAt: null,
          createdAt,
        })
        .run();

      const inserted = db.select().from(notifications).where(eq(notifications.id, id)).get();
      if (!inserted) {
        throw new Error('Failed to create notification');
      }
      return toNotificationItem(inserted);
    },

    async listNotifications(userId, options = {}) {
      const limit = Math.max(1, Math.min(NOTIFICATIONS_MAX_LIMIT, options.limit ?? 30));
      const whereClause = options.unreadOnly
        ? and(eq(notifications.userId, userId), isNull(notifications.readAt))
        : eq(notifications.userId, userId);

      const rows = db
        .select()
        .from(notifications)
        .where(whereClause)
        .orderBy(desc(notifications.createdAt))
        .limit(limit)
        .all();

      return rows.map(toNotificationItem);
    },

    async countUnread(userId) {
      const row = db
        .select({ total: sql<number>`count(*)` })
        .from(notifications)
        .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
        .get();
      return Number(row?.total ?? 0);
    },

    async markAsRead(userId, notificationId) {
      const existing = db
        .select()
        .from(notifications)
        .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
        .get();
      if (!existing) {
        return null;
      }

      if (!existing.readAt) {
        db.update(notifications)
          .set({ readAt: new Date().toISOString() })
          .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
          .run();
      }

      const updated = db
        .select()
        .from(notifications)
        .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
        .get();
      return updated ? toNotificationItem(updated) : null;
    },

    async markAllAsRead(userId) {
      const result = db
        .update(notifications)
        .set({ readAt: new Date().toISOString() })
        .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
        .run();
      return result.changes;
    },

    async getPreferences(userId) {
      return getPreferencesSync(userId);
    },

    async upsertPreferences(userId, patch) {
      return upsertPreferencesSync(userId, patch);
    },

    async applyUnsubscribeScope(userId, scope) {
      switch (scope) {
        case 'plaza_reply':
          return upsertPreferencesSync(userId, { emailPlazaReply: false });
        case 'store_question':
          return upsertPreferencesSync(userId, { emailStoreQuestion: false });
        case 'store_question_answer':
          return upsertPreferencesSync(userId, { emailStoreQuestionAnswer: false });
        case 'topic_request':
          return upsertPreferencesSync(userId, { emailTopicDigest: false });
        case 'weekly_digest':
          return upsertPreferencesSync(userId, { emailWeeklyDigest: false });
        case 'event_reminder':
          return upsertPreferencesSync(userId, { emailEventReminder: false });
        case 'all':
          return upsertPreferencesSync(userId, {
            emailPlazaReply: false,
            emailStoreQuestion: false,
            emailStoreQuestionAnswer: false,
            emailTopicDigest: false,
            emailWeeklyDigest: false,
            emailEventReminder: false,
          });
      }
    },

    async claimEmailDispatch(idempotencyKey, userId, jobKind, periodKey) {
      const result = db
        .insert(emailDispatchLog)
        .values({
          idempotencyKey,
          userId,
          jobKind,
          periodKey,
          sentAt: new Date().toISOString(),
        })
        .onConflictDoNothing()
        .run();
      return result.changes === 1;
    },

    async releaseEmailDispatch(idempotencyKey) {
      db.delete(emailDispatchLog).where(eq(emailDispatchLog.idempotencyKey, idempotencyKey)).run();
    },

    async listUsersOfferingTopic(topic, excludeUserId) {
      const rows = db
        .select({
          userId: users.id,
          email: users.email,
          displayName: users.displayName,
        })
        .from(userTopics)
        .innerJoin(users, eq(users.id, userTopics.userId))
        .where(
          and(
            eq(userTopics.kind, 'offer'),
            eq(userTopics.topic, topic),
            ne(userTopics.userId, excludeUserId),
            eq(users.status, 'active'),
          ),
        )
        .all();

      return rows;
    },

    async listPendingTopicNotificationsSince(sinceIso) {
      const rows = db
        .select()
        .from(notifications)
        .where(and(eq(notifications.kind, 'topic_request'), gte(notifications.createdAt, sinceIso)))
        .orderBy(desc(notifications.createdAt))
        .all();

      return rows.map((row) => ({
        ...toNotificationItem(row),
        userId: row.userId,
      }));
    },

    async listUsersOptedIntoWeeklyDigest() {
      const rows = db
        .select({
          userId: users.id,
          email: users.email,
          displayName: users.displayName,
        })
        .from(notificationPreferences)
        .innerJoin(users, eq(users.id, notificationPreferences.userId))
        .where(and(eq(notificationPreferences.emailWeeklyDigest, true), eq(users.status, 'active')))
        .all();

      return rows;
    },
  };
}
