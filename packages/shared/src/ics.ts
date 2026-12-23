import { EVENT_DEFAULT_DURATION_MINUTES, EVENT_TIMEZONE } from './eventTypes.js';
import type { PlazaEventItem } from './plazaTypes.js';

/**
 * Normaliza uma string de data/hora para ISO UTC.
 * Inputs no formato local `YYYY-MM-DDTHH:mm` (sem offset) são interpretados em
 * America/Sao_Paulo (`-03:00`) para evitar desvios entre navegador e servidor.
 */
export function normalizeEventStartsAtIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  let candidate = trimmed;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    candidate = `${trimmed}:00-03:00`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    candidate = `${trimmed}-03:00`;
  }

  const parsedMs = Date.parse(candidate);
  if (!Number.isFinite(parsedMs)) {
    return null;
  }
  return new Date(parsedMs).toISOString();
}

export function formatDateTimeSaoPaulo(iso: string): string {
  const parsedMs = Date.parse(iso);
  if (!Number.isFinite(parsedMs)) {
    return iso;
  }
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: EVENT_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(parsedMs));
}

function formatIcsUtcTimestamp(date: Date): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mi = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}T${hh}${mi}${ss}Z`;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function buildEventIcs(event: PlazaEventItem, webUrl = 'http://localhost:5173'): string {
  const startMs = Date.parse(event.startsAt);
  const startDate = Number.isFinite(startMs) ? new Date(startMs) : new Date();
  const durationMinutes =
    Number.isFinite(event.durationMinutes) && event.durationMinutes > 0
      ? event.durationMinutes
      : EVENT_DEFAULT_DURATION_MINUTES;
  const endDate = new Date(startDate.getTime() + durationMinutes * 60_000);
  const nowDate = new Date();
  const eventUrl = event.externalUrl || webUrl.replace(/\/+$/, '');
  const location = event.externalUrl
    ? `${event.venueLabel} (${event.externalUrl})`
    : event.venueLabel;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SaaS Town//Encontros da Comunidade//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(event.id)}@saastown.local`,
    `DTSTAMP:${formatIcsUtcTimestamp(nowDate)}`,
    `DTSTART:${formatIcsUtcTimestamp(startDate)}`,
    `DTEND:${formatIcsUtcTimestamp(endDate)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `DESCRIPTION:${escapeIcsText(event.description)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `URL:${escapeIcsText(eventUrl)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Em 30 min: ${event.title}`)}`,
    'TRIGGER:-PT30M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ];

  return lines.join('\r\n');
}
