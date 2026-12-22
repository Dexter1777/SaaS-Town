import { describe, expect, it } from 'vitest';
import {
  BLOCK0_HEIGHT_PX,
  BLOCK0_WIDTH_PX,
  PLAYER_HITBOX,
  STREET_1_ID,
  STREET_1_LOT_COUNT,
  TILE_SIZE,
} from '../constants.js';
import {
  BLOCK0_LAYOUT,
  clampPositionToBounds,
  getFootHitbox,
  rectsOverlap,
  resolveMovementCollision,
} from '../mapLayout.js';
import { DEMO_STORE_SEEDS } from '../seeds.js';

const SOLID_RECTS = BLOCK0_LAYOUT.colliders.map((c) => c.rect);

describe('BLOCK0_LAYOUT', () => {
  it('uses 16x16 tiles and defines Rua 1 initial block with 6 lots', () => {
    expect(BLOCK0_LAYOUT.tileSize).toBe(TILE_SIZE);
    expect(BLOCK0_LAYOUT.streetId).toBe(STREET_1_ID);
    const street1Initial = BLOCK0_LAYOUT.lots.filter(
      (lot) => lot.streetId === STREET_1_ID && lot.blockIndex === 0,
    );
    expect(street1Initial).toHaveLength(STREET_1_LOT_COUNT);
    expect(BLOCK0_LAYOUT.worldBounds).toEqual({
      x: 0,
      y: 0,
      width: BLOCK0_WIDTH_PX,
      height: BLOCK0_HEIGHT_PX,
    });
  });

  it('places FlowCRM on lot 0, MailSpark on lot 2, and leaves 4 free lots', () => {
    const street1Initial = BLOCK0_LAYOUT.lots.filter(
      (lot) => lot.streetId === STREET_1_ID && lot.blockIndex === 0,
    );
    const byIndex = new Map(street1Initial.map((lot) => [lot.lotIndex, lot]));
    expect(byIndex.get(0)?.status).toBe('demo');
    expect(byIndex.get(0)?.storeSlug).toBe('flowcrm');
    expect(byIndex.get(2)?.status).toBe('demo');
    expect(byIndex.get(2)?.storeSlug).toBe('mailspark');

    const freeLots = street1Initial.filter((lot) => lot.status === 'free');
    expect(freeLots.map((lot) => lot.lotIndex)).toEqual([1, 3, 4, 5]);
    for (const lot of freeLots) {
      expect(lot.label).toBe('Lote Livre +');
    }
  });

  it('keeps spawn point strictly inside bounds and clear of every solid collider', () => {
    const spawnHitbox = getFootHitbox(BLOCK0_LAYOUT.spawn, PLAYER_HITBOX);
    expect(spawnHitbox.x).toBeGreaterThanOrEqual(0);
    expect(spawnHitbox.y).toBeGreaterThanOrEqual(0);
    expect(spawnHitbox.x + spawnHitbox.width).toBeLessThanOrEqual(BLOCK0_WIDTH_PX);
    expect(spawnHitbox.y + spawnHitbox.height).toBeLessThanOrEqual(BLOCK0_HEIGHT_PX);

    for (const collider of BLOCK0_LAYOUT.colliders) {
      expect(
        rectsOverlap(spawnHitbox, collider.rect),
        `Spawn overlaps collider ${collider.id}`,
      ).toBe(false);
    }
  });
});

describe('collision helpers', () => {
  it('detects rectangle overlaps accurately and treats touching edges as non-overlapping', () => {
    const a = { x: 10, y: 10, width: 20, height: 20 };
    expect(rectsOverlap(a, { x: 29, y: 29, width: 10, height: 10 })).toBe(true);
    expect(rectsOverlap(a, { x: 30, y: 10, width: 10, height: 10 })).toBe(false);
    expect(rectsOverlap(a, { x: 10, y: 30, width: 10, height: 10 })).toBe(false);
  });

  it('clamps foot position so the entire hitbox stays inside world bounds', () => {
    expect(clampPositionToBounds({ x: -50, y: -10 })).toEqual({
      x: PLAYER_HITBOX.width / 2,
      y: PLAYER_HITBOX.height,
    });
    expect(clampPositionToBounds({ x: 9999, y: 9999 })).toEqual({
      x: BLOCK0_WIDTH_PX - PLAYER_HITBOX.width / 2,
      y: BLOCK0_HEIGHT_PX,
    });
  });

  it('blocks direct entry into a building collider while allowing sliding along X', () => {
    const current = { x: 88, y: 169 };
    const desired = { x: 96, y: 162 }; // X is clear along facade, Y enters FlowCRM (y <= 160)
    const resolved = resolveMovementCollision(current, desired, SOLID_RECTS);

    expect(resolved.x).toBe(96);
    expect(resolved.y).toBe(169);
  });

  it('blocks walking through the parked red car and allows passing behind it', () => {
    const car = BLOCK0_LAYOUT.colliders.find((c) => c.id === 'car-red-west');
    expect(car).toBeDefined();

    const blocked = resolveMovementCollision({ x: 132, y: 290 }, { x: 132, y: 305 }, SOLID_RECTS);
    expect(blocked.y).toBe(290);

    const behind = resolveMovementCollision({ x: 120, y: 288 }, { x: 140, y: 288 }, SOLID_RECTS);
    expect(behind).toEqual({ x: 140, y: 288 });
  });
});

describe('DEMO_STORE_SEEDS', () => {
  it('marks all 4 seed stores as demo and never exposes couponCode', () => {
    expect(DEMO_STORE_SEEDS).toHaveLength(4);
    for (const seed of DEMO_STORE_SEEDS) {
      expect(seed.isDemo).toBe(true);
      expect('couponCode' in seed).toBe(false);
      expect('coupon_code' in seed).toBe(false);
    }
  });
});
