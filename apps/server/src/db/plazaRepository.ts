import { randomUUID } from 'node:crypto';
import {
  type CommunityTopic,
  type CreatePlazaEventInput,
  type CreatePlazaReplyInput,
  type CreatePlazaRequestInput,
  FIRST_VISIT_MATCH_LIMIT,
  type HelpRequestKind,
  type HelpRequestStatus,
  isValidCommunityTopic,
  isValidHelpRequestKind,
  type MatchedPlazaRequestsResponse,
  type PlazaEventItem,
  type PlazaRequestItem,
  type PlazaRequestReplyItem,
  type UserRole,
} from '@saas-town/shared';
import { and, asc, desc, eq, ne, type SQL, sql } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { plazaEvents, plazaRequestReplies, plazaRequests, saasStores, users } from './schema.js';

export interface PlazaRequestFilters {
  category?: string;
  kind?: HelpRequestKind;
  topic?: CommunityTopic;
  unanswered?: boolean;
}

export interface MarkHelpfulResult {
  request: PlazaRequestItem;
  helpfulAuthorId: string;
  previousHelpfulAuthorId: string | null;
}

export class PlazaConstraintError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'PlazaConstraintError';
    this.statusCode = statusCode;
  }
}

export interface MatchedPlazaRequestsOptions {
  callerUserId?: string | null;
  offerTopics?: CommunityTopic[];
  needTopics?: CommunityTopic[];
  intent?: string | null;
  limit?: number;
  excludedAuthorIds?: Set<string>;
}

export interface PlazaRepository {
  listRequests(filters?: PlazaRequestFilters | string): Promise<PlazaRequestItem[]>;
  listMatchedRequests(options?: MatchedPlazaRequestsOptions): Promise<MatchedPlazaRequestsResponse>;
  findRequestById(id: string): Promise<PlazaRequestItem | null>;
  listUnansweredRequestsOlderThan(cutoffMs: number): Promise<PlazaRequestItem[]>;
  createRequest(authorId: string, input: CreatePlazaRequestInput): Promise<PlazaRequestItem>;
  createReply(
    requestId: string,
    authorId: string,
    input: CreatePlazaReplyInput,
  ): Promise<PlazaRequestReplyItem>;
  markReplyHelpful(
    requestId: string,
    replyId: string,
    actorUserId: string,
  ): Promise<MarkHelpfulResult>;
  updateRequestStatus(
    requestId: string,
    status: HelpRequestStatus,
    actorUserId: string,
    actorRole: UserRole,
  ): Promise<PlazaRequestItem>;
  hideRequest(id: string): Promise<boolean>;
  hideReply(id: string): Promise<boolean>;
  listEvents(): Promise<PlazaEventItem[]>;
  createEvent(createdBy: string, input: CreatePlazaEventInput): Promise<PlazaEventItem>;
  deleteEvent(id: string): Promise<boolean>;
  upsertSeedEvents(): Promise<number>;
}

const SEED_EVENTS: readonly Omit<PlazaEventItem, 'createdAt'>[] = [
  {
    id: 'seed-happy-hour-semanal',
    title: 'Happy Hour de Founders — Praça Central',
    description:
      'Encontro aberto na Praça Central para trocar experiências, conhecer novos SaaS e fazer networking nas mesas de voz.',
    category: 'Networking',
    startsAt: '2026-12-24T21:00:00.000Z',
    recurrence: 'Semanal · Quintas 18h',
    createdBy: 'system',
  },
  {
    id: 'seed-demo-day-mensal',
    title: 'Demo Day Rua 1 — Vendas & Marketing',
    description:
      'Apresentação relâmpago de ferramentas B2B recém-inauguradas na Rua 1, seguida de perguntas ao vivo na praça.',
    category: 'Demo Day',
    startsAt: '2027-01-08T20:00:00.000Z',
    recurrence: 'Mensal',
    createdBy: 'system',
  },
];

