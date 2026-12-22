import { describe, expect, it } from 'vitest';
import {
  INTERIOR_HEIGHT_PX,
  INTERIOR_HEIGHT_TILES,
  INTERIOR_WIDTH_PX,
  INTERIOR_WIDTH_TILES,
  SLUG_REGEX,
} from '../constants.js';
import { computeVisitToLeadRate, isStoreRecentlyApproved } from '../founderTypes.js';
import {
  createStoreInteriorLayout,
  FLOWCRM_INTERIOR_LAYOUT,
  getStoreInteriorLayout,
} from '../interiorLayout.js';

describe('isStoreRecentlyApproved', () => {
  const now = new Date('2026-12-22T12:00:00.000Z');

  it('returns true when approved 6 days ago', () => {
    const sixDaysAgo = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString();
    expect(isStoreRecentlyApproved(sixDaysAgo, now)).toBe(true);
  });

  it('returns true on exact 7-day boundary', () => {
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    expect(isStoreRecentlyApproved(sevenDaysAgo, now)).toBe(true);
  });

  it('returns false when approved 8 days ago', () => {
    const eightDaysAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString();
    expect(isStoreRecentlyApproved(eightDaysAgo, now)).toBe(false);
  });

  it('returns false for null, invalid dates, or future timestamps', () => {
    expect(isStoreRecentlyApproved(null, now)).toBe(false);
    expect(isStoreRecentlyApproved('not-a-date', now)).toBe(false);
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    expect(isStoreRecentlyApproved(tomorrow, now)).toBe(false);
  });
});

describe('computeVisitToLeadRate', () => {
  it('returns 0 when visits is 0 or non-positive', () => {
    expect(computeVisitToLeadRate(0, 0)).toBe(0);
    expect(computeVisitToLeadRate(0, 5)).toBe(0);
    expect(computeVisitToLeadRate(-10, 2)).toBe(0);
  });

  it('computes rounded percentage with 1 decimal place', () => {
    expect(computeVisitToLeadRate(4, 1)).toBe(25);
    expect(computeVisitToLeadRate(3, 1)).toBe(33.3);
    expect(computeVisitToLeadRate(6, 1)).toBe(16.7);
  });

  it('clamps results to 0..100', () => {
    expect(computeVisitToLeadRate(10, -2)).toBe(0);
    expect(computeVisitToLeadRate(2, 5)).toBe(100);
  });
});

describe('createStoreInteriorLayout', () => {
  it('builds a full 30x20 Showroom + Office interior for any store slug', () => {
    const layout = createStoreInteriorLayout('meu-saas');
    expect(layout.storeSlug).toBe('meu-saas');
    expect(layout.widthTiles).toBe(INTERIOR_WIDTH_TILES);
    expect(layout.heightTiles).toBe(INTERIOR_HEIGHT_TILES);
    expect(layout.worldBounds).toEqual({
      x: 0,
      y: 0,
      width: INTERIOR_WIDTH_PX,
      height: INTERIOR_HEIGHT_PX,
    });
    expect(layout.hotspots).toEqual(FLOWCRM_INTERIOR_LAYOUT.hotspots);
    expect(layout.colliders).toEqual(FLOWCRM_INTERIOR_LAYOUT.colliders);
    expect(layout.hotspots).not.toBe(FLOWCRM_INTERIOR_LAYOUT.hotspots);

    const viaGetter = getStoreInteriorLayout('meu-saas');
    expect(viaGetter).toEqual(layout);
    expect(getStoreInteriorLayout('flowcrm')).toBe(FLOWCRM_INTERIOR_LAYOUT);
    expect(getStoreInteriorLayout('Meu SaaS')).toBeNull();
  });
});

describe('SLUG_REGEX', () => {
  it('matches valid lowercase kebab-case slugs', () => {
    expect(SLUG_REGEX.test('meu-saas')).toBe(true);
    expect(SLUG_REGEX.test('flowcrm')).toBe(true);
    expect(SLUG_REGEX.test('crm-2026-v2')).toBe(true);
    expect(SLUG_REGEX.test('a')).toBe(true);
  });

  it('rejects invalid slugs', () => {
    expect(SLUG_REGEX.test('')).toBe(false);
    expect(SLUG_REGEX.test('Meu-SaaS')).toBe(false);
    expect(SLUG_REGEX.test('-leading')).toBe(false);
    expect(SLUG_REGEX.test('trailing-')).toBe(false);
    expect(SLUG_REGEX.test('double--dash')).toBe(false);
    expect(SLUG_REGEX.test('with_underscore')).toBe(false);
    expect(SLUG_REGEX.test('with space')).toBe(false);
    expect(SLUG_REGEX.test('../escape')).toBe(false);
  });
});
