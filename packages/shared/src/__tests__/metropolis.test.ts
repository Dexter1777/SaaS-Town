import { describe, expect, it } from 'vitest';
import {
  ALL_STREETS,
  BLOCK0_HEIGHT_PX,
  BLOCK0_WIDTH_PX,
  EXPANSION_LOTS_PER_BLOCK,
  INITIAL_LOTS_PER_STREET,
  MAX_LOTS_PER_STREET,
  PLAYER_HITBOX,
} from '../constants.js';
import { computeBillboardWeight } from '../founderTypes.js';
import {
  BLOCK0_LAYOUT,
  EXPANSION_BLOCKS,
  getActiveColliders,
  getDistrictAtPoint,
  getFootHitbox,
  getLotDoorStandPoint,
  rectsOverlap,
} from '../mapLayout.js';
import { DEMO_STORE_SEEDS } from '../seeds.js';
import {
  isStreetVoiceRoom,
  isValidVoiceRoomId,
  officeVoiceRoomId,
  plazaVoiceRoomId,
  streetVoiceRoomId,
} from '../voiceTypes.js';

describe('Corporate Metropolis layout', () => {
  it('defines 4 streets with 6 initial + 4 expansion lots each (40 total)', () => {
    expect(ALL_STREETS).toHaveLength(4);
    expect(BLOCK0_LAYOUT.lots).toHaveLength(ALL_STREETS.length * MAX_LOTS_PER_STREET);

    for (const street of ALL_STREETS) {
      const streetLots = BLOCK0_LAYOUT.lots.filter((l) => l.streetId === street.id);
      const initial = streetLots.filter((l) => l.blockIndex === 0);
      const expansion = streetLots.filter((l) => l.blockIndex === 1);
      expect(initial, street.id).toHaveLength(INITIAL_LOTS_PER_STREET);
      expect(expansion, street.id).toHaveLength(EXPANSION_LOTS_PER_BLOCK);
      expect(initial.map((l) => l.lotIndex).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
      expect(expansion.map((l) => l.lotIndex).sort((a, b) => a - b)).toEqual([6, 7, 8, 9]);
    }
  });

  it('has ZERO overlap between any two lot bounds, Praça Central, or any road band', () => {
    const lots = BLOCK0_LAYOUT.lots;
    for (let i = 0; i < lots.length; i += 1) {
      const a = lots[i];
      if (!a) continue;

      expect(a.bounds.x).toBeGreaterThanOrEqual(16);
      expect(a.bounds.y).toBeGreaterThanOrEqual(64);
      expect(a.bounds.x + a.bounds.width).toBeLessThanOrEqual(BLOCK0_WIDTH_PX - 16);
      expect(a.bounds.y + a.bounds.height).toBeLessThanOrEqual(BLOCK0_HEIGHT_PX - 16);

      expect(
        rectsOverlap(a.bounds, BLOCK0_LAYOUT.plazaRect),
        `Lot ${a.streetId}:${a.lotIndex} overlaps Praça Central`,
      ).toBe(false);

      for (const road of BLOCK0_LAYOUT.roadBands) {
        expect(
          rectsOverlap(a.bounds, road),
          `Lot ${a.streetId}:${a.lotIndex} overlaps road ${road.x},${road.y}`,
        ).toBe(false);
      }

      for (let j = i + 1; j < lots.length; j += 1) {
        const b = lots[j];
        if (!b) continue;
        expect(
          rectsOverlap(a.bounds, b.bounds),
          `Lot ${a.streetId}:${a.lotIndex} overlaps ${b.streetId}:${b.lotIndex}`,
        ).toBe(false);
      }
    }
  });

  it('keeps spawn, every district fastTravelPoint, and every lot door stand point clear of colliders', () => {
    const unlockedAll = EXPANSION_BLOCKS.map((b) => ({
      streetId: b.streetId,
      blockIndex: b.blockIndex,
    }));
    const activeColliders = getActiveColliders(unlockedAll);

    const spawnBox = getFootHitbox(BLOCK0_LAYOUT.spawn, PLAYER_HITBOX);
    for (const collider of activeColliders) {
      expect(rectsOverlap(spawnBox, collider.rect), `spawn overlaps ${collider.id}`).toBe(false);
    }

    for (const district of BLOCK0_LAYOUT.districts) {
      const box = getFootHitbox(district.fastTravelPoint, PLAYER_HITBOX);
      for (const collider of activeColliders) {
        expect(
          rectsOverlap(box, collider.rect),
          `district ${district.id} fastTravelPoint overlaps ${collider.id}`,
        ).toBe(false);
      }
    }

    for (const lot of BLOCK0_LAYOUT.lots) {
      const stand = getLotDoorStandPoint(lot);
      const box = getFootHitbox(stand, PLAYER_HITBOX);
      expect(box.x, `lot ${lot.streetId}:${lot.lotIndex} left`).toBeGreaterThanOrEqual(16);
      expect(box.y, `lot ${lot.streetId}:${lot.lotIndex} top`).toBeGreaterThanOrEqual(64);
      expect(box.x + box.width, `lot ${lot.streetId}:${lot.lotIndex} right`).toBeLessThanOrEqual(
        BLOCK0_WIDTH_PX - 16,
      );
      expect(box.y + box.height, `lot ${lot.streetId}:${lot.lotIndex} bottom`).toBeLessThanOrEqual(
        BLOCK0_HEIGHT_PX - 16,
      );
      for (const collider of activeColliders) {
        expect(
          rectsOverlap(box, collider.rect),
          `lot ${lot.streetId}:${lot.lotIndex} door stand (${stand.x},${stand.y}) overlaps ${collider.id}`,
        ).toBe(false);
      }
    }
  });

  it('locks expansion blocks with expansion_barrier and unlocks them cleanly', () => {
    const locked = getActiveColliders([]);
    expect(locked.filter((c) => c.kind === 'expansion_barrier')).toHaveLength(4);
    expect(locked.some((c) => c.id === 'lot-vendas-marketing-6')).toBe(false);

    const unlockedRua1 = getActiveColliders([{ streetId: 'vendas-marketing', blockIndex: 1 }]);
    expect(unlockedRua1.filter((c) => c.kind === 'expansion_barrier')).toHaveLength(3);
    expect(unlockedRua1.some((c) => c.id === 'expansion-barrier-vendas-marketing-1')).toBe(false);
    expect(unlockedRua1.some((c) => c.id === 'lot-vendas-marketing-6')).toBe(true);
    expect(unlockedRua1.some((c) => c.id === 'lot-vendas-marketing-9')).toBe(true);
  });

  it('maps points to the right district including Praça Central priority', () => {
    expect(getDistrictAtPoint({ x: 384, y: 556 })).toBe('praca-central');
    expect(getDistrictAtPoint({ x: 384, y: 208 })).toBe('vendas-marketing');
    expect(getDistrictAtPoint({ x: 1344, y: 208 })).toBe('ia-dados');
    expect(getDistrictAtPoint({ x: 384, y: 928 })).toBe('dev-produto');
    expect(getDistrictAtPoint({ x: 1344, y: 928 })).toBe('financas-ops');
  });

  it('gives all 4 demo stores interiors and distinct brick / corporate_tower facades', () => {
    expect(DEMO_STORE_SEEDS.every((s) => s.hasInterior)).toBe(true);
    const bySlug = new Map(DEMO_STORE_SEEDS.map((s) => [s.slug, s]));
    expect(bySlug.get('flowcrm')?.facadeStyle).toBe('brick');
    expect(bySlug.get('mailspark')?.facadeStyle).toBe('brick');
    expect(bySlug.get('metricpulse')?.facadeStyle).toBe('corporate_tower');
    expect(bySlug.get('syncai')?.facadeStyle).toBe('corporate_tower');
  });
});

describe('computeBillboardWeight', () => {
  it('weights new stores at 3 and scales established stores from 1 to 2', () => {
    expect(computeBillboardWeight(true, 0)).toBe(3);
    expect(computeBillboardWeight(true, 50)).toBe(3);
    expect(computeBillboardWeight(false, 0)).toBe(1);
    expect(computeBillboardWeight(false, 5)).toBe(1.5);
    expect(computeBillboardWeight(false, 50)).toBe(2);
    expect(computeBillboardWeight(false, -3)).toBe(1);
  });
});

describe('street ad-hoc voice room helpers', () => {
  it('creates and validates street, plaza, and office voice room ids', () => {
    const streetRoom = streetVoiceRoomId('abc');
    expect(streetRoom).toBe('voice:street:abc');
    expect(isStreetVoiceRoom(streetRoom)).toBe(true);
    expect(isStreetVoiceRoom('voice:street:')).toBe(false);
    expect(isStreetVoiceRoom(plazaVoiceRoomId('mesa-1'))).toBe(false);

    expect(isValidVoiceRoomId(streetRoom)).toBe(true);
    expect(isValidVoiceRoomId(plazaVoiceRoomId('mesa-1'))).toBe(true);
    expect(isValidVoiceRoomId(officeVoiceRoomId('flowcrm'))).toBe(true);
    expect(isValidVoiceRoomId('voice:street:')).toBe(false);
    expect(isValidVoiceRoomId('voice:other:123')).toBe(false);
    expect(isValidVoiceRoomId('street:main')).toBe(false);
  });
});
