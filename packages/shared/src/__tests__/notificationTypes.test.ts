import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  isValidNotificationKind,
  isValidUnsubscribeScope,
  NOTIFICATION_KIND_LABELS,
  NOTIFICATION_KINDS,
  NOTIFICATIONS_MAX_LIMIT,
  PLAZA_BILLBOARD_SLOT_ID,
  UNANSWERED_BILLBOARD_HOURS,
  UNSUBSCRIBE_SCOPES,
} from '../index.js';

describe('Fase 2 — contratos de notificações', () => {
  it('expõe NOTIFICATION_KINDS com labels pt-BR', () => {
    expect(NOTIFICATION_KINDS).toEqual([
      'plaza_reply',
      'store_question',
      'store_question_answer',
      'topic_request',
      'event_reminder',
    ]);
    for (const kind of NOTIFICATION_KINDS) {
      expect(NOTIFICATION_KIND_LABELS[kind].trim().length).toBeGreaterThan(0);
      expect(isValidNotificationKind(kind)).toBe(true);
    }
    expect(isValidNotificationKind('weekly_digest')).toBe(false);
    expect(isValidNotificationKind('__proto__')).toBe(false);
  });

  it('expõe UNSUBSCRIBE_SCOPES e type guard corretamente', () => {
    expect(UNSUBSCRIBE_SCOPES).toEqual([
      'plaza_reply',
      'store_question',
      'store_question_answer',
      'topic_request',
      'event_reminder',
      'weekly_digest',
      'all',
    ]);
    for (const scope of UNSUBSCRIBE_SCOPES) {
      expect(isValidUnsubscribeScope(scope)).toBe(true);
    }
    expect(isValidUnsubscribeScope('invalid')).toBe(false);
  });

  it('mantém resumo semanal desligado por padrão e constantes corretas', () => {
    expect(DEFAULT_NOTIFICATION_PREFERENCES).toEqual({
      emailPlazaReply: true,
      emailStoreQuestion: true,
      emailStoreQuestionAnswer: true,
      emailTopicDigest: true,
      emailWeeklyDigest: false,
      emailEventReminder: true,
    });
    expect(UNANSWERED_BILLBOARD_HOURS).toBe(48);
    expect(PLAZA_BILLBOARD_SLOT_ID).toBe('bb-tower-east-plaza');
    expect(NOTIFICATIONS_MAX_LIMIT).toBe(50);
  });
});
