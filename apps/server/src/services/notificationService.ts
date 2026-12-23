import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  COMMUNITY_TOPIC_LABELS,
  isValidUnsubscribeScope,
  type NotificationItem,
  type PlazaRequestItem,
  type PlazaRequestReplyItem,
  type UnsubscribeScope,
} from '@saas-town/shared';
import type { AuthRepository } from '../db/authRepository.js';
import type { NotificationRepository } from '../db/notificationRepository.js';
import type { SafetyRepository } from '../db/safetyRepository.js';
import type { EmailService } from './emailService.js';

const UNSUBSCRIBE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface UnsubscribeTokenPayload {
  u: string;
  s: UnsubscribeScope;
  exp: number;
}

export function createUnsubscribeToken(
  userId: string,
  scope: UnsubscribeScope,
  secret: string,
  nowMs: number = Date.now(),
): string {
  const payload: UnsubscribeTokenPayload = {
    u: userId,
    s: scope,
    exp: nowMs + UNSUBSCRIBE_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', `unsub:${secret}`).update(encoded).digest('hex');
  return `${encoded}.${sig}`;
}

export function verifyUnsubscribeToken(
  token: string | undefined | null,
  secret: string,
  nowMs: number = Date.now(),
): { userId: string; scope: UnsubscribeScope } | null {
  if (!token || !secret) {
    return null;
  }
  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0 || dotIndex !== token.lastIndexOf('.')) {
    return null;
  }
  const encoded = token.slice(0, dotIndex);
  const providedHex = token.slice(dotIndex + 1);
  if (!/^[a-f0-9]{64}$/i.test(providedHex)) {
    return null;
  }

  const expectedHex = createHmac('sha256', `unsub:${secret}`).update(encoded).digest('hex');
  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<UnsubscribeTokenPayload>;
    if (
      typeof parsed.u !== 'string' ||
      !parsed.u.trim() ||
      typeof parsed.s !== 'string' ||
      !isValidUnsubscribeScope(parsed.s) ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= nowMs
    ) {
      return null;
    }
    return { userId: parsed.u, scope: parsed.s };
  } catch {
    return null;
  }
}

export function buildUnsubscribeUrl(webUrl: string, token: string): string {
  const base = webUrl.replace(/\/+$/, '');
  return `${base}/cancelar-notificacoes?token=${encodeURIComponent(token)}`;
}

function truncatePreview(text: string, maxLen = 140): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

export interface NotificationServiceOptions {
  notificationRepo: NotificationRepository;
  authRepo: AuthRepository;
  safetyRepo: SafetyRepository;
  emailService: EmailService;
  cookieSecret: string;
  webUrl: string;
  emitToUser?: (
    userId: string,
    payload: { notification: NotificationItem; unreadCount: number },
  ) => void;
}

export interface NotificationService {
  createUnsubscribeUrl: (userId: string, scope: UnsubscribeScope) => string;
  notifyPlazaReply: (input: {
    request: PlazaRequestItem;
    reply: PlazaRequestReplyItem;
  }) => Promise<void>;
  notifyStoreQuestion: (input: {
    storeId: number;
    storeSlug: string;
    storeName: string;
    storeOwnerId: string | null;
    questionId: string;
    authorId: string;
    authorName: string;
    message: string;
  }) => Promise<void>;
  notifyStoreQuestionAnswer: (input: {
    questionId: string;
    questionAuthorId: string;
    storeOwnerId: string | null;
    storeName: string;
    storeSlug: string | null;
    answer: string;
  }) => Promise<void>;
  notifyTopicNewRequest: (input: { request: PlazaRequestItem }) => Promise<void>;
}

