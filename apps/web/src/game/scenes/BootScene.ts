import Phaser from 'phaser';
import {
  ASSET_MANIFEST,
  AVATAR_SHEET_META,
  AVATAR_SKIN_SHEETS,
  INTERIOR_TILESET_META,
  TILESET_META,
} from '../assets/assetManifest.js';
import { ensureAllAvatarSkinAnimations } from '../entities/avatarAnimations.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  public preload(): void {
    // Tileset urbano 16x16 extrudado (margin=1, spacing=2)
    this.load.image(TILESET_META.key, TILESET_META.url);

    // Tileset de interior 16x16 extrudado (margin=1, spacing=2)
    this.load.image(INTERIOR_TILESET_META.key, INTERIOR_TILESET_META.url);

    // Spritesheet base + todas as 6 skins de avatar chibi 16x32
    const loadedKeys = new Set<string>([TILESET_META.key, INTERIOR_TILESET_META.key]);

    this.load.spritesheet(AVATAR_SHEET_META.key, AVATAR_SHEET_META.url, {
      frameWidth: AVATAR_SHEET_META.frameWidth,
      frameHeight: AVATAR_SHEET_META.frameHeight,
    });
    loadedKeys.add(AVATAR_SHEET_META.key);

    for (const skinSheet of Object.values(AVATAR_SKIN_SHEETS)) {
      if (loadedKeys.has(skinSheet.key)) {
        continue;
      }
      loadedKeys.add(skinSheet.key);
      this.load.spritesheet(skinSheet.key, skinSheet.url, {
        frameWidth: skinSheet.frameWidth,
        frameHeight: skinSheet.frameHeight,
      });
    }

    // Demais sprites estáticos e props (exterior + interior) listados no manifesto
    for (const entry of Object.values(ASSET_MANIFEST)) {
      if (entry.kind === 'tile' || entry.kind === 'spritesheet') {
        continue;
      }
      if (loadedKeys.has(entry.key)) {
        continue;
      }
      loadedKeys.add(entry.key);
      this.load.image(entry.key, entry.url);
    }
  }

  public create(): void {
    ensureAllAvatarSkinAnimations(this);
    const initialStoreSlug = this.registry.get('initialStoreSlug') as string | null | undefined;
    this.scene.start('StreetProtoScene', {
      initialStoreSlug: initialStoreSlug ?? null,
    });
  }
}
