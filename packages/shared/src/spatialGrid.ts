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

export function sanitizeDisplayName(raw: string, fallback = 'Visitante'): string {
  const cleaned = raw
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length === 0) {
    return fallback;
  }

  const chars = Array.from(cleaned);
  let end = Math.min(chars.length, DISPLAY_NAME_MAX_LENGTH);
  let result = chars.slice(0, end).join('').trim();
  while (result.length > DISPLAY_NAME_MAX_LENGTH && end > 0) {
    end -= 1;
    result = chars.slice(0, end).join('').trim();
  }

  return result.length > 0 ? result : fallback;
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
