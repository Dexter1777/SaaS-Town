import {
  COMMUNITY_TOPIC_LABELS,
  EVENT_REMINDER_LEAD_MINUTES,
  formatDateTimeSaoPaulo,
  type NotificationItem,
} from '@saas-town/shared';
import type { AuthRepository } from '../db/authRepository.js';
import type { CommunityRepository } from '../db/communityRepository.js';
import type {
  NotificationRepository,
  PendingTopicNotificationRow,
} from '../db/notificationRepository.js';
import type { PlazaRepository } from '../db/plazaRepository.js';
import type { StoreRepository } from '../db/storeRepository.js';
import type { EmailService } from './emailService.js';
import type { NotificationService } from './notificationService.js';

const SCHEDULER_TIME_ZONE = 'America/Sao_Paulo';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;
const DEFAULT_INTERVAL_MS = 30 * 60 * 1000;

interface SaoPauloDateParts {
  dateKey: string;
  weekday: string;
  weekKey: string;
}

export function getSaoPauloDateParts(date: Date = new Date()): SaoPauloDateParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHEDULER_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const dateKey = `${year}-${month}-${day}`;

  // Calcula semana ISO a partir da data civil de America/Sao_Paulo
  const utcDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / ONE_DAY_MS + 1) / 7);
  const weekKey = `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;

  return { dateKey, weekday, weekKey };
}

export interface NotificationSchedulerOptions {
  notificationRepo: NotificationRepository;
  notificationService: NotificationService;
  authRepo: AuthRepository;
  communityRepo: CommunityRepository;
  plazaRepo: PlazaRepository;
  storeRepo: StoreRepository;
  emailService: EmailService;
  webUrl: string;
  intervalMs?: number;
  emitToUser?: (
    userId: string,
    payload: { notification: NotificationItem; unreadCount: number },
  ) => void;
}

export interface DigestRunResult {
  sentCount: number;
  skippedCount: number;
}

export interface NotificationScheduler {
  runDailyTopicDigest: (now?: Date) => Promise<DigestRunResult>;
  runWeeklyDigest: (
    now?: Date,
    opts?: { ignoreWeekdayCheck?: boolean },
  ) => Promise<DigestRunResult>;
  runEventReminders: (now?: Date, leadMinutes?: number) => Promise<DigestRunResult>;
  start: () => void;
  stop: () => void;
}

export function createNotificationScheduler(
  options: NotificationSchedulerOptions,
): NotificationScheduler {
  const {
    notificationRepo,
    notificationService,
    authRepo,
    communityRepo,
    plazaRepo,
    storeRepo,
    emailService,
    webUrl,
    emitToUser,
  } = options;
  const baseUrl = webUrl.replace(/\/+$/, '');
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  let timer: ReturnType<typeof setInterval> | null = null;

  const runDailyTopicDigest = async (now: Date = new Date()): Promise<DigestRunResult> => {
    const { dateKey } = getSaoPauloDateParts(now);
    const sinceIso = new Date(now.getTime() - ONE_DAY_MS).toISOString();
    const pending = await notificationRepo.listPendingTopicNotificationsSince(sinceIso);

    const byUser = new Map<string, PendingTopicNotificationRow[]>();
    for (const item of pending) {
      const list = byUser.get(item.userId) ?? [];
      list.push(item);
      byUser.set(item.userId, list);
    }

    let sentCount = 0;
    let skippedCount = 0;

    for (const [userId, items] of byUser.entries()) {
      const prefs = await notificationRepo.getPreferences(userId);
      if (!prefs.emailTopicDigest) {
        skippedCount += 1;
        continue;
      }

      const recipient = await authRepo.findUserById(userId);
      if (recipient?.status !== 'active') {
        skippedCount += 1;
        continue;
      }

      const idempotencyKey = `topic_digest:${userId}:${dateKey}`;
      const claimed = await notificationRepo.claimEmailDispatch(
        idempotencyKey,
        userId,
        'topic_digest',
        dateKey,
      );
      if (!claimed) {
        skippedCount += 1;
        continue;
      }

      const lines = items.slice(0, 10).map((entry) => {
        const label = entry.topic ? (COMMUNITY_TOPIC_LABELS[entry.topic] ?? entry.topic) : 'Geral';
        return `- [${label}] ${entry.body}`;
      });
      const moreCount =
        items.length > 10 ? `\n(+${items.length - 10} outros pedidos no Mural)` : '';

      try {
        await emailService.sendCommunityNotificationEmail({
          to: recipient.email,
          displayName: recipient.displayName,
          subject: `${items.length === 1 ? '1 novo pedido' : `${items.length} novos pedidos`} nos seus temas — SaaS Town`,
          body: [
            'Novos pedidos foram publicados nos temas em que você se ofereceu para ajudar:',
            '',
            ...lines,
            moreCount,
          ]
            .filter(Boolean)
            .join('\n'),
          ctaUrl: `${baseUrl}/`,
          unsubscribeUrl: notificationService.createUnsubscribeUrl(userId, 'topic_request'),
          unsubscribeAllUrl: notificationService.createUnsubscribeUrl(userId, 'all'),
        });
        sentCount += 1;
      } catch {
        await notificationRepo.releaseEmailDispatch(idempotencyKey);
        skippedCount += 1;
      }
    }

    return { sentCount, skippedCount };
  };

  const runWeeklyDigest = async (
    now: Date = new Date(),
    opts: { ignoreWeekdayCheck?: boolean } = {},
  ): Promise<DigestRunResult> => {
    const { weekday, weekKey } = getSaoPauloDateParts(now);
    if (!opts.ignoreWeekdayCheck && weekday !== 'Mon') {
      return { sentCount: 0, skippedCount: 0 };
    }

    const recipients = await notificationRepo.listUsersOptedIntoWeeklyDigest();
    if (recipients.length === 0) {
      return { sentCount: 0, skippedCount: 0 };
    }

    const [allRequests, allStores, allEvents] = await Promise.all([
      plazaRepo.listRequests(),
      storeRepo.listPublicStores(),
      plazaRepo.listEvents(),
    ]);

    const cutoffMs = now.getTime() - SEVEN_DAYS_MS;
    const recentStores = allStores.filter((store) => {
      if (store.isDemo || !store.approvedAt) {
        return false;
      }
      const approvedMs = Date.parse(store.approvedAt);
      return Number.isFinite(approvedMs) && approvedMs >= cutoffMs;
    });

    const nextEvent =
      allEvents
        .filter((ev) => {
          const ms = Date.parse(ev.startsAt);
          return Number.isFinite(ms) && ms >= now.getTime();
        })
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0] ?? null;

    let sentCount = 0;
    let skippedCount = 0;

    for (const recipient of recipients) {
      const idempotencyKey = `weekly_digest:${recipient.userId}:${weekKey}`;
      const claimed = await notificationRepo.claimEmailDispatch(
        idempotencyKey,
        recipient.userId,
        'weekly_digest',
        weekKey,
      );
      if (!claimed) {
        skippedCount += 1;
        continue;
      }

      const topics = await communityRepo.getUserTopics(recipient.userId);
      const userTopicSet = new Set([...topics.offer, ...topics.need]);
      const matchingRequests = allRequests
        .filter(
          (req) =>
            req.status === 'open' &&
            req.authorId !== recipient.userId &&
            (userTopicSet.size === 0 || userTopicSet.has(req.topic)),
        )
        .slice(0, 5);

      const sections: string[] = ['Aqui está o resumo semanal da comunidade SaaS Town:'];
      if (matchingRequests.length > 0) {
        sections.push(
          '',
          'Pedidos abertos nos seus temas:',
          ...matchingRequests.map(
            (req) => `- [${COMMUNITY_TOPIC_LABELS[req.topic] ?? req.topic}] ${req.title}`,
          ),
        );
      }
      if (recentStores.length > 0) {
        sections.push(
          '',
          'Novas lojas aprovadas na semana:',
          ...recentStores.slice(0, 5).map((store) => `- ${store.name}: ${store.tagline}`),
        );
      }
      if (nextEvent) {
        sections.push('', `Próximo encontro: ${nextEvent.title} (${nextEvent.startsAt})`);
      }

      try {
        await emailService.sendCommunityNotificationEmail({
          to: recipient.email,
          displayName: recipient.displayName,
          subject: `Resumo semanal (${weekKey}) — SaaS Town`,
          body: sections.join('\n'),
          ctaUrl: `${baseUrl}/`,
          unsubscribeUrl: notificationService.createUnsubscribeUrl(
            recipient.userId,
            'weekly_digest',
          ),
          unsubscribeAllUrl: notificationService.createUnsubscribeUrl(recipient.userId, 'all'),
        });
        sentCount += 1;
      } catch {
        await notificationRepo.releaseEmailDispatch(idempotencyKey);
        skippedCount += 1;
      }
    }

    return { sentCount, skippedCount };
  };

  const runEventReminders = async (
    now: Date = new Date(),
    leadMinutes: number = EVENT_REMINDER_LEAD_MINUTES,
  ): Promise<DigestRunResult> => {
    const windowStartMs = now.getTime();
    const windowEndMs = windowStartMs + Math.max(1, leadMinutes) * 60_000;
    const recipients = await plazaRepo.listUpcomingEventReminders(windowStartMs, windowEndMs);

    let sentCount = 0;
    let skippedCount = 0;

    for (const entry of recipients) {
      const idempotencyKey = `event_reminder:${entry.event.id}:${entry.userId}:${entry.event.startsAt}`;
      const claimed = await notificationRepo.claimEmailDispatch(
        idempotencyKey,
        entry.userId,
        'event_reminder',
        entry.event.startsAt.slice(0, 10),
      );
      if (!claimed) {
        skippedCount += 1;
        continue;
      }

      const whenLabel = `${formatDateTimeSaoPaulo(entry.event.startsAt)} (Horário de Brasília)`;
      const bodyLines = [
        `Seu encontro "${entry.event.title}" começa em breve!`,
        `Quando: ${whenLabel} · ${entry.event.durationMinutes} min`,
        `Local: ${entry.event.venueLabel}`,
        entry.event.externalUrl ? `Link externo: ${entry.event.externalUrl}` : '',
      ].filter(Boolean);

      const notification = await notificationRepo.createNotification({
        userId: entry.userId,
        kind: 'event_reminder',
        title: `Em breve: ${entry.event.title}`,
        body: `${whenLabel} · ${entry.event.venueLabel}`,
        referenceType: 'plaza_event',
        referenceId: entry.event.id,
        storeSlug: entry.event.venueStoreSlug,
        topic: entry.event.topic,
      });

      if (emitToUser) {
        const unreadCount = await notificationRepo.countUnread(entry.userId);
        emitToUser(entry.userId, { notification, unreadCount });
      }

      const prefs = await notificationRepo.getPreferences(entry.userId);
      if (!prefs.emailEventReminder) {
        sentCount += 1;
        continue;
      }

      try {
        await emailService.sendCommunityNotificationEmail({
          to: entry.email,
          displayName: entry.displayName,
          subject: `Lembrete: ${entry.event.title} — SaaS Town`,
          body: bodyLines.join('\n'),
          ctaUrl: entry.event.externalUrl || `${baseUrl}/`,
          unsubscribeUrl: notificationService.createUnsubscribeUrl(entry.userId, 'event_reminder'),
          unsubscribeAllUrl: notificationService.createUnsubscribeUrl(entry.userId, 'all'),
        });
        sentCount += 1;
      } catch {
        await notificationRepo.releaseEmailDispatch(idempotencyKey);
        skippedCount += 1;
      }
    }

    return { sentCount, skippedCount };
  };

  const start = (): void => {
    if (timer) {
      return;
    }
    timer = setInterval(() => {
      const now = new Date();
      void runDailyTopicDigest(now);
      void runWeeklyDigest(now);
      void runEventReminders(now);
    }, intervalMs);
    timer.unref();
  };

  const stop = (): void => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };

  return {
    runDailyTopicDigest,
    runWeeklyDigest,
    runEventReminders,
    start,
    stop,
  };
}
