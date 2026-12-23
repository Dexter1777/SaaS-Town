import {
  type CommunityTopic,
  isValidCommunityTopic,
  MAX_TOPICS_PER_KIND,
  type UserTopicsProfile,
} from '@saas-town/shared';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { plazaRequestReplies, plazaRequests, userTopics } from './schema.js';

export class CommunityConstraintError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'CommunityConstraintError';
    this.statusCode = statusCode;
  }
}

export interface CommunityRepository {
  getUserTopics(userId: string): Promise<UserTopicsProfile>;
  setUserTopics(userId: string, input: UserTopicsProfile): Promise<UserTopicsProfile>;
  countHelpfulRepliesForUser(userId: string): Promise<number>;
  getHelpfulCountsMap(userIds: string[]): Promise<Map<string, number>>;
  getTopicsMap(userIds: string[]): Promise<Map<string, UserTopicsProfile>>;
}

function normalizeTopicList(raw: readonly string[]): CommunityTopic[] {
  const unique: CommunityTopic[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const trimmed = item.trim();
    if (!isValidCommunityTopic(trimmed)) {
      throw new CommunityConstraintError(`Tema invalido: ${trimmed}`, 400);
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      unique.push(trimmed);
    }
  }
  if (unique.length > MAX_TOPICS_PER_KIND) {
    throw new CommunityConstraintError(
      `Selecione no maximo ${MAX_TOPICS_PER_KIND} temas por lista.`,
      400,
    );
  }
  return unique;
}

export function createSqliteCommunityRepository(db: AppDatabase): CommunityRepository {
  const readTopicsMapSync = (userIds: string[]): Map<string, UserTopicsProfile> => {
    const map = new Map<string, UserTopicsProfile>();
    if (userIds.length === 0) {
      return map;
    }

    const rows = db
      .select({
        userId: userTopics.userId,
        topic: userTopics.topic,
        kind: userTopics.kind,
      })
      .from(userTopics)
      .where(inArray(userTopics.userId, userIds))
      .orderBy(asc(userTopics.createdAt), asc(userTopics.topic))
      .all();

    for (const row of rows) {
      if (!isValidCommunityTopic(row.topic)) {
        continue;
      }
      let entry = map.get(row.userId);
      if (!entry) {
        entry = { offer: [], need: [] };
        map.set(row.userId, entry);
      }
      if (row.kind === 'offer') {
        entry.offer.push(row.topic);
      } else if (row.kind === 'need') {
        entry.need.push(row.topic);
      }
    }

    return map;
  };

  const readHelpfulCountsMapSync = (userIds: string[]): Map<string, number> => {
    const map = new Map<string, number>();
    if (userIds.length === 0) {
      return map;
    }

    const rows = db
      .select({
        authorId: plazaRequestReplies.authorId,
        total: sql<number>`count(*)`,
      })
      .from(plazaRequestReplies)
      .innerJoin(plazaRequests, eq(plazaRequests.id, plazaRequestReplies.requestId))
      .where(
        and(
          inArray(plazaRequestReplies.authorId, userIds),
          eq(plazaRequestReplies.isHelpful, true),
          eq(plazaRequestReplies.isHidden, false),
          eq(plazaRequests.isHidden, false),
          ne(plazaRequestReplies.authorId, plazaRequests.authorId),
        ),
      )
      .groupBy(plazaRequestReplies.authorId)
      .all();

    for (const row of rows) {
      map.set(row.authorId, Number(row.total));
    }
    return map;
  };

  return {
    async getUserTopics(userId) {
      const trimmed = userId.trim();
      if (!trimmed) {
        return { offer: [], need: [] };
      }
      return readTopicsMapSync([trimmed]).get(trimmed) ?? { offer: [], need: [] };
    },

    async setUserTopics(userId, input) {
      const trimmed = userId.trim();
      const offer = normalizeTopicList(input.offer);
      const need = normalizeTopicList(input.need);
      const now = new Date().toISOString();

      db.transaction((tx) => {
        tx.delete(userTopics).where(eq(userTopics.userId, trimmed)).run();
        for (const topic of offer) {
          tx.insert(userTopics)
            .values({
              userId: trimmed,
              topic,
              kind: 'offer',
              createdAt: now,
            })
            .run();
        }
        for (const topic of need) {
          tx.insert(userTopics)
            .values({
              userId: trimmed,
              topic,
              kind: 'need',
              createdAt: now,
            })
            .run();
        }
      });

      return { offer, need };
    },

    async countHelpfulRepliesForUser(userId) {
      const trimmed = userId.trim();
      if (!trimmed) {
        return 0;
      }
      return readHelpfulCountsMapSync([trimmed]).get(trimmed) ?? 0;
    },

    async getHelpfulCountsMap(userIds) {
      const unique = Array.from(new Set(userIds.map((id) => id.trim()).filter(Boolean)));
      return readHelpfulCountsMapSync(unique);
    },

    async getTopicsMap(userIds) {
      const unique = Array.from(new Set(userIds.map((id) => id.trim()).filter(Boolean)));
      return readTopicsMapSync(unique);
    },
  };
}
