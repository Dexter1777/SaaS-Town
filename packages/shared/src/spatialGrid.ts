import { CHAT_BUBBLE_MAX_LENGTH, DISPLAY_NAME_MAX_LENGTH } from './constants.js';
import type { Point } from './types.js';

export function isWithinRadius(a: Point, b: Point, radiusPx: number): boolean {
  if (radiusPx < 0) {
    return false;
  }
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy <= radiusPx * radiusPx;
}

/**
 * Grade espacial pura para consultas rápidas de proximidade (ex.: chat em raio de 320 px).
 */
export class SpatialGrid {
  private readonly cellSize: number;
  private readonly positions = new Map<string, Point>();
  private readonly actorCell = new Map<string, string>();
  private readonly cells = new Map<string, Set<string>>();

  constructor(cellSize = 160) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) {
      throw new Error('cellSize must be a positive finite number');
    }
    this.cellSize = cellSize;
  }

  get size(): number {
    return this.positions.size;
  }

  get(key: string): Point | undefined {
    const point = this.positions.get(key);
    return point ? { x: point.x, y: point.y } : undefined;
  }

  upsert(key: string, point: Point): void {
    const nextPoint: Point = { x: point.x, y: point.y };
    const nextCellKey = this.getCellKey(nextPoint.x, nextPoint.y);
    const prevCellKey = this.actorCell.get(key);

    if (prevCellKey !== undefined && prevCellKey !== nextCellKey) {
      const prevBucket = this.cells.get(prevCellKey);
      if (prevBucket) {
        prevBucket.delete(key);
        if (prevBucket.size === 0) {
          this.cells.delete(prevCellKey);
        }
      }
    }

    let nextBucket = this.cells.get(nextCellKey);
    if (!nextBucket) {
      nextBucket = new Set<string>();
      this.cells.set(nextCellKey, nextBucket);
    }
    nextBucket.add(key);

    this.actorCell.set(key, nextCellKey);
    this.positions.set(key, nextPoint);
  }

  remove(key: string): void {
    const cellKey = this.actorCell.get(key);
    if (cellKey !== undefined) {
      const bucket = this.cells.get(cellKey);
      if (bucket) {
        bucket.delete(key);
        if (bucket.size === 0) {
          this.cells.delete(cellKey);
        }
      }
      this.actorCell.delete(key);
    }
    this.positions.delete(key);
  }

  clear(): void {
    this.positions.clear();
    this.actorCell.clear();
    this.cells.clear();
  }

  queryRadius(center: Point, radiusPx: number): string[] {
    if (radiusPx < 0 || !Number.isFinite(radiusPx)) {
      return [];
    }

    const minCellX = Math.floor((center.x - radiusPx) / this.cellSize);
    const maxCellX = Math.floor((center.x + radiusPx) / this.cellSize);
    const minCellY = Math.floor((center.y - radiusPx) / this.cellSize);
    const maxCellY = Math.floor((center.y + radiusPx) / this.cellSize);

    const results: string[] = [];
    for (let cx = minCellX; cx <= maxCellX; cx += 1) {
      for (let cy = minCellY; cy <= maxCellY; cy += 1) {
        const bucket = this.cells.get(`${cx}:${cy}`);
        if (!bucket) continue;

        for (const key of bucket) {
          const point = this.positions.get(key);
          if (point && isWithinRadius(center, point, radiusPx)) {
            results.push(key);
          }
        }
      }
    }

    return results;
  }

  private getCellKey(x: number, y: number): string {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    return `${cx}:${cy}`;
  }
}

export function truncateBubbleText(text: string, maxLen: number = CHAT_BUBBLE_MAX_LENGTH): string {
  const normalized = text.trim().replace(/\s+/g, ' ');
  if (maxLen <= 0) {
    return '';
  }
  if (normalized.length <= maxLen) {
    return normalized;
  }
  if (maxLen === 1) {
    return '…';
  }

  const chars = Array.from(normalized);
  let sliceEnd = Math.min(chars.length, maxLen - 1);
  let prefix = chars.slice(0, sliceEnd).join('').trimEnd();
  while (prefix.length + 1 > maxLen && sliceEnd > 0) {
    sliceEnd -= 1;
    prefix = chars.slice(0, sliceEnd).join('').trimEnd();
  }
  return `${prefix}…`;
}

