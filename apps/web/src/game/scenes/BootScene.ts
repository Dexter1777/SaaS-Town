import Phaser from 'phaser';
import { ASSET_MANIFEST, AVATAR_SHEET_META, TILESET_META } from '../assets/assetManifest.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  public preload(): void {
    // Tileset urbano 16x16 extrudado (margin=1, spacing=2)
    this.load.image(TILESET_META.key, TILESET_META.url);

    // Spritesheet do avatar 16x32 (4 direções x 4 frames)
    this.load.spritesheet(AVATAR_SHEET_META.key, AVATAR_SHEET_META.url, {
      frameWidth: AVATAR_SHEET_META.frameWidth,
      frameHeight: AVATAR_SHEET_META.frameHeight,
    });

    // Demais sprites estáticos e props listados no manifesto
    const loadedKeys = new Set<string>([TILESET_META.key, AVATAR_SHEET_META.key]);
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
    this.scene.start('StreetProtoScene');
  }
}
