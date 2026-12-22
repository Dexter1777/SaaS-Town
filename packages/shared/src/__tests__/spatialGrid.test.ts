import { describe, expect, it } from 'vitest';
import { CHAT_BUBBLE_MAX_LENGTH, CHAT_RADIUS_PX, DISPLAY_NAME_MAX_LENGTH } from '../constants.js';
import { storeRoomId } from '../socketEvents.js';
import {
  isSafeHttpUrl,
  isWithinRadius,
  SpatialGrid,
  sanitizeDisplayName,
  truncateBubbleText,
} from '../spatialGrid.js';

describe('SpatialGrid', () => {
  it('includes actors at exactly 320px and excludes actors at 321px', () => {
    const grid = new SpatialGrid(160);
    const center = { x: 100, y: 100 };

    grid.upsert('self', center);
    grid.upsert('exact-east', { x: 100 + CHAT_RADIUS_PX, y: 100 }); // 320px
    grid.upsert('exact-diag', { x: 100 + 192, y: 100 + 256 }); // sqrt(192^2 + 256^2) = 320px
    grid.upsert('too-far-east', { x: 100 + CHAT_RADIUS_PX + 1, y: 100 }); // 321px
    grid.upsert('too-far-south', { x: 100, y: 100 + CHAT_RADIUS_PX + 1 }); // 321px

    const nearby = grid.queryRadius(center, CHAT_RADIUS_PX);
    expect(nearby).toContain('self');
    expect(nearby).toContain('exact-east');
    expect(nearby).toContain('exact-diag');
    expect(nearby).not.toContain('too-far-east');
    expect(nearby).not.toContain('too-far-south');
  });

  it('updates actor position across cells and cleans up on remove', () => {
    const grid = new SpatialGrid(160);
    grid.upsert('p1', { x: 10, y: 10 });
    expect(grid.queryRadius({ x: 0, y: 0 }, 50)).toEqual(['p1']);

    grid.upsert('p1', { x: 600, y: 600 });
    expect(grid.queryRadius({ x: 0, y: 0 }, 50)).toEqual([]);
    expect(grid.queryRadius({ x: 580, y: 580 }, 50)).toEqual(['p1']);

    grid.remove('p1');
    expect(grid.size).toBe(0);
    expect(grid.queryRadius({ x: 580, y: 580 }, 50)).toEqual([]);
  });

  it('handles isWithinRadius edge cases accurately', () => {
    expect(isWithinRadius({ x: 0, y: 0 }, { x: 320, y: 0 }, 320)).toBe(true);
    expect(isWithinRadius({ x: 0, y: 0 }, { x: 321, y: 0 }, 320)).toBe(false);
    expect(isWithinRadius({ x: 0, y: 0 }, { x: 0, y: 0 }, -1)).toBe(false);
  });
});

describe('text and URL helpers', () => {
  it('caps bubble text at 80 characters and normalizes whitespace', () => {
    const short = truncateBubbleText('  Olá   SaaS Town!  ');
    expect(short).toBe('Olá SaaS Town!');

    const exact80 = 'a'.repeat(CHAT_BUBBLE_MAX_LENGTH);
    expect(truncateBubbleText(exact80)).toBe(exact80);
    expect(truncateBubbleText(exact80).length).toBe(80);

    const long = 'palavra '.repeat(30);
    const truncated = truncateBubbleText(long);
    expect(truncated.length).toBeLessThanOrEqual(CHAT_BUBBLE_MAX_LENGTH);
    expect(truncated.endsWith('…')).toBe(true);
  });

  it('sanitizes display names and enforces max length', () => {
    expect(sanitizeDisplayName('  Ana   Clara \n\t ')).toBe('Ana Clara');
    expect(sanitizeDisplayName('   ')).toBe('Visitante');
    expect(sanitizeDisplayName('Nome Muito Longo Demais Para Exibir').length).toBeLessThanOrEqual(
      DISPLAY_NAME_MAX_LENGTH,
    );
  });

  it('allows http/https URLs and rejects javascript/data and invalid URLs', () => {
    expect(isSafeHttpUrl('https://example.com/flowcrm')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:5173/loja/flowcrm')).toBe(true);

    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('JAVASCRIPT:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeHttpUrl('/loja/flowcrm')).toBe(false);
    expect(isSafeHttpUrl('')).toBe(false);
  });

  it('builds canonical store room IDs', () => {
    expect(storeRoomId('flowcrm')).toBe('store:flowcrm');
  });
});
