import { describe, expect, it } from 'vitest';
import {
  INTERIOR_HEIGHT_PX,
  INTERIOR_WIDTH_PX,
  PHASE1_INTERIOR_STORE_SLUG,
  PLAYER_HITBOX,
  STREET_ROOM_ID,
  TILE_SIZE,
} from '../constants.js';
import {
  FLOWCRM_INTERIOR_LAYOUT,
  getRoomCollisionContext,
  getStoreInteriorLayout,
} from '../interiorLayout.js';
import {
  BLOCK0_LAYOUT,
  getFootHitbox,
  rectsOverlap,
  resolveMovementCollision,
} from '../mapLayout.js';
import { DEMO_STORE_SEEDS } from '../seeds.js';
import { storeRoomId } from '../socketEvents.js';
import { isSafeHttpUrl } from '../spatialGrid.js';
import type { Point } from '../types.js';

const INTERIOR_SOLIDS = FLOWCRM_INTERIOR_LAYOUT.colliders.map((c) => c.rect);

function walkStepByStep(start: Point, target: Point, stepPx = 4): Point {
  let current = { ...start };
  const maxSteps = 200;
  for (let i = 0; i < maxSteps; i += 1) {
    const dx = target.x - current.x;
    const dy = target.y - current.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0.001) {
      break;
    }
    const move = Math.min(stepPx, dist);
    const desired = {
      x: current.x + (dx / dist) * move,
      y: current.y + (dy / dist) * move,
    };
    const next = resolveMovementCollision(
      current,
      desired,
      INTERIOR_SOLIDS,
      FLOWCRM_INTERIOR_LAYOUT.worldBounds,
      PLAYER_HITBOX,
    );
    if (next.x === current.x && next.y === current.y) {
      break;
    }
    current = next;
  }
  return current;
}

