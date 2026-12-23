import { randomUUID } from 'node:crypto';
import { GUESTBOOK_PAGE_LIMIT, type StoreGuestbookEntry } from '@saas-town/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { storeGuestbookEntries, users } from './schema.js';

export interface GuestbookRepository {
  listEntries(
    storeId: number,
    options?: { includeHidden?: boolean; limit?: number },
  ): Promise<StoreGuestbookEntry[]>;
  findEntryById(entryId: string): Promise<StoreGuestbookEntry | null>;
  createEntry(storeId: number, authorId: string, message: string): Promise<StoreGuestbookEntry>;
  setEntryHidden(entryId: string, isHidden: boolean): Promise<StoreGuestbookEntry | null>;
}

export function createSqliteGuestbookRepository(db: AppDatabase): GuestbookRepository {
  const mapEntry = (row: {
    id: string;
    storeId: number;
    authorId: string;
    message: string;
    isHidden: boolean;
    createdAt: string;
    authorName: string | null;
    authorIsHost: boolean | null;
  }): StoreGuestbookEntry => ({
    id: row.id,
    storeId: String(row.storeId),
    authorId: row.authorId,
    authorName: row.authorName ?? 'Visitante',
    authorIsHost: Boolean(row.authorIsHost),
    message: row.message,
    isHidden: row.isHidden,
    createdAt: row.createdAt,
  });

  const loadEntryByIdSync = (entryId: string): StoreGuestbookEntry | null => {
    const row = db
      .select({
        id: storeGuestbookEntries.id,
        storeId: storeGuestbookEntries.storeId,
        authorId: storeGuestbookEntries.authorId,
        message: storeGuestbookEntries.message,
        isHidden: storeGuestbookEntries.isHidden,
        createdAt: storeGuestbookEntries.createdAt,
        authorName: users.displayName,
        authorIsHost: users.isHost,
      })
      .from(storeGuestbookEntries)
      .leftJoin(users, eq(storeGuestbookEntries.authorId, users.id))
      .where(eq(storeGuestbookEntries.id, entryId))
      .get();

    return row ? mapEntry(row) : null;
  };

  return {
    async listEntries(storeId, options = {}) {
      const limit = Math.max(
        1,
        Math.min(GUESTBOOK_PAGE_LIMIT, options.limit ?? GUESTBOOK_PAGE_LIMIT),
      );
      const whereClause = options.includeHidden
        ? eq(storeGuestbookEntries.storeId, storeId)
        : and(
            eq(storeGuestbookEntries.storeId, storeId),
            eq(storeGuestbookEntries.isHidden, false),
          );

      const rows = db
        .select({
          id: storeGuestbookEntries.id,
          storeId: storeGuestbookEntries.storeId,
          authorId: storeGuestbookEntries.authorId,
          message: storeGuestbookEntries.message,
          isHidden: storeGuestbookEntries.isHidden,
          createdAt: storeGuestbookEntries.createdAt,
          authorName: users.displayName,
          authorIsHost: users.isHost,
        })
        .from(storeGuestbookEntries)
        .leftJoin(users, eq(storeGuestbookEntries.authorId, users.id))
        .where(whereClause)
        .orderBy(desc(storeGuestbookEntries.createdAt))
        .limit(limit)
        .all();

      return rows.map(mapEntry);
    },

    async findEntryById(entryId) {
      return loadEntryByIdSync(entryId);
    },

    async createEntry(storeId, authorId, message) {
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      db.insert(storeGuestbookEntries)
        .values({
          id,
          storeId,
          authorId,
          message: message.trim(),
          isHidden: false,
          createdAt,
        })
        .run();

      const loaded = loadEntryByIdSync(id);
      if (!loaded) {
        throw new Error('Failed to load created guestbook entry');
      }
      return loaded;
    },

    async setEntryHidden(entryId, isHidden) {
      const existing = db
        .select({ id: storeGuestbookEntries.id })
        .from(storeGuestbookEntries)
        .where(eq(storeGuestbookEntries.id, entryId))
        .get();
      if (!existing) {
        return null;
      }

      db.update(storeGuestbookEntries)
        .set({ isHidden })
        .where(eq(storeGuestbookEntries.id, entryId))
        .run();

      return loadEntryByIdSync(entryId);
    },
  };
}
