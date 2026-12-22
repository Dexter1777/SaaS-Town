import {
  BLOCK0_LAYOUT,
  type BlockPropPlacement,
  type Direction,
  type LotDefinition,
  type Point,
  TILE_SIZE,
} from '@saas-town/shared';
import Phaser from 'phaser';
import { useHudStore } from '../../store/useHudStore.js';
import { getAssetEntry, TILESET_META } from '../assets/assetManifest.js';
import { PlayerAvatar } from '../entities/PlayerAvatar.js';
import { buildBlock0TileData } from '../map/block0Map.js';
import {
  computeIntegerZoom,
  computeYSortDepth,
  DEPTH_DECAL,
  DEPTH_GROUND,
  DEPTH_OVERHEAD,
  hexColorToNumber,
} from '../map/renderMath.js';

export interface SaaSTownDebugSnapshot {
  fps: number;
  zoom: number;
  playerX: number;
  playerY: number;
  direction: Direction;
  nearbyLabel: string | null;
  phaserVersion: string;
}

declare global {
  interface Window {
    __SAAS_TOWN_DEBUG__?: Readonly<SaaSTownDebugSnapshot>;
  }
}

interface NearbyAnchor {
  x: number;
  y: number;
  radius: number;
  label: string;
}

export class StreetProtoScene extends Phaser.Scene {
  private player: PlayerAvatar | null = null;
  private currentZoom = 2;
  private hudSyncElapsedMs = 0;
  private lastNearbyLabel: string | null = null;
  private readonly nearbyAnchors: NearbyAnchor[] = [];

  constructor() {
    super('StreetProtoScene');
  }

  public create(): void {
    this.nearbyAnchors.length = 0;

    this.buildGroundLayer();
    this.renderLots();
    this.renderProps();

    const solidRects = BLOCK0_LAYOUT.colliders.map((collider) => collider.rect);
    this.player = new PlayerAvatar(this, BLOCK0_LAYOUT.spawn.x, BLOCK0_LAYOUT.spawn.y, solidRects);

    this.setupPointerWalk();
    this.setupCameraAndResponsiveZoom();
    this.syncTelemetry(true);
  }

  public override update(_time: number, delta: number): void {
    if (!this.player) {
      return;
    }

    this.player.updateMovement(delta);

    this.hudSyncElapsedMs += delta;
    const nearby = this.findNearbyLabel(this.player.getWorldPosition());
    const shouldForceSync = nearby !== this.lastNearbyLabel;

    if (shouldForceSync || this.hudSyncElapsedMs >= 100) {
      this.hudSyncElapsedMs = 0;
      this.lastNearbyLabel = nearby;
      this.syncTelemetry(false, nearby);
    } else {
      this.publishDebugSnapshot(nearby);
    }
  }

  private buildGroundLayer(): void {
    const tileData = buildBlock0TileData();
    const map = this.make.tilemap({
      data: tileData,
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
    });

    const tileset = map.addTilesetImage(
      TILESET_META.key,
      TILESET_META.key,
      TILESET_META.tileWidth,
      TILESET_META.tileHeight,
      TILESET_META.margin,
      TILESET_META.spacing,
    );

    if (!tileset) {
      throw new Error(`Falha ao montar tileset "${TILESET_META.key}" no Phaser 4.`);
    }

    const groundLayer = map.createLayer(0, tileset, 0, 0);
    if (!groundLayer) {
      throw new Error('Falha ao criar camada de solo do Quarteirão 0.');
    }

    groundLayer.setDepth(DEPTH_GROUND);
    groundLayer.setVertexRoundMode('fullAuto');
  }

  private renderLots(): void {
    for (const lot of BLOCK0_LAYOUT.lots) {
      if (lot.status === 'demo') {
        this.renderDemoStoreLot(lot);
      } else {
        this.renderFreeLot(lot);
      }
    }
  }