describe('FLOWCRM_INTERIOR_LAYOUT', () => {
  it('defines a 30x20 tile (480x320 px) interior for FlowCRM', () => {
    expect(FLOWCRM_INTERIOR_LAYOUT.storeSlug).toBe(PHASE1_INTERIOR_STORE_SLUG);
    expect(FLOWCRM_INTERIOR_LAYOUT.tileSize).toBe(TILE_SIZE);
    expect(FLOWCRM_INTERIOR_LAYOUT.worldBounds).toEqual({
      x: 0,
      y: 0,
      width: INTERIOR_WIDTH_PX,
      height: INTERIOR_HEIGHT_PX,
    });
  });

  it('places spawn inside worldBounds and completely clear of all colliders', () => {
    const spawnBox = getFootHitbox(FLOWCRM_INTERIOR_LAYOUT.spawn, PLAYER_HITBOX);
    expect(spawnBox.x).toBeGreaterThanOrEqual(0);
    expect(spawnBox.y).toBeGreaterThanOrEqual(0);
    expect(spawnBox.x + spawnBox.width).toBeLessThanOrEqual(INTERIOR_WIDTH_PX);
    expect(spawnBox.y + spawnBox.height).toBeLessThanOrEqual(INTERIOR_HEIGHT_PX);

    for (const collider of FLOWCRM_INTERIOR_LAYOUT.colliders) {
      expect(rectsOverlap(spawnBox, collider.rect), `Spawn overlaps collider ${collider.id}`).toBe(
        false,
      );
    }
  });

  it('allows walking from Showroom into Office through the center doorway', () => {
    const startShowroom: Point = { x: 240, y: 156 };
    const targetOffice: Point = { x: 240, y: 100 };

    const reached = walkStepByStep(startShowroom, targetOffice);
    expect(reached.x).toBeCloseTo(targetOffice.x, 3);
    expect(reached.y).toBeCloseTo(targetOffice.y, 3);
    expect(reached.y).toBeLessThan(FLOWCRM_INTERIOR_LAYOUT.partitionY);
  });

  it('blocks walking straight through the left and right glass partition walls', () => {
    const leftAttempt = walkStepByStep({ x: 120, y: 156 }, { x: 120, y: 80 });
    expect(leftAttempt.y).toBeGreaterThanOrEqual(128 + PLAYER_HITBOX.height);

    const rightAttempt = walkStepByStep({ x: 340, y: 156 }, { x: 340, y: 80 });
    expect(rightAttempt.y).toBeGreaterThanOrEqual(128 + PLAYER_HITBOX.height);
  });

  it('keeps all hotspots inside worldBounds with unobstructed interaction points', () => {
    expect(FLOWCRM_INTERIOR_LAYOUT.hotspots.length).toBeGreaterThanOrEqual(7);

    const bounds = FLOWCRM_INTERIOR_LAYOUT.worldBounds;
    for (const hotspot of FLOWCRM_INTERIOR_LAYOUT.hotspots) {
      expect(hotspot.rect.x).toBeGreaterThanOrEqual(bounds.x);
      expect(hotspot.rect.y).toBeGreaterThanOrEqual(bounds.y);
      expect(hotspot.rect.x + hotspot.rect.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(hotspot.rect.y + hotspot.rect.height).toBeLessThanOrEqual(bounds.y + bounds.height);

      const interactBox = getFootHitbox(
        { x: hotspot.interactX, y: hotspot.interactY },
        PLAYER_HITBOX,
      );
      expect(interactBox.x).toBeGreaterThanOrEqual(bounds.x);
      expect(interactBox.y).toBeGreaterThanOrEqual(bounds.y);
      expect(interactBox.x + interactBox.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(interactBox.y + interactBox.height).toBeLessThanOrEqual(bounds.y + bounds.height);

      for (const collider of FLOWCRM_INTERIOR_LAYOUT.colliders) {
        expect(
          rectsOverlap(interactBox, collider.rect),
          `Hotspot ${hotspot.id} interact point overlaps collider ${collider.id}`,
        ).toBe(false);
      }
    }
  });
});

describe('getRoomCollisionContext', () => {
  it('returns canonical street and store interior contexts and null for invalid store slugs', () => {
    const streetCtx = getRoomCollisionContext(STREET_ROOM_ID);
    expect(streetCtx).not.toBeNull();
    expect(streetCtx?.bounds).toEqual(BLOCK0_LAYOUT.worldBounds);
    expect(streetCtx?.spawn).toEqual(BLOCK0_LAYOUT.spawn);
    expect(streetCtx?.colliders).toEqual(BLOCK0_LAYOUT.colliders);

    const flowCtx = getRoomCollisionContext(storeRoomId('flowcrm'));
    expect(flowCtx).not.toBeNull();
    expect(flowCtx?.bounds).toEqual(FLOWCRM_INTERIOR_LAYOUT.worldBounds);
    expect(flowCtx?.spawn).toEqual(FLOWCRM_INTERIOR_LAYOUT.spawn);
    expect(flowCtx?.colliders).toEqual(FLOWCRM_INTERIOR_LAYOUT.colliders);

    const genericCtx = getRoomCollisionContext(storeRoomId('meu-saas'));
    expect(genericCtx).not.toBeNull();
    expect(genericCtx?.bounds).toEqual(FLOWCRM_INTERIOR_LAYOUT.worldBounds);
    expect(genericCtx?.spawn).toEqual(FLOWCRM_INTERIOR_LAYOUT.spawn);

    expect(getRoomCollisionContext(storeRoomId('Invalid Slug!'))).toBeNull();
    expect(getStoreInteriorLayout('flowcrm')).toBe(FLOWCRM_INTERIOR_LAYOUT);
    expect(getStoreInteriorLayout('INVALID_SLUG')).toBeNull();
    expect(getStoreInteriorLayout('')).toBeNull();
  });
});

describe('DEMO_STORE_SEEDS Phase 1 enrichments', () => {
  it('provides 3 highlights, safe URLs, and interior flag only for FlowCRM', () => {
    for (const seed of DEMO_STORE_SEEDS) {
      expect(seed.highlights).toHaveLength(3);
      for (const item of seed.highlights) {
        expect(item.trim().length).toBeGreaterThan(10);
      }
      expect(isSafeHttpUrl(seed.websiteUrl)).toBe(true);
      if (seed.demoUrl !== null) {
        expect(isSafeHttpUrl(seed.demoUrl)).toBe(true);
      }
      expect(seed.hasInterior).toBe(seed.slug === 'flowcrm');
      expect(seed.isDemo).toBe(true);
      expect('couponCode' in seed).toBe(false);
      expect('coupon_code' in seed).toBe(false);
    }
  });
});
