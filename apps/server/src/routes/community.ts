import {
  COMMUNITY_TOPICS,
  type CommunityTopic,
  getDistrictAtPoint,
  MAX_TOPICS_PER_KIND,
  type OnlineHelperItem,
  STREET_ROOM_ID,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthRepository } from '../db/authRepository.js';
import { CommunityConstraintError, type CommunityRepository } from '../db/communityRepository.js';
import type { SafetyRepository } from '../db/safetyRepository.js';
import { requireAuth } from '../middleware/auth.js';
import type { PlayerRecord } from '../realtime/playerRegistry.js';
import { resolveActorIdentity } from '../services/guestIdentity.js';
import { createRateLimiter } from '../services/rateLimit.js';

const topicEnumSchema = z.enum(COMMUNITY_TOPICS);

const updateTopicsSchema = z.object({
  offer: z.array(topicEnumSchema).max(MAX_TOPICS_PER_KIND),
  need: z.array(topicEnumSchema).max(MAX_TOPICS_PER_KIND),
});

const helpersQuerySchema = z.object({
  topic: topicEnumSchema.optional(),
});

export interface CommunityRoutesOptions {
  authRepo: AuthRepository;
  communityRepo: CommunityRepository;
  safetyRepo: SafetyRepository;
  cookieSecret: string;
  listOnlineAuthenticatedPlayers?: () => PlayerRecord[];
  onUserTopicsUpdated?: (userId: string) => Promise<void> | void;
}

export function registerCommunityRoutes(
  app: FastifyInstance,
  options: CommunityRoutesOptions,
): void {
  const {
    authRepo,
    communityRepo,
    safetyRepo,
    cookieSecret,
    listOnlineAuthenticatedPlayers,
    onUserTopicsUpdated,
  } = options;

  const topicsWriteLimiter = createRateLimiter({ max: 20, windowMs: 60_000 });
  const helpersReadLimiter = createRateLimiter({ max: 60, windowMs: 60_000 });

  app.get('/api/profile/topics', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const [topics, helpfulRepliesCount] = await Promise.all([
      communityRepo.getUserTopics(user.id),
      communityRepo.countHelpfulRepliesForUser(user.id),
    ]);

    return {
      offer: topics.offer,
      need: topics.need,
      helpfulRepliesCount,
    };
  });

  app.put('/api/profile/topics', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const limit = topicsWriteLimiter.check(`topics:${user.id}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitas atualizações seguidas. Aguarde um instante.' });
    }

    const parsed = updateTopicsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: `Dados inválidos. Escolha temas válidos (máximo ${MAX_TOPICS_PER_KIND} por lista).`,
      });
    }

    try {
      const saved = await communityRepo.setUserTopics(user.id, parsed.data);
      const helpfulRepliesCount = await communityRepo.countHelpfulRepliesForUser(user.id);
      await onUserTopicsUpdated?.(user.id);

      return {
        offer: saved.offer,
        need: saved.need,
        helpfulRepliesCount,
      };
    } catch (error) {
      if (error instanceof CommunityConstraintError) {
        return reply.code(error.statusCode).send({ error: error.message });
      }
      throw error;
    }
  });

  app.get('/api/community/helpers', async (request, reply) => {
    const parsed = helpersQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Tema de ajuda inválido.' });
    }

    const identity = await resolveActorIdentity(request, reply, authRepo, cookieSecret, {
      autoMintGuest: false,
    });
    const callerKey = identity?.actorKey ?? null;

    const rateKey = `helpers:${callerKey ?? request.ip}`;
    if (!helpersReadLimiter.check(rateKey).allowed) {
      return reply.code(429).send({ error: 'Muitas consultas seguidas. Aguarde um instante.' });
    }

    const requestedTopic: CommunityTopic | null = parsed.data.topic ?? null;
    const onlinePlayers = listOnlineAuthenticatedPlayers?.() ?? [];
    const candidateUserIds = onlinePlayers
      .map((player) => player.authUser?.id)
      .filter((id): id is string => Boolean(id));

    const [topicsMap, helpfulCountsMap] = await Promise.all([
      communityRepo.getTopicsMap(candidateUserIds),
      communityRepo.getHelpfulCountsMap(candidateUserIds),
    ]);

    const helpers: OnlineHelperItem[] = [];
    for (const player of onlinePlayers) {
      const userId = player.authUser?.id;
      if (!userId) {
        continue;
      }
      if (callerKey && (player.actorKey === callerKey || userId === callerKey)) {
        continue;
      }
      if (callerKey) {
        const blocked = await safetyRepo.isBlockedBetween(callerKey, player.actorKey);
        if (blocked) {
          continue;
        }
      }

      const topics = topicsMap.get(userId) ?? { offer: [], need: [] };
      const matchesTopic = requestedTopic
        ? topics.offer.includes(requestedTopic)
        : topics.offer.length > 0;
      if (!matchesTopic) {
        continue;
      }

      helpers.push({
        actorKey: player.actorKey,
        userId,
        displayName: player.displayName,
        skin: player.skin,
        intentTag: player.intentTag,
        roomId: player.roomId,
        districtId:
          player.roomId === STREET_ROOM_ID
            ? getDistrictAtPoint({ x: player.x, y: player.y })
            : null,
        x: player.x,
        y: player.y,
        offerTopics: topics.offer,
        needTopics: topics.need,
        helpfulRepliesCount: helpfulCountsMap.get(userId) ?? 0,
      });
    }

    return {
      topic: requestedTopic,
      helpers,
    };
  });
}