  private renderDemoStoreLot(lot: LotDefinition): void {
    const { bounds, collider, doorRect } = lot;
    const accentNum = hexColorToNumber(lot.accentColor);
    const centerX = Math.round(bounds.x + bounds.width / 2);
    const facadeBottomY = collider.y + collider.height;
    const facadeDepth = computeYSortDepth(facadeBottomY);

    // 1. Fachada completa de tijolos (112x112 alinhada 1:1 com `lot.bounds`)
    const brickEntry = getAssetEntry('brick_wall');
    this.add
      .image(bounds.x, bounds.y, brickEntry.key)
      .setOrigin(brickEntry.originX, brickEntry.originY)
      .setDepth(facadeDepth)
      .setVertexRoundMode('fullAuto');

    // 2. Divisão de profundidade do telhado (parapeito + telhado em camada overhead)
    this.add
      .image(bounds.x, bounds.y, brickEntry.key)
      .setOrigin(brickEntry.originX, brickEntry.originY)
      .setCrop(0, 0, brickEntry.width, 40)
      .setDepth(DEPTH_OVERHEAD)
      .setVertexRoundMode('fullAuto');

    // 3. Porta de vidro alinhada ao recuo da porta no térreo (avatar caminha à frente)
    const doorEntry = getAssetEntry('glass_door');
    const doorCenterX = doorRect ? Math.round(doorRect.x + doorRect.width / 2) : centerX;
    this.add
      .image(doorCenterX, bounds.y + bounds.height, doorEntry.key)
      .setOrigin(doorEntry.originX, doorEntry.originY)
      .setDepth(facadeDepth + 1)
      .setVertexRoundMode('fullAuto');

    // 4. Toldo (awning) em camada overhead com tint API oficial do Phaser 4
    const awningEntry = getAssetEntry('awning');
    const awningY = bounds.y + 76;
    const awning = this.add
      .image(centerX, awningY, awningEntry.key)
      .setOrigin(awningEntry.originX, awningEntry.originY)
      .setDepth(DEPTH_OVERHEAD + 10)
      .setVertexRoundMode('fullAuto');

    if (this.renderer.type === Phaser.WEBGL) {
      awning.setTint(accentNum).setTintMode(Phaser.TintModes.MULTIPLY);
    }

    // 5. Letreiro comercial nítido na platibanda + selo discreto "Demo"
    const signY = bounds.y + 34;
    const signBg = this.add.graphics();
    signBg.setDepth(DEPTH_OVERHEAD + 15);
    signBg.fillStyle(0x0f172a, 0.94);
    signBg.fillRect(bounds.x + 8, signY - 8, bounds.width - 16, 16);
    signBg.lineStyle(1, accentNum, 0.95);
    signBg.strokeRect(bounds.x + 8.5, signY - 7.5, bounds.width - 17, 15);

    this.add
      .text(centerX - 11, signY, lot.label, {
        fontFamily: 'monospace',
        fontSize: '8px',
        fontStyle: 'bold',
        color: '#f8fafc',
        resolution: 4,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(DEPTH_OVERHEAD + 16);

    // Pill "Demo" discreta no canto direito do letreiro
    const pillX = bounds.x + bounds.width - 23;
    signBg.fillStyle(accentNum, 0.95);
    signBg.fillRect(pillX - 12, signY - 4, 22, 8);

    this.add
      .text(pillX - 1, signY, 'Demo', {
        fontFamily: 'monospace',
        fontSize: '6px',
        fontStyle: 'bold',
        color: '#ffffff',
        resolution: 4,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(DEPTH_OVERHEAD + 16);

    // Âncora de proximidade na porta da loja demo
    this.nearbyAnchors.push({
      x: doorCenterX,
      y: bounds.y + bounds.height,
      radius: 44,
      label: `${lot.label} (Loja demonstração)`,
    });
  }

  private renderFreeLot(lot: LotDefinition): void {
    const { bounds, collider } = lot;
    const centerX = Math.round(bounds.x + bounds.width / 2);

    // Delimitação visual limpa do terreno livre
    const border = this.add.graphics();
    border.setDepth(DEPTH_DECAL);
    border.lineStyle(1, 0x94a3b8, 0.75);
    border.strokeRect(collider.x + 2.5, collider.y + 2.5, collider.width - 5, collider.height - 5);
    border.fillStyle(0x0f172a, 0.12);
    border.fillRect(collider.x + 3, collider.y + 3, collider.width - 6, collider.height - 6);

    // Placa `free_lot_sign` ordenada por Y
    const signEntry = getAssetEntry('free_lot_sign');
    const signY = collider.y + collider.height - 14;
    const signDepth = computeYSortDepth(signY);

    this.add
      .image(centerX, signY, signEntry.key)
      .setOrigin(signEntry.originX, signEntry.originY)
      .setDepth(signDepth)
      .setVertexRoundMode('fullAuto');

    // Legenda "Lote Livre +" logo abaixo da placa sem cobrir o ícone verde "+"
    const labelY = signY + 8;
    const badge = this.add.graphics();
    badge.setDepth(signDepth + 1);
    badge.fillStyle(0x0f172a, 0.88);
    badge.fillRect(centerX - 34, labelY - 6, 68, 12);
    badge.lineStyle(1, 0x34d399, 0.85);
    badge.strokeRect(centerX - 33.5, labelY - 5.5, 67, 11);

    this.add
      .text(centerX, labelY, lot.label, {
        fontFamily: 'monospace',
        fontSize: '7px',
        fontStyle: 'bold',
        color: '#a7f3d0',
        resolution: 4,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(signDepth + 2);

    this.nearbyAnchors.push({
      x: centerX,
      y: collider.y + collider.height + 16,
      radius: 42,
      label: `${lot.label} (Lote ${lot.lotIndex + 1} disponível)`,
    });
  }

  private renderProps(): void {
    for (const prop of BLOCK0_LAYOUT.props) {
      this.renderSingleProp(prop);
    }
  }

  private renderSingleProp(prop: BlockPropPlacement): void {
    const entry = getAssetEntry(prop.assetId);
    const depth =
      entry.depthRule === 'overhead'
        ? DEPTH_OVERHEAD + 50
        : entry.depthRule === 'ground'
          ? DEPTH_GROUND + 5
          : computeYSortDepth(prop.y);

    this.add
      .image(prop.x, prop.y, entry.key)
      .setOrigin(entry.originX, entry.originY)
      .setDepth(depth)
      .setVertexRoundMode('fullAuto');

    if (prop.label) {
      this.renderPropLabel(prop, entry.height, depth + 1);
    }
  }

  private renderPropLabel(prop: BlockPropPlacement, spriteHeight: number, depth: number): void {
    const label = prop.label;
    if (!label) {
      return;
    }

    const textY = Math.round(prop.y - spriteHeight - 5);
    const pillWidth = Math.max(46, label.length * 5 + 10);

    const bg = this.add.graphics();
    bg.setDepth(depth);
    bg.fillStyle(0x0f172a, 0.88);
    bg.fillRect(Math.round(prop.x - pillWidth / 2), textY - 6, pillWidth, 12);
    bg.lineStyle(1, 0x38bdf8, 0.85);
    bg.strokeRect(Math.round(prop.x - pillWidth / 2) + 0.5, textY - 5.5, pillWidth - 1, 11);

    this.add
      .text(prop.x, textY, label, {
        fontFamily: 'monospace',
        fontSize: '7px',
        fontStyle: 'bold',
        color: '#f8fafc',
        resolution: 4,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(depth + 1);

    if (prop.assetId !== 'billboard_roof') {
      const displayLabel = prop.assetId === 'bus_stop' ? label : `Outdoor · ${label}`;
      this.nearbyAnchors.push({
        x: prop.x,
        y: prop.y,
        radius: 40,
        label: displayLabel,
      });
    }
  }

  private setupPointerWalk(): void {
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      if (!this.player) {
        return;
      }
      if (!pointer.wasTouch && !pointer.leftButtonDown()) {
        return;
      }

      // Regra Phaser 4: usar getWorldPoint da câmera explícita em vez de pointer.worldX/Y
      const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.player.setWalkTarget(worldPoint.x, worldPoint.y);
    });
  }

  private setupCameraAndResponsiveZoom(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, BLOCK0_LAYOUT.worldBounds.width, BLOCK0_LAYOUT.worldBounds.height);

    if (this.player) {
      // Regra Phaser 4: passar roundPixels=true no 2º argumento de startFollow (default é false)
      cam.startFollow(this.player, true, 0.14, 0.14);
    }
    cam.setRoundPixels(true);

    const applyResponsiveZoom = (gameSize: Phaser.Structs.Size) => {
      const nextZoom = computeIntegerZoom(gameSize.width, gameSize.height);
      this.currentZoom = nextZoom;
      cam.setZoom(nextZoom);
      cam.setRoundPixels(true);
      this.syncTelemetry(true);
    };

    applyResponsiveZoom(this.scale.gameSize);

    // Regra Phaser 4: limpar listeners de `this.scale` em SHUTDOWN e nunca chamar `this.cameras.resize()`
    this.scale.on(Phaser.Scale.Events.RESIZE, applyResponsiveZoom);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, applyResponsiveZoom);
    });
  }

  private findNearbyLabel(pos: Point): string | null {
    let closestLabel: string | null = null;
    let closestDist = Number.POSITIVE_INFINITY;

    for (const anchor of this.nearbyAnchors) {
      const dist = Math.hypot(pos.x - anchor.x, pos.y - anchor.y);
      if (dist <= anchor.radius && dist < closestDist) {
        closestDist = dist;
        closestLabel = anchor.label;
      }
    }

    return closestLabel;
  }

  private publishDebugSnapshot(nearbyLabel: string | null): SaaSTownDebugSnapshot {
    const pos = this.player ? this.player.getWorldPosition() : { ...BLOCK0_LAYOUT.spawn };
    const direction = this.player ? this.player.getDirection() : 'down';
    const fps = Math.max(0, Math.round(this.game.loop.actualFps));

    const snapshot: SaaSTownDebugSnapshot = Object.freeze({
      fps,
      zoom: this.currentZoom,
      playerX: pos.x,
      playerY: pos.y,
      direction,
      nearbyLabel,
      phaserVersion: Phaser.VERSION,
    });

    window.__SAAS_TOWN_DEBUG__ = snapshot;
    return snapshot;
  }

  private syncTelemetry(forceNearbyLookup: boolean, precomputedNearby?: string | null): void {
    const pos = this.player ? this.player.getWorldPosition() : { ...BLOCK0_LAYOUT.spawn };
    const nearby = forceNearbyLookup
      ? this.findNearbyLabel(pos)
      : (precomputedNearby ?? this.lastNearbyLabel);

    this.lastNearbyLabel = nearby;
    const snapshot = this.publishDebugSnapshot(nearby);

    useHudStore.getState().setTelemetry({
      fps: snapshot.fps,
      zoom: snapshot.zoom,
      playerPos: { x: snapshot.playerX, y: snapshot.playerY },
      playerDirection: snapshot.direction,
      nearbyLabel: snapshot.nearbyLabel,
    });
  }
}
