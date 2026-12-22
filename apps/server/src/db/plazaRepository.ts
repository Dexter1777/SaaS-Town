import { randomUUID } from 'node:crypto';
import type {
  CreatePlazaEventInput,
  CreatePlazaReplyInput,
  CreatePlazaRequestInput,
  PlazaEventItem,
  PlazaRequestItem,
  PlazaRequestReplyItem,
} from '@saas-town/shared';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { plazaEvents, plazaRequestReplies, plazaRequests, saasStores, users } from './schema.js';

export class PlazaConstraintError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'PlazaConstraintError';
    this.statusCode = statusCode;
  }
}

export interface PlazaRepository {
  listRequests(category?: string): Promise<PlazaRequestItem[]>;
  createRequest(authorId: string, input: CreatePlazaRequestInput): Promise<PlazaRequestItem>;
  createReply(
    requestId: string,
    authorId: string,
    input: CreatePlazaReplyInput,
  ): Promise<PlazaRequestReplyItem>;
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

  const mapReply = (
    row: typeof plazaRequestReplies.$inferSelect,
    userNames: Map<string, string>,
    stores: Map<string, { id: string; slug: string; name: string }>,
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
    };
  };

  return {
    async listRequests(category) {
      const normalizedCategory = category?.trim();
      const requestRows = normalizedCategory
        ? db
            .select()
            .from(plazaRequests)
            .where(
              and(
                eq(plazaRequests.isHidden, false),
                eq(plazaRequests.category, normalizedCategory),
              ),
            )
            .orderBy(desc(plazaRequests.createdAt))
            .all()
        : db
            .select()
            .from(plazaRequests)
            .where(eq(plazaRequests.isHidden, false))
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
      const repliesByRequest = new Map<string, PlazaRequestReplyItem[]>();

      for (const reply of replyRows) {
        const list = repliesByRequest.get(reply.requestId) ?? [];
        list.push(mapReply(reply, userNames, stores));
        repliesByRequest.set(reply.requestId, list);
      }

      return requestRows.map((row) => ({
        id: row.id,
        authorId: row.authorId,
        authorName: userNames.get(row.authorId) ?? 'Visitante',
        title: row.title,
        description: row.description,
        category: row.category,
        createdAt: row.createdAt,
        replies: repliesByRequest.get(row.id) ?? [],
      }));
    },

    async createRequest(authorId, input) {
      const id = randomUUID();
      const createdAt = new Date().toISOString();

      db.insert(plazaRequests)
        .values({
          id,
          authorId,
          title: input.title.trim(),
          description: input.description.trim(),
          category: input.category?.trim() || null,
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

      return mapReply(inserted, loadUserNameMap(), loadStoreMap());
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
