import { describe, expect, it } from 'vitest';
import {
  buildEventIcs,
  DEFAULT_NOTIFICATION_PREFERENCES,
  EVENT_DEFAULT_DURATION_MINUTES,
  EVENT_FORMAT_LABELS,
  EVENT_FORMATS,
  EVENT_REMINDER_LEAD_MINUTES,
  EVENT_TIMEZONE,
  EVENT_VENUE_KINDS,
  EVENT_VENUE_LABELS,
  EVENT_VOICE_CAPACITY_MAX,
  formatDateTimeSaoPaulo,
  isValidEventFormat,
  isValidEventVenueKind,
  isValidNotificationKind,
  normalizeEventStartsAtIso,
  type PlazaEventItem,
} from '../index.js';

describe('Fase 4 — contratos de encontros e geração .ics', () => {
  it('expõe formatos, locais, constantes e type guards em pt-BR', () => {
    expect(EVENT_TIMEZONE).toBe('America/Sao_Paulo');
    expect(EVENT_DEFAULT_DURATION_MINUTES).toBe(60);
    expect(EVENT_VOICE_CAPACITY_MAX).toBe(5);
    expect(EVENT_REMINDER_LEAD_MINUTES).toBe(60);

    for (const fmt of EVENT_FORMATS) {
      expect(EVENT_FORMAT_LABELS[fmt].length).toBeGreaterThan(0);
      expect(isValidEventFormat(fmt)).toBe(true);
    }
    for (const venue of EVENT_VENUE_KINDS) {
      expect(EVENT_VENUE_LABELS[venue].length).toBeGreaterThan(0);
      expect(isValidEventVenueKind(venue)).toBe(true);
    }
    expect(isValidEventFormat('palestra')).toBe(false);
    expect(isValidEventVenueKind('auditório')).toBe(false);
    expect(isValidNotificationKind('event_reminder')).toBe(true);
    expect(DEFAULT_NOTIFICATION_PREFERENCES.emailEventReminder).toBe(true);
  });

  it('normaliza YYYY-MM-DDTHH:mm em America/Sao_Paulo (-03:00) e formata pt-BR', () => {
    const normalized = normalizeEventStartsAtIso('2026-12-24T18:00');
    expect(normalized).toBe('2026-12-24T21:00:00.000Z');
    expect(normalizeEventStartsAtIso('2026-12-24T21:00:00.000Z')).toBe('2026-12-24T21:00:00.000Z');
    expect(normalizeEventStartsAtIso('invalido')).toBeNull();
    expect(formatDateTimeSaoPaulo('2026-12-24T21:00:00.000Z')).toContain('18:00');
  });

  it('gera arquivo RFC 5545 .ics válido com escaping e VALARM', () => {
    const event: PlazaEventItem = {
      id: 'ev-1',
      title: 'Roda de Marketing, Growth; SEO',
      description: 'Linha 1\nLinha 2, com ponto; e vírgula',
      category: 'Marketing',
      format: 'roda_tematica',
      topic: 'marketing',
      startsAt: '2026-12-24T21:00:00.000Z',
      durationMinutes: 90,
      timezone: EVENT_TIMEZONE,
      recurrence: null,
      venueKind: 'external',
      venueStoreSlug: null,
      venueLabel: 'Sala externa',
      externalUrl: 'https://meet.example.com/roda',
      rsvpCount: 6,
      createdBy: 'admin-1',
      createdAt: '2026-12-20T12:00:00.000Z',
    };

    const ics = buildEventIcs(event, 'https://saastown.local');
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('BEGIN:VEVENT\r\n');
    expect(ics).toContain('DTSTART:20261224T210000Z\r\n');
    expect(ics).toContain('DTEND:20261224T223000Z\r\n');
    expect(ics).toContain('SUMMARY:Roda de Marketing\\, Growth\\; SEO\r\n');
    expect(ics).toContain('DESCRIPTION:Linha 1\\nLinha 2\\, com ponto\\; e vírgula\r\n');
    expect(ics).toContain('LOCATION:Sala externa (https://meet.example.com/roda)\r\n');
    expect(ics).toContain('TRIGGER:-PT30M\r\n');
    expect(ics).toContain('END:VCALENDAR\r\n');
  });
});
