import { AVATAR_SKIN_IDS, type AvatarSkinId, type Direction } from '@saas-town/shared';
import type Phaser from 'phaser';
import { AVATAR_SHEET_META, AVATAR_SKIN_SHEETS } from '../assets/assetManifest.js';

const DIRECTIONS: readonly Direction[] = ['down', 'up', 'left', 'right'];

export function getAvatarTextureKey(skin: AvatarSkinId): string {
  return AVATAR_SKIN_SHEETS[skin].key;
}

export function getAvatarWalkAnimKey(skin: AvatarSkinId, direction: Direction): string {
  return `avatar-${skin}-walk-${direction}`;
}

export function getAvatarIdleFrame(direction: Direction): number {
  return AVATAR_SHEET_META.animations[direction].idleFrame;
}

export function ensureAvatarSkinAnimations(scene: Phaser.Scene, skin: AvatarSkinId): void {
  const textureKey = getAvatarTextureKey(skin);
  if (!scene.textures.exists(textureKey)) {
    return;
  }

  for (const dir of DIRECTIONS) {
    const animKey = getAvatarWalkAnimKey(skin, dir);
    if (scene.anims.exists(animKey)) {
      continue;
    }

    const spec = AVATAR_SHEET_META.animations[dir];
    scene.anims.create({
      key: animKey,
      frames: scene.anims.generateFrameNumbers(textureKey, {
        frames: [...spec.walkFrames],
      }),
      frameRate: 8,
      repeat: -1,
    });
  }
}

export function ensureAllAvatarSkinAnimations(scene: Phaser.Scene): void {
  for (const skin of AVATAR_SKIN_IDS) {
    ensureAvatarSkinAnimations(scene, skin);
  }
}

export function isTextInputFocused(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const active = document.activeElement;
  if (!active) {
    return false;
  }
  const tag = active.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (active instanceof HTMLElement && active.isContentEditable)
  );
}