export function createSqlitePlazaRepository(db: AppDatabase): PlazaRepository {
  const loadStoreMap = (): Map<string, { id: string; slug: string; name: string }> => {
    const rows = db
      .select({
        id: saasStores.id,
        slug: saasStores.slug,
        name: saasStores.name,
      })
      .from(saasStores)
      .where(eq(saasStores.status, 'approved'))
      .all();

    const map = new Map<string, { id: string; slug: string; name: string }>();
    for (const row of rows) {
      map.set(String(row.id), { id: String(row.id), slug: row.slug, name: row.name });
    }
    return map;
  };

  const loadUserNameMap = (): Map<string, string> => {
    const rows = db
      .select({
        id: users.id,
        displayName: users.displayName,
      })
      .from(users)
      .all();
    const map = new Map<string, string>();
    for (const row of rows) {
      map.set(row.id, row.displayName);
    }
    return map;
  };

  const loadHelpfulCountsMap = (): Map<string, number> => {
    const rows = db
      .select({
        authorId: plazaRequestReplies.authorId,
        total: sql<number>`count(*)`,
      })
      .from(plazaRequestReplies)
      .innerJoin(plazaRequests, eq(plazaRequests.id, plazaRequestReplies.requestId))
      .where(
        and(
          eq(plazaRequestReplies.isHelpful, true),
          eq(plazaRequestReplies.isHidden, false),
          eq(plazaRequests.isHidden, false),
          ne(plazaRequestReplies.authorId, plazaRequests.authorId),
        ),
      )
      .groupBy(plazaRequestReplies.authorId)
      .all();

    const map = new Map<string, number>();
    for (const row of rows) {
      map.set(row.authorId, Number(row.total));
    }
    return map;
  };

  const mapReply = (
    row: typeof plazaRequestReplies.$inferSelect,
    userNames: Map<string, string>,
    stores: Map<string, { id: string; slug: string; name: string }>,
    helpfulCounts: Map<string, number>,
  ): PlazaRequestReplyItem => {
    const store = row.storeId ? stores.get(row.storeId) : undefined;
    return {
      id: row.id,
      requestId: row.requestId,
      authorId: row.authorId,
      authorName: userNames.get(row.authorId) ?? 'Visitante',
      storeId: store?.id ?? null,
      storeSlug: store?.slug ?? null,
      storeName: store?.name ?? null,
      message: row.message,
      createdAt: row.createdAt,
      isHelpful: row.isHelpful,
      markedHelpfulAt: row.markedHelpfulAt ?? null,
      authorHelpfulCount: helpfulCounts.get(row.authorId) ?? 0,
    };
  };

  const mapRequestRow = (
    row: typeof plazaRequests.$inferSelect,
    userNames: Map<string, string>,
    replies: PlazaRequestReplyItem[],
  ): PlazaRequestItem => ({
    id: row.id,
    authorId: row.authorId,
    authorName: userNames.get(row.authorId) ?? 'Visitante',
    title: row.title,
    description: row.description,
    category: row.category,
    kind: isValidHelpRequestKind(row.kind) ? row.kind : 'procurando',
    topic: isValidCommunityTopic(row.topic) ? row.topic : 'outros',
    status: row.status === 'resolved' ? 'resolved' : 'open',
    helpfulReplyId: row.helpfulReplyId ?? null,
    createdAt: row.createdAt,
    replies,
  });

  const loadSingleRequest = (requestId: string): PlazaRequestItem | null => {
    const row = db
      .select()
      .from(plazaRequests)
      .where(and(eq(plazaRequests.id, requestId), eq(plazaRequests.isHidden, false)))
      .get();
    if (!row) {
      return null;
    }
    const userNames = loadUserNameMap();
    const stores = loadStoreMap();
    const helpfulCounts = loadHelpfulCountsMap();
    const replyRows = db
      .select()
      .from(plazaRequestReplies)
      .where(
        and(eq(plazaRequestReplies.requestId, requestId), eq(plazaRequestReplies.isHidden, false)),
      )
      .orderBy(asc(plazaRequestReplies.createdAt))
      .all();
    return mapRequestRow(
      row,
      userNames,
      replyRows.map((reply) => mapReply(reply, userNames, stores, helpfulCounts)),
    );
  };

  return {
    async listRequests(filtersOrCategory) {
      const filters: PlazaRequestFilters =
        typeof filtersOrCategory === 'string'
          ? { category: filtersOrCategory }
          : (filtersOrCategory ?? {});

      const conditions: SQL[] = [eq(plazaRequests.isHidden, false)];
      const normalizedCategory = filters.category?.trim();
      if (normalizedCategory) {
        conditions.push(eq(plazaRequests.category, normalizedCategory));
      }
      if (filters.kind) {
        conditions.push(eq(plazaRequests.kind, filters.kind));
      }
      if (filters.topic) {
        conditions.push(eq(plazaRequests.topic, filters.topic));
      }

      const requestRows = db
        .select()
        .from(plazaRequests)
        .where(and(...conditions))
        .orderBy(desc(plazaRequests.createdAt))
        .all();

      if (requestRows.length === 0) {
        return [];
      }

      const replyRows = db
        .select()
        .from(plazaRequestReplies)
        .where(eq(plazaRequestReplies.isHidden, false))
        .orderBy(asc(plazaRequestReplies.createdAt))
        .all();

      const userNames = loadUserNameMap();
      const stores = loadStoreMap();
      const helpfulCounts = loadHelpfulCountsMap();
      const repliesByRequest = new Map<string, PlazaRequestReplyItem[]>();

      for (const reply of replyRows) {
        const list = repliesByRequest.get(reply.requestId) ?? [];
        list.push(mapReply(reply, userNames, stores, helpfulCounts));
        repliesByRequest.set(reply.requestId, list);
      }

      const mapped = requestRows.map((row) =>
        mapRequestRow(row, userNames, repliesByRequest.get(row.id) ?? []),
      );

      if (filters.unanswered) {
        return mapped.filter((item) => item.replies.length === 0);
      }
      return mapped;
    },

    async findRequestById(id) {
      return loadSingleRequest(id);
    },

    async listMatchedRequests(options = {}) {
      const limit = Math.max(
        1,
        Math.min(FIRST_VISIT_MATCH_LIMIT, options.limit ?? FIRST_VISIT_MATCH_LIMIT),
      );
      const offerSet = new Set(options.offerTopics ?? []);
      const needSet = new Set(options.needTopics ?? []);
      const excluded = options.excludedAuthorIds ?? new Set<string>();

      const openRequests = (await this.listRequests()).filter((req) => {
        if (req.status !== 'open') {
          return false;
        }
        if (options.callerUserId && req.authorId === options.callerUserId) {
          return false;
        }
        if (excluded.has(req.authorId)) {
          return false;
        }
        return true;
      });

      if (offerSet.size > 0 || needSet.size > 0) {
        const ranked = openRequests
          .map((req) => {
            const topicScore = offerSet.has(req.topic) ? 3 : needSet.has(req.topic) ? 2 : 0;
            const unansweredBonus = req.replies.length === 0 ? 1 : 0;
            return { req, score: topicScore * 10 + unansweredBonus };
          })
          .sort((a, b) => {
            if (b.score !== a.score) {
              return b.score - a.score;
            }
            return Date.parse(b.req.createdAt) - Date.parse(a.req.createdAt);
          })
          .slice(0, limit)
          .map((entry) => entry.req);

        return { requests: ranked, matchedBy: 'profile_topics' };
      }

      const normalizedIntent = (options.intent ?? '')
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .trim();

      const intentTopicKeywords: Array<[RegExp, CommunityTopic]> = [
        [/market|growth|seo|ads|trafego|conteudo/, 'marketing'],
        [/venda|crm|comercial|pipeline|sdr|b2b/, 'vendas'],
        [/seguran|lgpd|auth|privac|hack/, 'seguranca'],
        [/produto|pm|roadmap|onboarding|ux/, 'produto'],
        [/dev|codigo|engenh|api|backend|front|stack|tech/, 'codigo'],
        [/design|ui|figma|marca|brand/, 'design'],
        [/jurid|contrat|advog|legal/, 'juridico'],
        [/financ|contab|caixa|preco|pricing|invest/, 'financas'],
        [/parceir|agenc|revop|indica|afiliad/, 'parcerias'],
      ];

      const matchedTopics = new Set<CommunityTopic>();
      if (normalizedIntent) {
        for (const [regex, topic] of intentTopicKeywords) {
          if (regex.test(normalizedIntent)) {
            matchedTopics.add(topic);
          }
        }
      }

      if (matchedTopics.size > 0) {
        const ranked = openRequests
          .map((req) => {
            const topicScore = matchedTopics.has(req.topic) ? 2 : 0;
            const unansweredBonus = req.replies.length === 0 ? 1 : 0;
            return { req, score: topicScore * 10 + unansweredBonus };
          })
          .sort((a, b) => {
            if (b.score !== a.score) {
              return b.score - a.score;
            }
            return Date.parse(b.req.createdAt) - Date.parse(a.req.createdAt);
          })
          .slice(0, limit)
          .map((entry) => entry.req);

        return { requests: ranked, matchedBy: 'intent' };
      }

      const recent = openRequests
        .sort((a, b) => {
          const aUnanswered = a.replies.length === 0 ? 1 : 0;
          const bUnanswered = b.replies.length === 0 ? 1 : 0;
          if (bUnanswered !== aUnanswered) {
            return bUnanswered - aUnanswered;
          }
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        })
        .slice(0, limit);

      return { requests: recent, matchedBy: 'recent' };
    },

    async listUnansweredRequestsOlderThan(cutoffMs) {
      const all = await this.listRequests({ unanswered: true });
      return all
        .filter((item) => {
          if (item.status !== 'open' || item.replies.length > 0) {
            return false;
          }
          const createdMs = Date.parse(item.createdAt);
          return Number.isFinite(createdMs) && createdMs <= cutoffMs;
        })
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    },

    async createRequest(authorId, input) {
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      const kind: HelpRequestKind =
        input.kind && isValidHelpRequestKind(input.kind) ? input.kind : 'procurando';
      const topic: CommunityTopic =
        input.topic && isValidCommunityTopic(input.topic) ? input.topic : 'outros';

      db.insert(plazaRequests)
        .values({
          id,
          authorId,
          title: input.title.trim(),
          description: input.description.trim(),
          category: input.category?.trim() || null,
          kind,
          topic,
          status: 'open',
          helpfulReplyId: null,
          isHidden: false,
          createdAt,
        })
        .run();

      const userRow = db
        .select({ displayName: users.displayName })
        .from(users)
        .where(eq(users.id, authorId))
        .get();

      return {
        id,
        authorId,
        authorName: userRow?.displayName ?? 'Visitante',
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category?.trim() || null,
        kind,
        topic,
        status: 'open',
        helpfulReplyId: null,
        createdAt,
        replies: [],
      };
    },

    async createReply(requestId, authorId, input) {
      const targetRequest = db
        .select()
        .from(plazaRequests)
        .where(and(eq(plazaRequests.id, requestId), eq(plazaRequests.isHidden, false)))
        .get();
      if (!targetRequest) {
        throw new PlazaConstraintError('Pedido nao encontrado.', 404);
      }

      let validatedStoreId: string | null = null;
      if (input.storeId) {
        const trimmedStoreId = input.storeId.trim();
        const numericId = /^\d+$/.test(trimmedStoreId) ? Number.parseInt(trimmedStoreId, 10) : null;
        const storeRow =
          numericId !== null
            ? db.select().from(saasStores).where(eq(saasStores.id, numericId)).get()
            : db
                .select()
                .from(saasStores)
                .where(eq(saasStores.slug, trimmedStoreId.toLowerCase()))
                .get();

        if (!storeRow) {
          throw new PlazaConstraintError('Loja vinculada nao encontrada.', 404);
        }
        if (storeRow.ownerId !== authorId) {
          throw new PlazaConstraintError('Voce so pode vincular uma loja de sua propriedade.', 403);
        }
        if (storeRow.status !== 'approved') {
          throw new PlazaConstraintError('Apenas lojas aprovadas podem ser vinculadas.', 400);
        }
        validatedStoreId = String(storeRow.id);
      }

      const id = randomUUID();
      const createdAt = new Date().toISOString();

      db.insert(plazaRequestReplies)
        .values({
          id,
          requestId,
          authorId,
          storeId: validatedStoreId,
          message: input.message.trim(),
          isHidden: false,
          createdAt,
        })
        .run();

      const inserted = db
        .select()
        .from(plazaRequestReplies)
        .where(eq(plazaRequestReplies.id, id))
        .get();
      if (!inserted) {
        throw new Error('Failed to load created reply');
      }

      return mapReply(inserted, loadUserNameMap(), loadStoreMap(), loadHelpfulCountsMap());
    },

    async markReplyHelpful(requestId, replyId, actorUserId) {
      const targetRequest = db
        .select()
        .from(plazaRequests)
        .where(and(eq(plazaRequests.id, requestId), eq(plazaRequests.isHidden, false)))
        .get();
      if (!targetRequest) {
        throw new PlazaConstraintError('Pedido nao encontrado.', 404);
      }
      if (targetRequest.authorId !== actorUserId) {
        throw new PlazaConstraintError(
          'Apenas o autor do pedido pode marcar a resposta útil.',
          403,
        );
      }

      const targetReply = db
        .select()
        .from(plazaRequestReplies)
        .where(
          and(
            eq(plazaRequestReplies.id, replyId),
            eq(plazaRequestReplies.requestId, requestId),
            eq(plazaRequestReplies.isHidden, false),
          ),
        )
        .get();
      if (!targetReply) {
        throw new PlazaConstraintError('Resposta nao encontrada neste pedido.', 404);
      }
      if (targetReply.authorId === targetRequest.authorId) {
        throw new PlazaConstraintError('Você não pode marcar sua própria resposta como útil.', 400);
      }

      let previousHelpfulAuthorId: string | null = null;
      const now = new Date().toISOString();

      db.transaction((tx) => {
        if (targetRequest.helpfulReplyId && targetRequest.helpfulReplyId !== replyId) {
          const prev = tx
            .select({ authorId: plazaRequestReplies.authorId })
            .from(plazaRequestReplies)
            .where(eq(plazaRequestReplies.id, targetRequest.helpfulReplyId))
            .get();
          previousHelpfulAuthorId = prev?.authorId ?? null;
        }

        tx.update(plazaRequestReplies)
          .set({ isHelpful: false, markedHelpfulAt: null })
          .where(eq(plazaRequestReplies.requestId, requestId))
          .run();

        tx.update(plazaRequestReplies)
          .set({ isHelpful: true, markedHelpfulAt: now })
          .where(eq(plazaRequestReplies.id, replyId))
          .run();

        tx.update(plazaRequests)
          .set({ helpfulReplyId: replyId, status: 'resolved' })
          .where(eq(plazaRequests.id, requestId))
          .run();
      });

      const reloaded = loadSingleRequest(requestId);
      if (!reloaded) {
        throw new PlazaConstraintError('Pedido nao encontrado.', 404);
      }
      return {
        request: reloaded,
        helpfulAuthorId: targetReply.authorId,
        previousHelpfulAuthorId,
      };
    },

    async updateRequestStatus(requestId, status, actorUserId, actorRole) {
      const targetRequest = db
        .select()
        .from(plazaRequests)
        .where(and(eq(plazaRequests.id, requestId), eq(plazaRequests.isHidden, false)))
        .get();
      if (!targetRequest) {
        throw new PlazaConstraintError('Pedido nao encontrado.', 404);
      }
      if (targetRequest.authorId !== actorUserId && actorRole !== 'admin') {
        throw new PlazaConstraintError(
          'Apenas o autor do pedido ou um admin pode alterar o status.',
          403,
        );
      }

      db.update(plazaRequests).set({ status }).where(eq(plazaRequests.id, requestId)).run();
      const reloaded = loadSingleRequest(requestId);
      if (!reloaded) {
        throw new PlazaConstraintError('Pedido nao encontrado.', 404);
      }
      return reloaded;
    },

    async hideRequest(id) {
      const result = db
        .update(plazaRequests)
        .set({ isHidden: true })
        .where(eq(plazaRequests.id, id))
        .run();
      return result.changes > 0;
    },

    async hideReply(id) {
      const result = db
        .update(plazaRequestReplies)
        .set({ isHidden: true })
        .where(eq(plazaRequestReplies.id, id))
        .run();
      return result.changes > 0;
    },

    async listEvents() {
      const rows = db.select().from(plazaEvents).orderBy(asc(plazaEvents.startsAt)).all();
      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        description: row.description,
        category: row.category,
        startsAt: row.startsAt,
        recurrence: row.recurrence,
        createdBy: row.createdBy,
        createdAt: row.createdAt,
      }));
    },

    async createEvent(createdBy, input) {
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      const event: PlazaEventItem = {
        id,
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category?.trim() || null,
        startsAt: input.startsAt,
        recurrence: input.recurrence?.trim() || null,
        createdBy,
        createdAt,
      };

      db.insert(plazaEvents).values(event).run();
      return event;
    },

    async deleteEvent(id) {
      const result = db.delete(plazaEvents).where(eq(plazaEvents.id, id)).run();
      return result.changes > 0;
    },

    async upsertSeedEvents() {
      const now = new Date().toISOString();
      db.transaction((tx) => {
        for (const seed of SEED_EVENTS) {
          tx.insert(plazaEvents)
            .values({
              ...seed,
              createdAt: now,
            })
            .onConflictDoUpdate({
              target: plazaEvents.id,
              set: {
                title: seed.title,
                description: seed.description,
                category: seed.category,
                startsAt: seed.startsAt,
                recurrence: seed.recurrence,
              },
            })
            .run();
        }
      });
      return SEED_EVENTS.length;
    },
  };
}
