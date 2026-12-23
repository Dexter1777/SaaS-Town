import { randomUUID } from 'node:crypto';
import {
  type AdminUserSummary,
  type AuthUser,
  type AvatarSkinId,
  CONSENT_POLICY_VERSION,
  type ConsentType,
  DEFAULT_NOTIFICATION_PREFERENCES,
  type FounderStoreRecord,
  isValidCommunityTopic,
  isValidNotificationKind,
  type NotificationItem,
  type NotificationKind,
  type QuestionLeadKind,
  type QuestionLeadStatus,
  type ReportTargetType,
  type UserDataExport,
  type UserRole,
  type UserStatus,
  type UserTopicsProfile,
} from '@saas-town/shared';
import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import {
  consents,
  couponClaims,
  emailDispatchLog,
  emailTokens,
  notificationPreferences,
  notifications,
  plazaEventRsvps,
  plazaEvents,
  plazaRequestReplies,
  plazaRequests,
  reports,
  saasStores,
  sessions,
  storeFavorites,
  storeGuestbookEntries,
  storeQuestionsLeads,
  storeRecommendations,
  userBlocks,
  users,
  userTopics,
} from './schema.js';

export type EmailTokenPurpose = 'verify_email' | 'reset_password';

export interface InternalUserRecord {
  id: string;
  email: string;
  emailVerifiedAt: string | null;
  passwordHash: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  isHost: boolean;
  maxStoresLimit: number;
  skin: AvatarSkinId;
  intentTag: string;
  createdAt: string;
}

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  displayName: string;
  role?: UserRole;
  skin?: AvatarSkinId;
  intentTag?: string;
  emailVerifiedAt?: string | null;
}

export interface SessionWithUser {
  sessionId: string;
  user: AuthUser;
  expiresAt: string;
}

export interface EmailTokenRecord {
  id: string;
  userId: string;
  purpose: EmailTokenPurpose;
  expiresAt: string;
  usedAt: string | null;
}

export interface AuthRepository {
  createUser(input: CreateUserInput): Promise<InternalUserRecord>;
  findUserByEmail(email: string): Promise<InternalUserRecord | null>;
  findUserById(userId: string): Promise<InternalUserRecord | null>;
  promoteUserToVerifiedAdmin(userId: string): Promise<void>;
  markEmailVerified(userId: string): Promise<AuthUser | null>;
  updatePassword(userId: string, passwordHash: string): Promise<void>;
  createSession(userId: string, tokenHash: string, expiresAt: string): Promise<string>;
  findValidSessionByTokenHash(tokenHash: string): Promise<SessionWithUser | null>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;
  revokeAllUserSessions(userId: string): Promise<void>;
  createEmailToken(
    userId: string,
    purpose: EmailTokenPurpose,
    tokenHash: string,
    expiresAt: string,
  ): Promise<string>;
  findValidEmailToken(
    tokenHash: string,
    purpose: EmailTokenPurpose,
  ): Promise<EmailTokenRecord | null>;
  markEmailTokenUsed(tokenId: string): Promise<void>;
  recordConsent(userId: string, type: ConsentType, version?: string): Promise<void>;
  listAdminUsers(): Promise<AdminUserSummary[]>;
  updateAdminUser(
    userId: string,
    patch: { status?: UserStatus; maxStoresLimit?: number; isHost?: boolean },
  ): Promise<AdminUserSummary | null>;
  exportUserData(
    userId: string,
    ownedStores: FounderStoreRecord[],
  ): Promise<(UserDataExport & { topics?: UserTopicsProfile }) | null>;
  deleteUserAccount(userId: string): Promise<{
    deactivatedStoreSlugs: Array<{ slug: string; streetId: string; lotIndex: number | null }>;
  }>;
}

export function toAuthUser(
  row: InternalUserRecord,
  community?: {
    offerTopics: UserTopicsProfile['offer'];
    needTopics: UserTopicsProfile['need'];
    helpfulRepliesCount: number;
  },
): AuthUser {
  return {
    id: row.id,
    email: row.email,
    emailVerified: Boolean(row.emailVerifiedAt),
    displayName: row.displayName,
    role: row.role,
    status: row.status,
    isHost: row.isHost,
    skin: row.skin,
    intentTag: row.intentTag,
    createdAt: row.createdAt,
    ...(community
      ? {
          offerTopics: community.offerTopics,
          needTopics: community.needTopics,
          helpfulRepliesCount: community.helpfulRepliesCount,
        }
      : {}),
  };
}

