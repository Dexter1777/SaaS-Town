import { describe, expect, it } from 'vitest';
import {
  BLOCK0_HEIGHT_PX,
  BLOCK0_WIDTH_PX,
  PLAYER_HITBOX,
  PLAZA_VOICE_TABLES,
} from '../constants.js';
import { BLOCK0_LAYOUT, getFootHitbox, rectsOverlap } from '../mapLayout.js';
import type { Rect } from '../types.js';
import {
  isZoneVoiceRoom,
  officeVoiceRoomId,
  parseOfficeVoiceSlug,
  parsePlazaVoiceTableId,
  plazaVoiceRoomId,
} from '../voiceTypes.js';

function rectInside(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

describe('Praça Central layout', () => {
  it('expands the world to the metropolis dimensions and keeps the original spawn and street bands', () => {
    expect(BLOCK0_HEIGHT_PX).toBe(1344);
    expect(BLOCK0_WIDTH_PX).toBe(1728);
    expect(BLOCK0_LAYOUT.spawn).toEqual({ x: 384, y: 208 });
    expect(BLOCK0_LAYOUT.southSidewalkBand).toEqual({ x: 16, y: 368, width: 736, height: 80 });
    expect(BLOCK0_LAYOUT.plazaRect).toEqual({ x: 112, y: 448, width: 544, height: 192 });
    expect(rectInside(BLOCK0_LAYOUT.plazaRect, BLOCK0_LAYOUT.worldBounds)).toBe(true);
  });

  it('defines 4 hotspots fully inside worldBounds and the plaza', () => {
    expect(BLOCK0_LAYOUT.plazaHotspots).toHaveLength(4);
    expect(BLOCK0_LAYOUT.plazaHotspots.map((h) => h.id)).toEqual([
      'mesa-1',
      'mesa-2',
      'request-board',
      'events-board',
    ]);
    for (const hotspot of BLOCK0_LAYOUT.plazaHotspots) {
      expect(rectInside(hotspot.rect, BLOCK0_LAYOUT.worldBounds), hotspot.id).toBe(true);
      expect(rectInside(hotspot.rect, BLOCK0_LAYOUT.plazaRect), hotspot.id).toBe(true);
    }
    const voice = BLOCK0_LAYOUT.plazaHotspots.filter((h) => h.kind === 'voice_table');
    expect(voice.map((h) => h.voiceRoomId)).toEqual(
      PLAZA_VOICE_TABLES.map((id) => plazaVoiceRoomId(id)),
    );
  });

  it('keeps spawn and every interaction point clear of colliders', () => {
    const points = [
      { id: 'spawn', x: BLOCK0_LAYOUT.spawn.x, y: BLOCK0_LAYOUT.spawn.y },
      ...BLOCK0_LAYOUT.plazaHotspots.map((h) => ({ id: h.id, x: h.interactX, y: h.interactY })),
    ];
    for (const point of points) {
      const box = getFootHitbox(point, PLAYER_HITBOX);
      expect(rectInside(box, BLOCK0_LAYOUT.worldBounds), point.id).toBe(true);
      for (const collider of BLOCK0_LAYOUT.colliders) {
        expect(
          rectsOverlap(box, collider.rect),
          `${point.id} overlaps collider ${collider.id}`,
        ).toBe(false);
      }
    }
  });

  it('places plaza props with named colliders and keeps south border at the new bottom', () => {
    const ids = BLOCK0_LAYOUT.colliders.map((c) => c.id);
    for (const id of [
      'plaza-fountain',
      'plaza-bench-west',
      'plaza-bench-east',
      'plaza-voice-mesa-1',
      'plaza-voice-mesa-2',
      'plaza-request-board',
      'plaza-events-board',
    ]) {
      expect(ids).toContain(id);
    }
    expect(BLOCK0_LAYOUT.colliders.find((c) => c.id === 'plaza-fountain')?.kind).toBe('fountain');
    expect(BLOCK0_LAYOUT.colliders.find((c) => c.id === 'plaza-events-board')?.kind).toBe(
      'plaza_board',
    );
    expect(BLOCK0_LAYOUT.colliders.find((c) => c.id === 'border-south')?.rect).toEqual({
      x: 0,
      y: BLOCK0_HEIGHT_PX - 16,
      width: BLOCK0_WIDTH_PX,
      height: 16,
    });
  });
});

describe('voice room helpers', () => {
  it('builds and parses plaza and office room ids', () => {
    expect(plazaVoiceRoomId('mesa-1')).toBe('voice:plaza:mesa-1');
    expect(officeVoiceRoomId('flowcrm')).toBe('voice:office:flowcrm');
    expect(parsePlazaVoiceTableId('voice:plaza:mesa-2')).toBe('mesa-2');
    expect(parseOfficeVoiceSlug('voice:office:flowcrm')).toBe('flowcrm');
    expect(parsePlazaVoiceTableId('voice:office:flowcrm')).toBeNull();
    expect(parseOfficeVoiceSlug('voice:plaza:mesa-1')).toBeNull();
    expect(parsePlazaVoiceTableId('voice:plaza:')).toBeNull();
    expect(parseOfficeVoiceSlug('voice:office:')).toBeNull();
  });

  it('identifies zone voice rooms', () => {
    expect(isZoneVoiceRoom('voice:plaza:mesa-1')).toBe(true);
    expect(isZoneVoiceRoom('voice:office:flowcrm')).toBe(true);
    expect(isZoneVoiceRoom('voice:street:main')).toBe(false);
    expect(isZoneVoiceRoom('voice:plaza:')).toBe(false);
  });
});