export function createNotificationService(
  options: NotificationServiceOptions,
): NotificationService {
  const { notificationRepo, authRepo, safetyRepo, emailService, cookieSecret, webUrl, emitToUser } =
    options;
  const baseUrl = webUrl.replace(/\/+$/, '');

  const makeUnsubUrl = (userId: string, scope: UnsubscribeScope): string =>
    buildUnsubscribeUrl(baseUrl, createUnsubscribeToken(userId, scope, cookieSecret));

  const pushInApp = async (userId: string, notification: NotificationItem): Promise<void> => {
    if (!emitToUser) {
      return;
    }
    const unreadCount = await notificationRepo.countUnread(userId);
    emitToUser(userId, { notification, unreadCount });
  };

  const sendDirectEmailIfAllowed = async (params: {
    userId: string;
    idempotencyKey: string;
    jobKind: string;
    scope: UnsubscribeScope;
    subject: string;
    body: string;
    ctaUrl?: string;
  }): Promise<void> => {
    const recipient = await authRepo.findUserById(params.userId);
    if (recipient?.status !== 'active') {
      return;
    }
    const periodKey = new Date().toISOString().slice(0, 10);
    const claimed = await notificationRepo.claimEmailDispatch(
      params.idempotencyKey,
      params.userId,
      params.jobKind,
      periodKey,
    );
    if (!claimed) {
      return;
    }
    try {
      await emailService.sendCommunityNotificationEmail({
        to: recipient.email,
        displayName: recipient.displayName,
        subject: params.subject,
        body: params.body,
        ctaUrl: params.ctaUrl,
        unsubscribeUrl: makeUnsubUrl(params.userId, params.scope),
        unsubscribeAllUrl: makeUnsubUrl(params.userId, 'all'),
      });
    } catch {
      await notificationRepo.releaseEmailDispatch(params.idempotencyKey);
    }
  };

  return {
    createUnsubscribeUrl: makeUnsubUrl,

    async notifyPlazaReply({ request, reply }) {
      if (reply.authorId === request.authorId) {
        return;
      }
      if (await safetyRepo.isBlockedBetween(request.authorId, reply.authorId)) {
        return;
      }

      const title = `Nova resposta no seu pedido "${truncatePreview(request.title, 60)}"`;
      const body = `${reply.authorName}: ${truncatePreview(reply.message, 140)}`;
      const notification = await notificationRepo.createNotification({
        userId: request.authorId,
        kind: 'plaza_reply',
        title,
        body,
        referenceType: 'plaza_request',
        referenceId: request.id,
        storeSlug: reply.storeSlug ?? null,
        topic: request.topic,
      });
      await pushInApp(request.authorId, notification);

      const prefs = await notificationRepo.getPreferences(request.authorId);
      if (prefs.emailPlazaReply) {
        await sendDirectEmailIfAllowed({
          userId: request.authorId,
          idempotencyKey: `direct:plaza_reply:${reply.id}:${request.authorId}`,
          jobKind: 'plaza_reply',
          scope: 'plaza_reply',
          subject: `${title} — SaaS Town`,
          body: `${reply.authorName} respondeu ao seu pedido no Mural de Ajuda:\n\n"${reply.message}"`,
          ctaUrl: `${baseUrl}/`,
        });
      }
    },

    async notifyStoreQuestion(input) {
      if (!input.storeOwnerId || input.storeOwnerId === input.authorId) {
        return;
      }
      if (await safetyRepo.isBlockedBetween(input.storeOwnerId, input.authorId)) {
        return;
      }

      const title = `Nova pergunta em ${input.storeName}`;
      const body = `${input.authorName}: ${truncatePreview(input.message, 140)}`;
      const notification = await notificationRepo.createNotification({
        userId: input.storeOwnerId,
        kind: 'store_question',
        title,
        body,
        referenceType: 'store_question',
        referenceId: input.questionId,
        storeSlug: input.storeSlug,
        topic: null,
      });
      await pushInApp(input.storeOwnerId, notification);

      const prefs = await notificationRepo.getPreferences(input.storeOwnerId);
      if (prefs.emailStoreQuestion) {
        await sendDirectEmailIfAllowed({
          userId: input.storeOwnerId,
          idempotencyKey: `direct:store_question:${input.questionId}:${input.storeOwnerId}`,
          jobKind: 'store_question',
          scope: 'store_question',
          subject: `${title} — SaaS Town`,
          body: `${input.authorName} fez uma pergunta pública na sua loja ${input.storeName}:\n\n"${input.message}"`,
          ctaUrl: `${baseUrl}/loja/${encodeURIComponent(input.storeSlug)}`,
        });
      }
    },

    async notifyStoreQuestionAnswer(input) {
      if (!input.storeOwnerId || input.storeOwnerId === input.questionAuthorId) {
        return;
      }
      if (await safetyRepo.isBlockedBetween(input.storeOwnerId, input.questionAuthorId)) {
        return;
      }

      const title = `${input.storeName} respondeu à sua pergunta`;
      const body = truncatePreview(input.answer, 140);
      const notification = await notificationRepo.createNotification({
        userId: input.questionAuthorId,
        kind: 'store_question_answer',
        title,
        body,
        referenceType: 'store',
        referenceId: input.questionId,
        storeSlug: input.storeSlug,
        topic: null,
      });
      await pushInApp(input.questionAuthorId, notification);

      const prefs = await notificationRepo.getPreferences(input.questionAuthorId);
      if (prefs.emailStoreQuestionAnswer) {
        await sendDirectEmailIfAllowed({
          userId: input.questionAuthorId,
          idempotencyKey: `direct:store_question_answer:${input.questionId}:${input.questionAuthorId}`,
          jobKind: 'store_question_answer',
          scope: 'store_question_answer',
          subject: `${title} — SaaS Town`,
          body: `A loja ${input.storeName} respondeu à sua pergunta:\n\n"${input.answer}"`,
          ctaUrl: input.storeSlug
            ? `${baseUrl}/loja/${encodeURIComponent(input.storeSlug)}`
            : baseUrl,
        });
      }
    },

    async notifyTopicNewRequest({ request }) {
      const recipients = await notificationRepo.listUsersOfferingTopic(
        request.topic,
        request.authorId,
      );
      if (recipients.length === 0) {
        return;
      }

      const topicLabel = COMMUNITY_TOPIC_LABELS[request.topic] ?? request.topic;
      const title = `Novo pedido em ${topicLabel}`;
      const body = `${request.authorName}: ${truncatePreview(request.title, 120)}`;

      for (const recipient of recipients) {
        if (await safetyRepo.isBlockedBetween(recipient.userId, request.authorId)) {
          continue;
        }
        const notification = await notificationRepo.createNotification({
          userId: recipient.userId,
          kind: 'topic_request',
          title,
          body,
          referenceType: 'plaza_request',
          referenceId: request.id,
          storeSlug: null,
          topic: request.topic,
        });
        await pushInApp(recipient.userId, notification);
      }
    },
  };
}
