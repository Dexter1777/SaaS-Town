import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AVATAR_SKIN_IDS, TILE_SIZE } from '@saas-town/shared';
import { describe, expect, it } from 'vitest';
import {
  ASSET_MANIFEST,
  AVATAR_SHEET_META,
  AVATAR_SKIN_SHEETS,
  getAssetEntry,
  INTERIOR_TILE_INDICES,
  INTERIOR_TILESET_META,
  isManifestComplete,
  REQUIRED_ASSET_IDS,
  TILE_INDICES,
  TILESET_META,
} from '../assetManifest.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PUBLIC_DIR = resolve(__dirname, '../../../../public');

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47] as const;

function assertValidPng(url: string): void {
  const relPath = url.replace(/^\/+/, '');
  const absPath = resolve(PUBLIC_DIR, relPath);
  expect(existsSync(absPath), `Missing generated asset: ${absPath}`).toBe(true);

  const bytes = readFileSync(absPath);
  expect(bytes.length).toBeGreaterThan(64);
  expect([bytes[0], bytes[1], bytes[2], bytes[3]]).toEqual([...PNG_MAGIC]);
}

describe('assetManifest', () => {
  it('maps all 35 required AssetLogicalId entries completely', () => {
    expect(REQUIRED_ASSET_IDS).toHaveLength(35);
    expect(Object.keys(ASSET_MANIFEST)).toHaveLength(35);
    expect(isManifestComplete()).toBe(true);

    for (const id of REQUIRED_ASSET_IDS) {
      const entry = getAssetEntry(id);
      expect(entry.id).toBe(id);
      expect(entry.provisional).toBe(true);
    }
  });

  it('keeps every asset dimension as a positive multiple of TILE_SIZE (16)', () => {
    for (const id of REQUIRED_ASSET_IDS) {
      const entry = getAssetEntry(id);
      expect(entry.width).toBeGreaterThan(0);
      expect(entry.height).toBeGreaterThan(0);
      expect(entry.width % TILE_SIZE).toBe(0);
      expect(entry.height % TILE_SIZE).toBe(0);
    }

    expect(TILESET_META.tileWidth).toBe(TILE_SIZE);
    expect(TILESET_META.tileHeight).toBe(TILE_SIZE);
    expect(TILESET_META.margin).toBe(1);
    expect(TILESET_META.spacing).toBe(2);
    expect(TILESET_META.columns).toBe(4);
    expect(TILESET_META.rows).toBe(5);
    expect(Object.keys(TILE_INDICES)).toHaveLength(20);
    expect(TILE_INDICES.plaza_cobble).toBe(16);
    expect(TILE_INDICES.plaza_cobble_alt).toBe(17);
    expect(TILE_INDICES.plaza_border).toBe(18);
    expect(TILE_INDICES.voice_zone_floor).toBe(19);

    expect(INTERIOR_TILESET_META.tileWidth).toBe(TILE_SIZE);
    expect(INTERIOR_TILESET_META.tileHeight).toBe(TILE_SIZE);
    expect(INTERIOR_TILESET_META.margin).toBe(1);
    expect(INTERIOR_TILESET_META.spacing).toBe(2);
    expect(Object.keys(INTERIOR_TILE_INDICES)).toHaveLength(8);

    expect(AVATAR_SHEET_META.frameWidth % TILE_SIZE).toBe(0);
    expect(AVATAR_SHEET_META.frameHeight % TILE_SIZE).toBe(0);
  });

  it('assigns expected depth rules and origins for ground, y-sort, and overhead assets', () => {
    expect(getAssetEntry('billboard_roof').depthRule).toBe('overhead');
    expect(getAssetEntry('billboard_tower').depthRule).toBe('overhead');
    expect(getAssetEntry('billboard_tower').originX).toBe(0.5);
    expect(getAssetEntry('billboard_tower').originY).toBe(1);

    expect(getAssetEntry('corporate_tower').depthRule).toBe('y-sort');
    expect(getAssetEntry('corporate_tower').originX).toBe(0);
    expect(getAssetEntry('corporate_tower').originY).toBe(0);

    for (const tileId of [
      'sidewalk',
      'asphalt',
      'crosswalk',
      'interior_wood',
      'interior_carpet',
      'interior_wall',
      'plaza_cobble',
    ] as const) {
      const entry = getAssetEntry(tileId);
      expect(entry.kind).toBe('tile');
      expect(entry.depthRule).toBe('ground');
      expect(typeof entry.tileIndex).toBe('number');
    }

    const ySortProps = [
      'streetlamp',
      'billboard_street',
      'car_red',
      'bus_stop',
      'tree',
      'cafe_table',
      'free_lot_sign',
      'avatar_base',
      'glass_partition',
      'demo_kiosk',
      'feature_board',
      'reception_desk',
      'lounge_sofa',
      'office_table',
      'office_desk',
      'fountain',
      'park_bench',
      'voice_table',
      'request_board',
      'events_board',
      'corporate_tower_tall',
      'expansion_barrier',
    ] as const;

    for (const propId of ySortProps) {
      const entry = getAssetEntry(propId);
      expect(entry.depthRule).toBe('y-sort');
      expect(entry.originX).toBe(0.5);
      expect(entry.originY).toBe(1);
    }
  });

  it('exposes all 6 chibi avatar skins with valid metadata and PNG files', () => {
    expect(Object.keys(AVATAR_SKIN_SHEETS)).toHaveLength(6);

    for (const skinId of AVATAR_SKIN_IDS) {
      const meta = AVATAR_SKIN_SHEETS[skinId];
      expect(meta.key).toBe(`avatar_${skinId}`);
      expect(meta.url).toBe(`/assets/sprites/avatar_${skinId}.png`);
      expect(meta.frameWidth).toBe(16);
      expect(meta.frameHeight).toBe(32);
      expect(meta.swatch).toMatch(/^#[0-9a-f]{6}$/i);
      assertValidPng(meta.url);
    }
  });

  it('points every unique manifest URL to a non-empty valid PNG file under apps/web/public/', () => {
    const uniqueUrls = new Set(Object.values(ASSET_MANIFEST).map((entry) => entry.url));
    expect(uniqueUrls.size).toBeGreaterThanOrEqual(30);

    for (const url of uniqueUrls) {
      assertValidPng(url);
    }
  });
});