function mapUserRow(row: typeof users.$inferSelect): InternalUserRecord {
  return {
    id: row.id,
    email: row.email,
    emailVerifiedAt: row.emailVerifiedAt,
    passwordHash: row.passwordHash,
    displayName: row.displayName,
    role: (row.role === 'admin' ? 'admin' : 'member') as UserRole,
    status: (row.status === 'suspended' ? 'suspended' : 'active') as UserStatus,
    isHost: Boolean(row.isHost),
    maxStoresLimit: row.maxStoresLimit,
    skin: row.skin as AvatarSkinId,
    intentTag: row.intentTag,
    createdAt: row.createdAt,
  };
}

export function createSqliteAuthRepository(db: AppDatabase): AuthRepository {
  const readUserCommunitySync = (
    userId: string,
  ): {
    offerTopics: UserTopicsProfile['offer'];
    needTopics: UserTopicsProfile['need'];
    helpfulRepliesCount: number;
  } => {
    const topicRows = db
      .select({
        topic: userTopics.topic,
        kind: userTopics.kind,
      })
      .from(userTopics)
      .where(eq(userTopics.userId, userId))
      .orderBy(asc(userTopics.createdAt), asc(userTopics.topic))
      .all();

    const offerTopics: UserTopicsProfile['offer'] = [];
    const needTopics: UserTopicsProfile['need'] = [];
    for (const row of topicRows) {
      if (!isValidCommunityTopic(row.topic)) {
        continue;
      }
      if (row.kind === 'offer') {
        offerTopics.push(row.topic);
      } else if (row.kind === 'need') {
        needTopics.push(row.topic);
      }
    }

    const helpfulRow = db
      .select({ total: sql<number>`count(*)` })
      .from(plazaRequestReplies)
      .innerJoin(plazaRequests, eq(plazaRequests.id, plazaRequestReplies.requestId))
      .where(
        and(
          eq(plazaRequestReplies.authorId, userId),
          eq(plazaRequestReplies.isHelpful, true),
          eq(plazaRequestReplies.isHidden, false),
          eq(plazaRequests.isHidden, false),
          ne(plazaRequestReplies.authorId, plazaRequests.authorId),
        ),
      )
      .get();

    return {
      offerTopics,
      needTopics,
      helpfulRepliesCount: Number(helpfulRow?.total ?? 0),
    };
  };

  return {
    async createUser(input) {
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      const email = input.email.trim().toLowerCase();

      db.insert(users)
        .values({
          id,
          email,
          emailVerifiedAt: input.emailVerifiedAt ?? null,
          passwordHash: input.passwordHash,
          displayName: input.displayName.trim(),
          role: input.role ?? 'member',
          status: 'active',
          maxStoresLimit: 2,
          skin: input.skin ?? 'indigo',
          intentTag: input.intentTag?.trim() || 'Visitante',
          createdAt,
        })
        .run();

      const row = db.select().from(users).where(eq(users.id, id)).get();
      if (!row) {
        throw new Error('Failed to load created user');
      }
      return mapUserRow(row);
    },

    async findUserByEmail(email) {
      const normalized = email.trim().toLowerCase();
      if (!normalized) {
        return null;
      }
      const row = db.select().from(users).where(sql`lower(${users.email}) = ${normalized}`).get();
      return row ? mapUserRow(row) : null;
    },

    async findUserById(userId) {
      const row = db.select().from(users).where(eq(users.id, userId)).get();
      return row ? mapUserRow(row) : null;
    },

    async promoteUserToVerifiedAdmin(userId) {
      db.update(users)
        .set({
          role: 'admin',
          emailVerifiedAt: new Date().toISOString(),
        })
        .where(eq(users.id, userId))
        .run();
    },

    async markEmailVerified(userId) {
      const now = new Date().toISOString();
      db.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, userId)).run();
      const row = db.select().from(users).where(eq(users.id, userId)).get();
      return row ? toAuthUser(mapUserRow(row), readUserCommunitySync(userId)) : null;
    },

    async updatePassword(userId, passwordHash) {
      db.update(users).set({ passwordHash }).where(eq(users.id, userId)).run();
    },

    async createSession(userId, tokenHash, expiresAt) {
      const id = randomUUID();
      db.insert(sessions)
        .values({
          id,
          userId,
          tokenHash,
          expiresAt,
          createdAt: new Date().toISOString(),
        })
        .run();
      return id;
    },

    async findValidSessionByTokenHash(tokenHash) {
      const session = db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).get();
      if (!session) {
        return null;
      }

      if (Date.parse(session.expiresAt) <= Date.now()) {
        db.delete(sessions).where(eq(sessions.id, session.id)).run();
        return null;
      }

      const userRow = db.select().from(users).where(eq(users.id, session.userId)).get();
      if (!userRow) {
        db.delete(sessions).where(eq(sessions.id, session.id)).run();
        return null;
      }

      return {
        sessionId: session.id,
        user: toAuthUser(mapUserRow(userRow), readUserCommunitySync(userRow.id)),
        expiresAt: session.expiresAt,
      };
    },

    async deleteSessionByTokenHash(tokenHash) {
      db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)).run();
    },

    async revokeAllUserSessions(userId) {
      db.delete(sessions).where(eq(sessions.userId, userId)).run();
    },

    async createEmailToken(userId, purpose, tokenHash, expiresAt) {
      const id = randomUUID();
      db.insert(emailTokens)
        .values({
          id,
          userId,
          purpose,
          tokenHash,
          expiresAt,
          usedAt: null,
          createdAt: new Date().toISOString(),
        })
        .run();
      return id;
    },

    async findValidEmailToken(tokenHash, purpose) {
      const row = db
        .select()
        .from(emailTokens)
        .where(
          and(
            eq(emailTokens.tokenHash, tokenHash),
            eq(emailTokens.purpose, purpose),
            isNull(emailTokens.usedAt),
          ),
        )
        .get();

      if (!row) {
        return null;
      }
      if (Date.parse(row.expiresAt) <= Date.now()) {
        return null;
      }

      return {
        id: row.id,
        userId: row.userId,
        purpose: row.purpose as EmailTokenPurpose,
        expiresAt: row.expiresAt,
        usedAt: row.usedAt,
      };
    },

    async markEmailTokenUsed(tokenId) {
      db.update(emailTokens)
        .set({ usedAt: new Date().toISOString() })
        .where(eq(emailTokens.id, tokenId))
        .run();
    },

    async recordConsent(userId, type, version = CONSENT_POLICY_VERSION) {
      db.insert(consents)
        .values({
          id: randomUUID(),
          userId,
          type,
          version,
          acceptedAt: new Date().toISOString(),
        })
        .run();
    },

    async listAdminUsers() {
      const allUsers = db.select().from(users).orderBy(desc(users.createdAt)).all();
      const storeCountsRows = db
        .select({
          ownerId: saasStores.ownerId,
          total: sql<number>`count(*)`,
        })
        .from(saasStores)
        .where(ne(saasStores.status, 'inactive'))
        .groupBy(saasStores.ownerId)
        .all();

      const countsByOwner = new Map<string, number>();
      for (const row of storeCountsRows) {
        if (row.ownerId) {
          countsByOwner.set(row.ownerId, Number(row.total));
        }
      }

      return allUsers.map((row) => ({
        id: row.id,
        email: row.email,
        displayName: row.displayName,
        role: (row.role === 'admin' ? 'admin' : 'member') as UserRole,
        status: (row.status === 'suspended' ? 'suspended' : 'active') as UserStatus,
        emailVerified: Boolean(row.emailVerifiedAt),
        isHost: Boolean(row.isHost),
        storeCount: countsByOwner.get(row.id) ?? 0,
        createdAt: row.createdAt,
      }));
    },

    async updateAdminUser(userId, patch) {
      const existing = db.select().from(users).where(eq(users.id, userId)).get();
      if (!existing) {
        return null;
      }

      const updateValues: Partial<typeof users.$inferInsert> = {};
      if (patch.status !== undefined) {
        updateValues.status = patch.status;
      }
      if (patch.maxStoresLimit !== undefined) {
        updateValues.maxStoresLimit = patch.maxStoresLimit;
      }
      if (patch.isHost !== undefined) {
        updateValues.isHost = patch.isHost;
      }

      if (Object.keys(updateValues).length > 0) {
        db.update(users).set(updateValues).where(eq(users.id, userId)).run();
      }

      if (patch.status === 'suspended') {
        db.delete(sessions).where(eq(sessions.userId, userId)).run();
      }

      const updated = db.select().from(users).where(eq(users.id, userId)).get();
      if (!updated) {
        return null;
      }

      const countRow = db
        .select({ total: sql<number>`count(*)` })
        .from(saasStores)
        .where(and(eq(saasStores.ownerId, userId), ne(saasStores.status, 'inactive')))
        .get();

      return {
        id: updated.id,
        email: updated.email,
        displayName: updated.displayName,
        role: (updated.role === 'admin' ? 'admin' : 'member') as UserRole,
        status: (updated.status === 'suspended' ? 'suspended' : 'active') as UserStatus,
        emailVerified: Boolean(updated.emailVerifiedAt),
        isHost: Boolean(updated.isHost),
        storeCount: Number(countRow?.total ?? 0),
        createdAt: updated.createdAt,
      };
    },

    async exportUserData(userId, ownedStores) {
      const userRow = db.select().from(users).where(eq(users.id, userId)).get();
      if (!userRow) {
        return null;
      }

      const consentRows = db
        .select()
        .from(consents)
        .where(eq(consents.userId, userId))
        .orderBy(asc(consents.acceptedAt))
        .all();

      const qlRows = db
        .select()
        .from(storeQuestionsLeads)
        .where(eq(storeQuestionsLeads.authorId, userId))
        .orderBy(asc(storeQuestionsLeads.createdAt))
        .all();

      const recRows = db
        .select()
        .from(storeRecommendations)
        .where(eq(storeRecommendations.userId, userId))
        .orderBy(asc(storeRecommendations.createdAt))
        .all();

      const favRows = db
        .select()
        .from(storeFavorites)
        .where(eq(storeFavorites.userId, userId))
        .orderBy(asc(storeFavorites.createdAt))
        .all();

      const claimRows = db
        .select({
          storeId: couponClaims.storeId,
          claimedAt: couponClaims.claimedAt,
          couponCode: saasStores.couponCode,
        })
        .from(couponClaims)
        .leftJoin(saasStores, eq(couponClaims.storeId, saasStores.id))
        .where(eq(couponClaims.userId, userId))
        .orderBy(asc(couponClaims.claimedAt))
        .all();

      const blockRows = db
        .select()
        .from(userBlocks)
        .where(eq(userBlocks.blockerKey, userId))
        .orderBy(asc(userBlocks.createdAt))
        .all();

      const reportRows = db
        .select()
        .from(reports)
        .where(eq(reports.reporterKey, userId))
        .orderBy(asc(reports.createdAt))
        .all();

      const community = readUserCommunitySync(userId);
      const prefsRow = db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, userId))
        .get();
      const notifRows = db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt))
        .all();
      const guestbookRows = db
        .select()
        .from(storeGuestbookEntries)
        .where(eq(storeGuestbookEntries.authorId, userId))
        .orderBy(desc(storeGuestbookEntries.createdAt))
        .all();
      const rsvpRows = db
        .select({
          eventId: plazaEventRsvps.eventId,
          eventTitle: plazaEvents.title,
          reminderEnabled: plazaEventRsvps.reminderEnabled,
          createdAt: plazaEventRsvps.createdAt,
        })
        .from(plazaEventRsvps)
        .leftJoin(plazaEvents, eq(plazaEvents.id, plazaEventRsvps.eventId))
        .where(eq(plazaEventRsvps.userId, userId))
        .orderBy(desc(plazaEventRsvps.createdAt))
        .all();

      return {
        exportedAt: new Date().toISOString(),
        policyVersion: CONSENT_POLICY_VERSION,
        user: toAuthUser(mapUserRow(userRow), community),
        topics: {
          offer: community.offerTopics,
          need: community.needTopics,
        },
        notificationPreferences: prefsRow
          ? {
              emailPlazaReply: prefsRow.emailPlazaReply,
              emailStoreQuestion: prefsRow.emailStoreQuestion,
              emailStoreQuestionAnswer: prefsRow.emailStoreQuestionAnswer,
              emailTopicDigest: prefsRow.emailTopicDigest,
              emailWeeklyDigest: prefsRow.emailWeeklyDigest,
              emailEventReminder: prefsRow.emailEventReminder,
              updatedAt: prefsRow.updatedAt,
            }
          : {
              ...DEFAULT_NOTIFICATION_PREFERENCES,
              updatedAt: new Date(0).toISOString(),
            },
        notifications: notifRows.map((row): NotificationItem => {
          const kind: NotificationKind = isValidNotificationKind(row.kind)
            ? row.kind
            : 'plaza_reply';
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
        }),
        consents: consentRows.map((row) => ({
          type: row.type as ConsentType,
          version: row.version,
          acceptedAt: row.acceptedAt,
        })),
        stores: ownedStores,
        questionsAndLeads: qlRows.map((row) => ({
          id: row.id,
          storeId: String(row.storeId),
          kind: row.kind as QuestionLeadKind,
          message: row.message,
          shareEmail: row.shareEmail,
          contactEmail: row.contactEmail,
          answer: row.answer,
          status: row.status as QuestionLeadStatus,
          createdAt: row.createdAt,
          answeredAt: row.answeredAt,
        })),
        recommendations: recRows.map((row) => ({
          storeId: String(row.storeId),
          createdAt: row.createdAt,
        })),
        favorites: favRows.map((row) => ({
          storeId: String(row.storeId),
          createdAt: row.createdAt,
        })),
        couponClaims: claimRows.map((row) => ({
          storeId: String(row.storeId),
          couponCode: row.couponCode,
          claimedAt: row.claimedAt,
        })),
        blocks: blockRows.map((row) => ({
          blockedActorKey: row.blockedKey,
          createdAt: row.createdAt,
        })),
        reports: reportRows.map((row) => ({
          id: row.id,
          targetType: row.targetType as ReportTargetType,
          targetId: row.targetId,
          reason: row.reason,
          status: (row.status === 'hidden' || row.status === 'dismissed' ? row.status : 'open') as
            | 'open'
            | 'hidden'
            | 'dismissed',
          createdAt: row.createdAt,
        })),
        guestbookEntries: guestbookRows.map((row) => ({
          id: row.id,
          storeId: String(row.storeId),
          message: row.message,
          isHidden: row.isHidden,
          createdAt: row.createdAt,
        })),
        eventRsvps: rsvpRows.map((row) => ({
          eventId: row.eventId,
          eventTitle: row.eventTitle ?? null,
          reminderEnabled: row.reminderEnabled,
          createdAt: row.createdAt,
        })),
      };
    },

    async deleteUserAccount(userId) {
      const deactivatedStoreSlugs: Array<{
        slug: string;
        streetId: string;
        lotIndex: number | null;
      }> = [];

      db.transaction((tx) => {
        const owned = tx
          .select({
            id: saasStores.id,
            slug: saasStores.slug,
            streetId: saasStores.streetId,
            lotIndex: saasStores.lotIndex,
            status: saasStores.status,
          })
          .from(saasStores)
          .where(eq(saasStores.ownerId, userId))
          .all();

        for (const store of owned) {
          if (store.status !== 'inactive') {
            deactivatedStoreSlugs.push({
              slug: store.slug,
              streetId: store.streetId,
              lotIndex: store.lotIndex,
            });
          }
          tx.update(saasStores)
            .set({
              status: 'inactive',
              pendingChangesJson: null,
              updatedAt: new Date().toISOString(),
            })
            .where(eq(saasStores.id, store.id))
            .run();
        }

        tx.delete(sessions).where(eq(sessions.userId, userId)).run();
        tx.delete(emailTokens).where(eq(emailTokens.userId, userId)).run();
        tx.delete(consents).where(eq(consents.userId, userId)).run();
        tx.delete(storeRecommendations).where(eq(storeRecommendations.userId, userId)).run();
        tx.delete(storeFavorites).where(eq(storeFavorites.userId, userId)).run();
        tx.delete(couponClaims).where(eq(couponClaims.userId, userId)).run();
        tx.delete(userBlocks).where(eq(userBlocks.blockerKey, userId)).run();
        tx.delete(userBlocks).where(eq(userBlocks.blockedKey, userId)).run();
        tx.delete(userTopics).where(eq(userTopics.userId, userId)).run();
        tx.delete(notifications).where(eq(notifications.userId, userId)).run();
        tx.delete(notificationPreferences).where(eq(notificationPreferences.userId, userId)).run();
        tx.delete(emailDispatchLog).where(eq(emailDispatchLog.userId, userId)).run();
        tx.delete(plazaEventRsvps).where(eq(plazaEventRsvps.userId, userId)).run();
        tx.delete(storeGuestbookEntries).where(eq(storeGuestbookEntries.authorId, userId)).run();
        tx.delete(storeQuestionsLeads).where(eq(storeQuestionsLeads.authorId, userId)).run();
        tx.delete(users).where(eq(users.id, userId)).run();
      });

      return { deactivatedStoreSlugs };
    },
  };
}
