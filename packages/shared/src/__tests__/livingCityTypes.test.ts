import { describe, expect, it } from 'vitest';
import {
  EMOTE_DURATION_MS,
  EMOTE_ICONS,
  EMOTE_KINDS,
  EMOTE_LABELS,
  EMOTE_RATE_LIMIT_MAX,
  EMOTE_RATE_LIMIT_WINDOW_MS,
  FIRST_VISIT_MATCH_LIMIT,
  GUESTBOOK_MESSAGE_MAX,
  GUESTBOOK_MESSAGE_MIN,
  GUESTBOOK_PAGE_LIMIT,
  isValidEmoteKind,
} from '../index.js';

describe('Fase 3 — contratos de Cidade Viva', () => {
  it('expõe EMOTE_KINDS com labels, ícones, durações e type guard', () => {
    expect(EMOTE_KINDS).toEqual(['wave', 'clap', 'sit']);
    for (const kind of EMOTE_KINDS) {
      expect(EMOTE_LABELS[kind].trim().length).toBeGreaterThan(0);
      expect(EMOTE_ICONS[kind].trim().length).toBeGreaterThan(0);
      expect(isValidEmoteKind(kind)).toBe(true);
    }
    expect(EMOTE_DURATION_MS.wave).toBe(2500);
    expect(EMOTE_DURATION_MS.clap).toBe(2500);
    expect(EMOTE_DURATION_MS.sit).toBe(0);
    expect(isValidEmoteKind('dance')).toBe(false);
    expect(isValidEmoteKind('__proto__')).toBe(false);
  });

  it('expõe limites de emotes, livro de visitas e primeira visita', () => {
    expect(EMOTE_RATE_LIMIT_MAX).toBe(6);
    expect(EMOTE_RATE_LIMIT_WINDOW_MS).toBe(10_000);
    expect(GUESTBOOK_MESSAGE_MIN).toBe(3);
    expect(GUESTBOOK_MESSAGE_MAX).toBe(240);
    expect(GUESTBOOK_PAGE_LIMIT).toBe(50);
    expect(FIRST_VISIT_MATCH_LIMIT).toBe(3);
  });
});