const LEETSPEAK_MAP: Record<string, string> = {
  '4': 'a',
  '3': 'e',
  '1': 'i',
  '0': 'o',
  '5': 's',
  '7': 't',
  '@': 'a',
};

const RESERVED_COLLAPSED_TERMS = [
  'admin',
  'administrador',
  'administrator',
  'moderador',
  'moderator',
  'staff',
  'suporte',
  'support',
  'saastown',
  'equipe',
] as const;

const RESERVED_NAME_REASON = 'Este apelido é reservado pela moderação.';

function cleanDisplayNameInput(raw: string): string {
  return raw
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapLeetspeak(value: string): string {
  let out = '';
  for (const ch of value) {
    out += LEETSPEAK_MAP[ch] ?? ch;
  }
  return out;
}

export function isReservedDisplayName(raw: string): boolean {
  const cleaned = cleanDisplayNameInput(raw);
  if (cleaned.length === 0) {
    return false;
  }

  const deaccented = cleaned.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const leet = mapLeetspeak(deaccented);

  const rawTokens = deaccented
    .replace(/@/g, 'a')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const leetTokens = leet.split(/[^a-z0-9]+/).filter(Boolean);
  const collapsedRaw = deaccented.replace(/@/g, 'a').replace(/[^a-z0-9]/g, '');
  const collapsedLeet = leet.replace(/[^a-z0-9]/g, '');

  // 'mod' só é bloqueado como palavra isolada, com sufixo numérico, ou forma colapsada exata
  // (evita falsos positivos como 'Modesto', 'Modelo' ou 'Amodio').
  if (
    leetTokens.includes('mod') ||
    rawTokens.some((token) => /^mod\d*$/.test(token)) ||
    collapsedLeet === 'mod' ||
    /^mod\d+$/.test(collapsedRaw)
  ) {
    return true;
  }

  for (const term of RESERVED_COLLAPSED_TERMS) {
    if (collapsedLeet.includes(term) || collapsedRaw.includes(term)) {
      return true;
    }
  }

  return false;
}

export function validateDisplayName(
  raw: string,
): { ok: true; value: string } | { ok: false; reason: string } {
  const cleaned = cleanDisplayNameInput(raw);
  if (cleaned.length === 0) {
    return { ok: false, reason: 'Informe um apelido.' };
  }
  if (
    Array.from(cleaned).length > DISPLAY_NAME_MAX_LENGTH ||
    cleaned.length > DISPLAY_NAME_MAX_LENGTH
  ) {
    return {
      ok: false,
      reason: `O apelido deve ter no máximo ${DISPLAY_NAME_MAX_LENGTH} caracteres.`,
    };
  }
  if (isReservedDisplayName(cleaned)) {
    return { ok: false, reason: RESERVED_NAME_REASON };
  }
  return { ok: true, value: cleaned };
}

export function sanitizeDisplayName(raw: string, fallback = 'Visitante'): string {
  const cleaned = cleanDisplayNameInput(raw);

  if (cleaned.length === 0 || isReservedDisplayName(cleaned)) {
    return fallback;
  }

  const chars = Array.from(cleaned);
  let end = Math.min(chars.length, DISPLAY_NAME_MAX_LENGTH);
  let result = chars.slice(0, end).join('').trim();
  while (result.length > DISPLAY_NAME_MAX_LENGTH && end > 0) {
    end -= 1;
    result = chars.slice(0, end).join('').trim();
  }

  if (result.length === 0 || isReservedDisplayName(result)) {
    return fallback;
  }
  return result;
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || /[\p{Cc}\s]/u.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}
