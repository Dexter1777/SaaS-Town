export const EVENT_TIMEZONE = 'America/Sao_Paulo';
export const EVENT_DEFAULT_DURATION_MINUTES = 60;
export const EVENT_MIN_DURATION_MINUTES = 15;
export const EVENT_MAX_DURATION_MINUTES = 480;
export const EVENT_VOICE_CAPACITY_MAX = 5;
export const EVENT_REMINDER_LEAD_MINUTES = 60;

export const EVENT_FORMATS = ['roda_tematica', 'clinica_produto', 'encontro_comunidade'] as const;

export type EventFormat = (typeof EVENT_FORMATS)[number];

export const EVENT_FORMAT_LABELS: Record<EventFormat, string> = {
  roda_tematica: 'Roda temática',
  clinica_produto: 'Clínica de produto',
  encontro_comunidade: 'Encontro da comunidade',
};

export const EVENT_VENUE_KINDS = [
  'plaza_mesa_1',
  'plaza_mesa_2',
  'store_office',
  'external',
] as const;

export type EventVenueKind = (typeof EVENT_VENUE_KINDS)[number];

export const EVENT_VENUE_LABELS: Record<EventVenueKind, string> = {
  plaza_mesa_1: 'Mesa de Voz 1 (Praça)',
  plaza_mesa_2: 'Mesa de Voz 2 (Praça)',
  store_office: 'Escritório de loja',
  external: 'Sala externa',
};

const EVENT_FORMAT_SET: ReadonlySet<string> = new Set(EVENT_FORMATS);
const EVENT_VENUE_KIND_SET: ReadonlySet<string> = new Set(EVENT_VENUE_KINDS);

export function isValidEventFormat(raw: string): raw is EventFormat {
  return EVENT_FORMAT_SET.has(raw);
}

export function isValidEventVenueKind(raw: string): raw is EventVenueKind {
  return EVENT_VENUE_KIND_SET.has(raw);
}

export function resolveEventVenueLabel(
  venueKind: EventVenueKind,
  storeNameOrSlug?: string | null,
): string {
  if (venueKind === 'store_office' && storeNameOrSlug?.trim()) {
    return `Escritório · ${storeNameOrSlug.trim()}`;
  }
  return EVENT_VENUE_LABELS[venueKind];
}
