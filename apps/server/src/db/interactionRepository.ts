import { randomUUID } from 'node:crypto';
import {
  ANALYTICS_DEDUP_WINDOW_MS,
  type AnalyticsEventType,
  type CouponClaimResponse,
  computeVisitToLeadRate,
  type DashboardMetricsBucket,
  type DashboardPeriod,
  type FounderInboxItem,
  type PublicStoreQuestion,
  type QuestionLeadKind,
  type QuestionLeadStatus,
  type StoreInteractionState,
} from '@saas-town/shared';
import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import {
  couponClaims,
  saasStores,
  storeAnalyticsEvents,
  storeFavorites,
  storeQuestionsLeads,
  storeRecommendations,
  users,
} from './schema.js';

export interface CreateQuestionLeadInput {
  storeId: number;
  authorId: string;
  kind: QuestionLeadKind;
  message: string;
  shareEmail: boolean;
  contactEmail: string | null;
}

export interface AnswerOrModerateInput {
  answer?: string;
  status?: QuestionLeadStatus;
  isHidden?: boolean;
}

export interface InteractionRepository {
  listPublicQuestions(storeId: number): Promise<PublicStoreQuestion[]>;
  listFounderInbox(storeId: number): Promise<FounderInboxItem[]>;
  findQuestionLeadById(id: string): Promise<{
    id: string;
    storeId: number;
    storeSlug: string | null;
    storeName: string | null;
    authorId: string;
    kind: QuestionLeadKind;
    ownerId: string | null;
    answer: string | null;
  } | null>;
  createQuestionOrLead(input: CreateQuestionLeadInput): Promise<FounderInboxItem>;
  answerOrModerateItem(id: string, patch: AnswerOrModerateInput): Promise<FounderInboxItem | null>;
  claimCoupon(storeId: number, userId: string): Promise<CouponClaimResponse | null>;
  toggleRecommend(
    storeId: number,
    userId: string,
  ): Promise<{ recommended: boolean; recommendationsCount: number }>;
  toggleFavorite(storeId: number, userId: string): Promise<{ favorited: boolean }>;
  getInteractionState(storeId: number, userId: string | null): Promise<StoreInteractionState>;
  recordAnalyticsEvent(
    storeId: number,
    actorKey: string,
    eventType: AnalyticsEventType,
    nowMs?: number,
  ): Promise<boolean>;
  getDashboardMetrics(
    storeId: number,
    nowMs?: number,
  ): Promise<Record<DashboardPeriod, DashboardMetricsBucket>>;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function createSqliteInteractionRepository(db: AppDatabase): InteractionRepository {
  const loadInboxItem = (id: string): FounderInboxItem | null => {
    const row = db
      .select({
        item: storeQuestionsLeads,
        authorName: users.displayName,
      })
      .from(storeQuestionsLeads)
      .leftJoin(users, eq(storeQuestionsLeads.authorId, users.id))
      .where(eq(storeQuestionsLeads.id, id))
      .get();

    if (!row) {
      return null;
    }

    return {
      id: row.item.id,
      storeId: String(row.item.storeId),
      kind: row.item.kind as QuestionLeadKind,
      authorName: row.authorName ?? 'Visitante',
      message: row.item.message,
      shareEmail: row.item.shareEmail,
      contactEmail: row.item.shareEmail ? row.item.contactEmail : null,
      answer: row.item.answer,
      status: row.item.status as QuestionLeadStatus,
      isHidden: row.item.isHidden,
      createdAt: row.item.createdAt,
      answeredAt: row.item.answeredAt,
    };
  };

  const computeBucket = (storeId: number, sinceIso: string | null): DashboardMetricsBucket => {
    const eventWhere = sinceIso
      ? and(
          eq(storeAnalyticsEvents.storeId, storeId),
          gte(storeAnalyticsEvents.createdAt, sinceIso),
        )
      : eq(storeAnalyticsEvents.storeId, storeId);

    const eventRows = db
      .select({
        eventType: storeAnalyticsEvents.eventType,
        total: sql<number>`count(*)`,
      })
      .from(storeAnalyticsEvents)
      .where(eventWhere)
      .groupBy(storeAnalyticsEvents.eventType)
      .all();

    const counts = new Map<string, number>();
    for (const row of eventRows) {
      counts.set(row.eventType, Number(row.total));
    }

    const recWhere = sinceIso
      ? and(
          eq(storeRecommendations.storeId, storeId),
          gte(storeRecommendations.createdAt, sinceIso),
        )
      : eq(storeRecommendations.storeId, storeId);
    const recRow = db
      .select({ total: sql<number>`count(*)` })
      .from(storeRecommendations)
      .where(recWhere)
      .get();

    const leadWhere = sinceIso
      ? and(
          eq(storeQuestionsLeads.storeId, storeId),
          eq(storeQuestionsLeads.kind, 'lead'),
          gte(storeQuestionsLeads.createdAt, sinceIso),
        )
      : and(eq(storeQuestionsLeads.storeId, storeId), eq(storeQuestionsLeads.kind, 'lead'));
    const leadRow = db
      .select({ total: sql<number>`count(*)` })
      .from(storeQuestionsLeads)
      .where(leadWhere)
      .get();

    const claimWhere = sinceIso
      ? and(eq(couponClaims.storeId, storeId), gte(couponClaims.claimedAt, sinceIso))
      : eq(couponClaims.storeId, storeId);
    const claimRow = db
      .select({ total: sql<number>`count(*)` })
      .from(couponClaims)
      .where(claimWhere)
      .get();

    const visits = counts.get('visit') ?? 0;
    const leads = Number(leadRow?.total ?? 0);

    return {
      visits,
      outdoorClicks: counts.get('outdoor_click') ?? 0,
      demoClicks: counts.get('demo_click') ?? 0,
      websiteClicks: counts.get('website_click') ?? 0,
      couponClaims: Number(claimRow?.total ?? 0),
      recommendations: Number(recRow?.total ?? 0),
      leads,
      visitToLeadRate: computeVisitToLeadRate(visits, leads),
    };
  };

  return {
    async listPublicQuestions(storeId) {
      // ESTRITAMENTE perguntas respondidas e nao ocultas — ZERO leads ou e-mails!
      const rows = db
        .select({
          id: storeQuestionsLeads.id,
          storeId: storeQuestionsLeads.storeId,
          authorName: users.displayName,
          message: storeQuestionsLeads.message,
          answer: storeQuestionsLeads.answer,
          createdAt: storeQuestionsLeads.createdAt,
          answeredAt: storeQuestionsLeads.answeredAt,
        })
        .from(storeQuestionsLeads)
        .leftJoin(users, eq(storeQuestionsLeads.authorId, users.id))
        .where(
          and(
            eq(storeQuestionsLeads.storeId, storeId),
            eq(storeQuestionsLeads.kind, 'question'),
            eq(storeQuestionsLeads.status, 'answered'),
            eq(storeQuestionsLeads.isHidden, false),
          ),
        )
        .orderBy(desc(storeQuestionsLeads.answeredAt))
        .all();

      return rows
        .filter((row) => Boolean(row.answer && row.answeredAt))
        .map((row) => ({
          id: row.id,
          storeId: String(row.storeId),
          authorName: row.authorName ?? 'Visitante',
          message: row.message,
          answer: row.answer ?? '',
          createdAt: row.createdAt,
          answeredAt: row.answeredAt ?? row.createdAt,
        }));
    },

    async listFounderInbox(storeId) {
      const rows = db
        .select({
          item: storeQuestionsLeads,
          authorName: users.displayName,
        })
        .from(storeQuestionsLeads)
        .leftJoin(users, eq(storeQuestionsLeads.authorId, users.id))
        .where(eq(storeQuestionsLeads.storeId, storeId))
        .orderBy(desc(storeQuestionsLeads.createdAt))
        .all();

      return rows.map((row) => ({
        id: row.item.id,
        storeId: String(row.item.storeId),
        kind: row.item.kind as QuestionLeadKind,
        authorName: row.authorName ?? 'Visitante',
        message: row.item.message,
        shareEmail: row.item.shareEmail,
        contactEmail: row.item.shareEmail ? row.item.contactEmail : null,
        answer: row.item.answer,
        status: row.item.status as QuestionLeadStatus,
        isHidden: row.item.isHidden,
        createdAt: row.item.createdAt,
        answeredAt: row.item.answeredAt,
      }));
    },

    async findQuestionLeadById(id) {
      const row = db
        .select({
          id: storeQuestionsLeads.id,
          storeId: storeQuestionsLeads.storeId,
          storeSlug: saasStores.slug,
          storeName: saasStores.name,
          authorId: storeQuestionsLeads.authorId,
          kind: storeQuestionsLeads.kind,
          ownerId: saasStores.ownerId,
          answer: storeQuestionsLeads.answer,
        })
        .from(storeQuestionsLeads)
        .leftJoin(saasStores, eq(storeQuestionsLeads.storeId, saasStores.id))
        .where(eq(storeQuestionsLeads.id, id))
        .get();

      if (!row) {
        return null;
      }

      return {
        id: row.id,
        storeId: row.storeId,
        storeSlug: row.storeSlug ?? null,
        storeName: row.storeName ?? null,
        authorId: row.authorId,
        kind: row.kind as QuestionLeadKind,
        ownerId: row.ownerId,
        answer: row.answer ?? null,
      };
    },

    async createQuestionOrLead(input) {
      const id = randomUUID();
      const createdAt = new Date().toISOString();

      db.insert(storeQuestionsLeads)
        .values({
          id,
          storeId: input.storeId,
          authorId: input.authorId,
          kind: input.kind,
          message: input.message.trim(),
          shareEmail: input.shareEmail,
          contactEmail: input.shareEmail ? input.contactEmail : null,
          answer: null,
          status: 'open',
          isHidden: false,
          createdAt,
          answeredAt: null,
        })
        .run();

      const item = loadInboxItem(id);
      if (!item) {
        throw new Error('Failed to load created question/lead');
      }
      return item;
    },

    async answerOrModerateItem(id, patch) {
      const existing = db
        .select()
        .from(storeQuestionsLeads)
        .where(eq(storeQuestionsLeads.id, id))
        .get();
      if (!existing) {
        return null;
      }

      const updateValues: Partial<typeof storeQuestionsLeads.$inferInsert> = {};
      if (patch.answer !== undefined) {
        updateValues.answer = patch.answer.trim();
        updateValues.answeredAt = new Date().toISOString();
        if (patch.status === undefined) {
          updateValues.status = 'answered';
        }
      }
      if (patch.status !== undefined) {
        updateValues.status = patch.status;
      }
      if (patch.isHidden !== undefined) {
        updateValues.isHidden = patch.isHidden;
      }

      if (Object.keys(updateValues).length > 0) {
        db.update(storeQuestionsLeads)
          .set(updateValues)
          .where(eq(storeQuestionsLeads.id, id))
          .run();
      }

      return loadInboxItem(id);
    },

    async claimCoupon(storeId, userId) {
      const store = db
        .select({
          id: saasStores.id,
          couponCode: saasStores.couponCode,
          couponDescription: saasStores.couponDescription,
          isDemo: saasStores.isDemo,
          status: saasStores.status,
        })
        .from(saasStores)
        .where(eq(saasStores.id, storeId))
        .get();

      if (store?.status !== 'approved' || store.isDemo || !store.couponCode) {
        return null;
      }

      const existing = db
        .select()
        .from(couponClaims)
        .where(and(eq(couponClaims.storeId, storeId), eq(couponClaims.userId, userId)))
        .get();

      if (existing) {
        return {
          storeId: String(storeId),
          couponCode: store.couponCode,
          couponDescription: store.couponDescription,
          claimedAt: existing.claimedAt,
          alreadyClaimed: true,
        };
      }

      const claimedAt = new Date().toISOString();
      db.insert(couponClaims)
        .values({
          id: randomUUID(),
          storeId,
          userId,
          claimedAt,
        })
        .run();

      db.insert(storeAnalyticsEvents)
        .values({
          id: randomUUID(),
          storeId,
          actorKey: userId,
          eventType: 'coupon_claim',
          createdAt: claimedAt,
        })
        .run();

      return {
        storeId: String(storeId),
        couponCode: store.couponCode,
        couponDescription: store.couponDescription,
        claimedAt,
        alreadyClaimed: false,
      };
    },

    async toggleRecommend(storeId, userId) {
      const existing = db
        .select({ id: storeRecommendations.id })
        .from(storeRecommendations)
        .where(
          and(eq(storeRecommendations.storeId, storeId), eq(storeRecommendations.userId, userId)),
        )
        .get();

      let recommended: boolean;
      if (existing) {
        db.delete(storeRecommendations).where(eq(storeRecommendations.id, existing.id)).run();
        recommended = false;
      } else {
        db.insert(storeRecommendations)
          .values({
            id: randomUUID(),
            storeId,
            userId,
            createdAt: new Date().toISOString(),
          })
          .run();
        recommended = true;
      }

      const totalRow = db
        .select({ total: sql<number>`count(*)` })
        .from(storeRecommendations)
        .where(eq(storeRecommendations.storeId, storeId))
        .get();

      return {
        recommended,
        recommendationsCount: Number(totalRow?.total ?? 0),
      };
    },

    async toggleFavorite(storeId, userId) {
      const existing = db
        .select({ id: storeFavorites.id })
        .from(storeFavorites)
        .where(and(eq(storeFavorites.storeId, storeId), eq(storeFavorites.userId, userId)))
        .get();

      if (existing) {
        db.delete(storeFavorites).where(eq(storeFavorites.id, existing.id)).run();
        return { favorited: false };
      }

      db.insert(storeFavorites)
        .values({
          id: randomUUID(),
          storeId,
          userId,
          createdAt: new Date().toISOString(),
        })
        .run();
      return { favorited: true };
    },

    async getInteractionState(storeId, userId) {
      const recCountRow = db
        .select({ total: sql<number>`count(*)` })
        .from(storeRecommendations)
        .where(eq(storeRecommendations.storeId, storeId))
        .get();

      if (!userId) {
        return {
          recommended: false,
          favorited: false,
          recommendationsCount: Number(recCountRow?.total ?? 0),
          hasClaimedCoupon: false,
        };
      }

      const rec = db
        .select({ id: storeRecommendations.id })
        .from(storeRecommendations)
        .where(
          and(eq(storeRecommendations.storeId, storeId), eq(storeRecommendations.userId, userId)),
        )
        .get();

      const fav = db
        .select({ id: storeFavorites.id })
        .from(storeFavorites)
        .where(and(eq(storeFavorites.storeId, storeId), eq(storeFavorites.userId, userId)))
        .get();

      const claim = db
        .select({ id: couponClaims.id })
        .from(couponClaims)
        .where(and(eq(couponClaims.storeId, storeId), eq(couponClaims.userId, userId)))
        .get();

      return {
        recommended: Boolean(rec),
        favorited: Boolean(fav),
        recommendationsCount: Number(recCountRow?.total ?? 0),
        hasClaimedCoupon: Boolean(claim),
      };
    },

    async recordAnalyticsEvent(storeId, actorKey, eventType, nowMs = Date.now()) {
      const windowStartIso = new Date(nowMs - ANALYTICS_DEDUP_WINDOW_MS).toISOString();
      const recent = db
        .select({ id: storeAnalyticsEvents.id })
        .from(storeAnalyticsEvents)
        .where(
          and(
            eq(storeAnalyticsEvents.storeId, storeId),
            eq(storeAnalyticsEvents.actorKey, actorKey),
            eq(storeAnalyticsEvents.eventType, eventType),
            gte(storeAnalyticsEvents.createdAt, windowStartIso),
          ),
        )
        .orderBy(asc(storeAnalyticsEvents.createdAt))
        .get();

      if (recent) {
        return false;
      }

      db.insert(storeAnalyticsEvents)
        .values({
          id: randomUUID(),
          storeId,
          actorKey,
          eventType,
          createdAt: new Date(nowMs).toISOString(),
        })
        .run();

      return true;
    },

    async getDashboardMetrics(storeId, nowMs = Date.now()) {
      const since7d = new Date(nowMs - 7 * MS_PER_DAY).toISOString();
      const since30d = new Date(nowMs - 30 * MS_PER_DAY).toISOString();

      return {
        '7d': computeBucket(storeId, since7d),
        '30d': computeBucket(storeId, since30d),
        total: computeBucket(storeId, null),
      };
    },
  };
}
