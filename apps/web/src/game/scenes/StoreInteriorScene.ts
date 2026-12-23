import {
  BLOCK0_LAYOUT,
  FLOWCRM_INTERIOR_LAYOUT,
  getStoreInteriorLayout,
  type InteriorHotspot,
  officeVoiceRoomId,
  PHASE1_INTERIOR_STORE_SLUG,
  type PlayerSnapshot,
  type Point,
  type PublicStoreDetail,
  type Rect,
  rectsOverlap,
  type StoreInteriorLayout,
  storeRoomId,
  TILE_SIZE,
} from '@saas-town/shared';
import Phaser from 'phaser';
import {
  buildDemoFallbackStores,
  fetchPublicStoreBySlug,
  recordStoreAnalytics,
} from '../../network/apiClient.js';
import { socketClient } from '../../network/socketClient.js';
import { useChatStore } from '../../store/useChatStore.js';
import { type NearbyAction, useHudStore } from '../../store/useHudStore.js';
import { useSessionStore } from '../../store/useSessionStore.js';
import { useVoiceStore } from '../../store/useVoiceStore.js';
import {
  getAssetEntry,
  INTERIOR_TILE_INDICES,
  INTERIOR_TILESET_META,
} from '../assets/assetManifest.js';
import { isTextInputFocused } from '../entities/avatarAnimations.js';
import { PlayerAvatar } from '../entities/PlayerAvatar.js';
import { RemoteAvatar } from '../entities/RemoteAvatar.js';
import {
  computeIntegerZoom,
  computeYSortDepth,
  DEPTH_DECAL,
  DEPTH_GROUND,
  hexColorToNumber,
} from '../map/renderMath.js';
import type { SaaSTownDebugSnapshot } from './StreetProtoScene.js';

export interface StoreInteriorInitData {
  storeSlug?: string;
  spawn?: Point;
}

function setTile(grid: number[][], col: number, row: number, index: number): void {
  const line = grid[row];
  if (!line || col < 0 || col >= line.length) {
    return;
  }
  line[col] = index;
}

function buildInteriorTileData(layout: StoreInteriorLayout): number[][] {
  const { widthTiles, heightTiles, officeRect, showroomRect, exitRect } = layout;

  const grid: number[][] = Array.from({ length: heightTiles }, (_, row) =>
    Array.from({ length: widthTiles }, () =>
      row === 0 ? INTERIOR_TILE_INDICES.interior_wall : INTERIOR_TILE_INDICES.interior_wall_base,
    ),
  );

  // Escritório ao fundo (carpete azul-acinzentado com padrão sutil)
  const officeStartCol = Math.floor(officeRect.x / TILE_SIZE);
  const officeEndCol = Math.ceil((officeRect.x + officeRect.width) / TILE_SIZE);
  const officeStartRow = Math.floor(officeRect.y / TILE_SIZE);
  const officeEndRow = Math.ceil((officeRect.y + officeRect.height) / TILE_SIZE);

  for (let row = officeStartRow; row < officeEndRow; row += 1) {
    for (let col = officeStartCol; col < officeEndCol; col += 1) {
      const tile =
        (row + col) % 2 === 0
          ? INTERIOR_TILE_INDICES.interior_carpet
          : INTERIOR_TILE_INDICES.interior_carpet_alt;
      setTile(grid, col, row, tile);
    }
  }

  // Faixa da divisória de vidro (y: 112..128 => row 7)
  const partitionRow = Math.floor(layout.partitionY / TILE_SIZE);
  for (let col = officeStartCol; col < officeEndCol; col += 1) {
    setTile(grid, col, partitionRow, INTERIOR_TILE_INDICES.interior_wood);
  }

  // Showroom (piso de madeira quente)
  const showStartCol = Math.floor(showroomRect.x / TILE_SIZE);
  const showEndCol = Math.ceil((showroomRect.x + showroomRect.width) / TILE_SIZE);
  const showStartRow = Math.floor(showroomRect.y / TILE_SIZE);
  const showEndRow = Math.ceil((showroomRect.y + showroomRect.height) / TILE_SIZE);

  for (let row = showStartRow; row < showEndRow; row += 1) {
    for (let col = showStartCol; col < showEndCol; col += 1) {
      const tile =
        (row * 3 + col) % 4 === 0
          ? INTERIOR_TILE_INDICES.interior_wood_alt
          : INTERIOR_TILE_INDICES.interior_wood;
      setTile(grid, col, row, tile);
    }
  }

  // Fachada frontal de vidro (última linha) com tapete de saída no centro
  const frontRow = heightTiles - 1;
  for (let col = 0; col < widthTiles; col += 1) {
    setTile(grid, col, frontRow, INTERIOR_TILE_INDICES.front_glass_window);
  }

  const exitStartCol = Math.floor(exitRect.x / TILE_SIZE);
  const exitEndCol = Math.ceil((exitRect.x + exitRect.width) / TILE_SIZE);
  const exitStartRow = Math.floor(exitRect.y / TILE_SIZE);
  for (let row = exitStartRow; row < heightTiles; row += 1) {
    for (let col = exitStartCol; col < exitEndCol; col += 1) {
      setTile(grid, col, row, INTERIOR_TILE_INDICES.exit_mat);
    }
  }

  return grid;
}

export class StoreInteriorScene extends Phaser.Scene {
  private storeSlug = PHASE1_INTERIOR_STORE_SLUG;
  private storeDetail: PublicStoreDetail | null = null;
  private layout: StoreInteriorLayout = FLOWCRM_INTERIOR_LAYOUT;
  private roomId = storeRoomId(PHASE1_INTERIOR_STORE_SLUG);
  private player: PlayerAvatar | null = null;
  private readonly remoteAvatars = new Map<string, RemoteAvatar>();
  private currentZoom = 2;
  private hudSyncElapsedMs = 0;
  private lastNearbyLabel: string | null = null;
  private lastNearbyActionKey: string | null = null;
  private currentHotspot: InteriorHotspot | null = null;
  private interactKey: Phaser.Input.Keyboard.Key | null = null;
  private isTransitioning = false;
  private hasSteppedAwayFromExit = false;
  private initData: StoreInteriorInitData = {};

  constructor() {
    super('StoreInteriorScene');
  }

  public init(data?: StoreInteriorInitData): void {
    this.initData = data ?? {};
    this.storeSlug = data?.storeSlug ?? PHASE1_INTERIOR_STORE_SLUG;
    this.layout = getStoreInteriorLayout(this.storeSlug) ?? FLOWCRM_INTERIOR_LAYOUT;
    this.roomId = storeRoomId(this.storeSlug);
    this.storeDetail = this.resolveCachedStore(this.storeSlug);
    this.isTransitioning = false;
    this.hasSteppedAwayFromExit = false;
  }

  public create(): void {
    this.remoteAvatars.clear();
    this.currentHotspot = null;
    this.lastNearbyLabel = null;
    this.lastNearbyActionKey = null;

    useSessionStore.getState().setActiveStoreSlug(this.storeSlug);

    this.buildInteriorTilemap();
    this.renderInteriorProps();

    const spawn = this.initData.spawn ?? this.layout.spawn;
    const session = useSessionStore.getState();
    const solidRects = this.layout.colliders.map((c) => c.rect);

    this.player = new PlayerAvatar(this, spawn.x, spawn.y, solidRects, {
      skin: session.skin,
      worldBounds: this.layout.worldBounds,
      onMoveEmit: (move) => {
        socketClient.emitMove(move);
      },
    });

    if (this.input.keyboard) {
      this.interactKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E, false);
    }

    this.setupPointerWalk();
    this.setupCameraAndResponsiveZoom();
    this.setupRealtimeAndSessionBridge();
    this.syncTelemetry(true);
    void this.recordVisitAnalytics();
  }

  public override update(_time: number, delta: number): void {
    if (!this.player) {
      return;
    }

    this.player.updateMovement(delta);

    for (const remote of this.remoteAvatars.values()) {
      remote.tick(delta);
    }

    const pos = this.player.getWorldPosition();

    // Detecta saída automática ao pisar no tapete de saída (após o avatar se mover dentro da loja)
    const exitZone: Rect = this.layout.exitRect;
    const footBox: Rect = { x: pos.x - 4, y: pos.y - 4, width: 8, height: 8 };
    const onExitMat = rectsOverlap(footBox, exitZone);

    if (!onExitMat && pos.y < this.layout.spawn.y - 6) {
      this.hasSteppedAwayFromExit = true;
    }
    if (onExitMat && this.hasSteppedAwayFromExit && pos.y >= 302) {
      void this.exitToStreet();
      return;
    }

    const nearestHotspot = this.findNearestHotspot(pos);
    this.currentHotspot = nearestHotspot;

    if (
      this.interactKey &&
      !isTextInputFocused() &&
      Phaser.Input.Keyboard.JustDown(this.interactKey) &&
      nearestHotspot
    ) {
      this.activateHotspot(nearestHotspot);
    }

    const storeName = this.getStoreName();
    const presence = useVoiceStore.getState().officePresences[this.storeSlug];
    const presenceTag = presence?.ownerOnline
      ? presence.inOfficeArea
        ? ' · De plantão no Escritório'
        : ' · Founder online'
      : '';
    const nextAction = this.toNearbyAction(nearestHotspot);
    const nextLabel = nearestHotspot
      ? `${storeName} · ${nearestHotspot.label}${presenceTag}`
      : `${storeName} · Showroom${presenceTag}`;
    const nextActionKey = nextAction ? `${nextAction.kind}:${nextAction.label}` : null;
    const changed =
      nextLabel !== this.lastNearbyLabel || nextActionKey !== this.lastNearbyActionKey;

    this.hudSyncElapsedMs += delta;
    if (changed || this.hudSyncElapsedMs >= 100) {
      this.hudSyncElapsedMs = 0;
      this.lastNearbyLabel = nextLabel;
      this.lastNearbyActionKey = nextActionKey;
      this.syncTelemetry(false, nextLabel, nextAction);
    } else {
      this.publishDebugSnapshot(nextLabel, nextAction);
    }
  }

  private resolveCachedStore(slug: string): PublicStoreDetail | null {
    const fromTown = useSessionStore
      .getState()
      .townStores.find((s) => s.slug.toLowerCase() === slug.toLowerCase());
    if (fromTown) {
      return fromTown;
    }
    return (
      buildDemoFallbackStores().find((s) => s.slug.toLowerCase() === slug.toLowerCase()) ?? null
    );
  }

  private getStoreName(): string {
    return this.storeDetail?.name ?? this.storeSlug;
  }

  private getStoreAccentColor(): number {
    return hexColorToNumber(this.storeDetail?.accentColor ?? '#3b82f6');
  }

  private async recordVisitAnalytics(): Promise<void> {
    const actorKey = useSessionStore.getState().actorKey;
    if (this.storeDetail?.id) {
      await recordStoreAnalytics(this.storeDetail.id, 'visit', actorKey);
      return;
    }

    try {
      const fetched = await fetchPublicStoreBySlug(this.storeSlug);
      if (fetched) {
        this.storeDetail = fetched;
        if (fetched.id) {
          await recordStoreAnalytics(fetched.id, 'visit', actorKey);
        }
      }
    } catch {
      // Silencioso se offline
    }
  }

  private buildInteriorTilemap(): void {
    const tileData = buildInteriorTileData(this.layout);
    const map = this.make.tilemap({
      data: tileData,
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
    });

    const tileset = map.addTilesetImage(
      INTERIOR_TILESET_META.key,
      INTERIOR_TILESET_META.key,
      INTERIOR_TILESET_META.tileWidth,
      INTERIOR_TILESET_META.tileHeight,
      INTERIOR_TILESET_META.margin,
      INTERIOR_TILESET_META.spacing,
    );

    if (!tileset) {
      throw new Error(`Falha ao montar tileset "${INTERIOR_TILESET_META.key}".`);
    }

    const layer = map.createLayer(0, tileset, 0, 0);
    if (!layer) {
      throw new Error('Falha ao criar camada de solo do interior da loja.');
    }

    layer.setDepth(DEPTH_GROUND);
    layer.setVertexRoundMode('fullAuto');
  }

  private renderInteriorProps(): void {
    const accent = this.getStoreAccentColor();
    const storeName = this.getStoreName().toUpperCase();
    const shortHeader = storeName.length > 14 ? `${storeName.slice(0, 13)}…` : storeName;

    // Placas sutis de zona com cor da marca da loja atual
    this.renderZoneSign(68, 28, 'ESCRITÓRIO', accent);
    this.renderZoneSign(398, 138, `${shortHeader}`, accent);

    // Divisória de vidro entre Showroom e Escritório (passagem central x: 208..272 aberta!)
    const partitionEntry = getAssetEntry('glass_partition');
    const partitionY = this.layout.partitionY + 16; // base em y=128
    const partitionDepth = computeYSortDepth(partitionY);

    for (let x = 16; x < 208; x += 32) {
      this.add
        .image(x + 16, partitionY, partitionEntry.key)
        .setOrigin(0.5, 1)
        .setDepth(partitionDepth)
        .setVertexRoundMode('fullAuto');
    }
    for (let x = 272; x < 464; x += 32) {
      this.add
        .image(x + 16, partitionY, partitionEntry.key)
        .setOrigin(0.5, 1)
        .setDepth(partitionDepth)
        .setVertexRoundMode('fullAuto');
    }

    // Escritório: mesa de reunião central + escrivaninha do founder
    this.placeInteriorProp('office_table', 240, 88, 'office_table', 'Mesa de Reunião', accent);
    this.placeInteriorProp('office_desk', 376, 64, null, null, accent);

    // Showroom: mural "O que agrega", sofá/lounge, 3 totens de demo e balcão 24/7
    this.placeInteriorProp('feature_board', 80, 150, 'feature_board', 'O que agrega', accent);
    this.placeInteriorProp('lounge_sofa', 48, 288, null, null, accent);

    const thirdTotemLabel = useSessionStore.getState().features.coupons
      ? 'E · Benefício'
      : 'E · Recomendar';
    this.placeInteriorProp('demo_kiosk', 168, 224, 'kiosk_demo', 'E · Ver Demo', accent);
    this.placeInteriorProp('demo_kiosk', 240, 224, 'kiosk_value', 'E · Recursos', accent);
    this.placeInteriorProp('demo_kiosk', 312, 224, 'kiosk_coupon', thirdTotemLabel, accent);

    this.placeInteriorProp('reception_desk', 396, 192, 'reception', 'Balcão 24/7', accent);

    // Indicação limpa de saída no tapete frontal
    const exitBg = this.add.graphics();
    exitBg.setDepth(DEPTH_DECAL + 1);
    exitBg.fillStyle(0x0f172a, 0.8);
    exitBg.fillRoundedRect(212, 294, 56, 12, 3);
    this.add
      .text(240, 300, '↓ SAÍDA', {
        fontFamily: 'monospace',
        fontSize: '7px',
        fontStyle: 'bold',
        color: '#e2e8f0',
        resolution: 4,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(DEPTH_DECAL + 2);
  }

  private renderZoneSign(x: number, y: number, text: string, accent: number): void {
    const width = Math.max(72, Math.round(text.length * 4.8 + 14));
    const half = Math.round(width / 2);
    const bg = this.add.graphics();
    bg.setDepth(DEPTH_DECAL + 2);
    bg.fillStyle(0x0f172a, 0.82);
    bg.fillRoundedRect(x - half, y - 6, width, 12, 3);
    bg.lineStyle(1, accent, 0.85);
    bg.strokeRoundedRect(x - half + 0.5, y - 5.5, width - 1, 11, 3);

    this.add
      .text(x, y, text, {
        fontFamily: 'monospace',
        fontSize: '6px',
        fontStyle: 'bold',
        color: '#f1f5f9',
        resolution: 4,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(DEPTH_DECAL + 3);
  }

  private placeInteriorProp(
    assetId:
      | 'office_table'
      | 'office_desk'
      | 'feature_board'
      | 'lounge_sofa'
      | 'demo_kiosk'
      | 'reception_desk',
    x: number,
    footY: number,
    hotspotKind: InteriorHotspot['kind'] | null,
    labelText: string | null,
    accent: number,
  ): void {
    const entry = getAssetEntry(assetId);
    const depth = computeYSortDepth(footY);

    const sprite = this.add
      .image(x, footY, entry.key)
      .setOrigin(0.5, 1)
      .setDepth(depth)
      .setVertexRoundMode('fullAuto');

    if (hotspotKind) {
      sprite.setInteractive({ useHandCursor: true });
      sprite.on(
        Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
        (
          _pointer: Phaser.Input.Pointer,
          _localX: number,
          _localY: number,
          event: Phaser.Types.Input.EventData,
        ) => {
          event.stopPropagation();
          if (hotspotKind === 'office_table') {
            useSessionStore.getState().openModal('voice_zone', {
              voiceRoomId: officeVoiceRoomId(this.storeSlug),
              voiceRoomLabel: `Escritório ${this.getStoreName()}`,
            });
          } else {
            const targetKiosk =
              hotspotKind === 'kiosk_coupon' && !useSessionStore.getState().features.coupons
                ? 'kiosk_value'
                : hotspotKind;
            useChatStore.getState().openKiosk(targetKiosk, this.storeSlug);
          }
        },
      );
    }

    if (labelText) {
      const textY =
        assetId === 'feature_board' ? Math.round(footY + 8) : Math.round(footY - entry.height - 6);
      const pillWidth = Math.max(46, labelText.length * 4.8 + 10);
      const bg = this.add.graphics();
      bg.setDepth(depth + 2);
      bg.fillStyle(0x0f172a, 0.88);
      bg.fillRoundedRect(Math.round(x - pillWidth / 2), textY - 6, pillWidth, 12, 3);
      bg.lineStyle(1, accent, 0.85);
      bg.strokeRoundedRect(Math.round(x - pillWidth / 2) + 0.5, textY - 5.5, pillWidth - 1, 11, 3);

      this.add
        .text(x, textY, labelText, {
          fontFamily: 'monospace',
          fontSize: '6.5px',
          fontStyle: 'bold',
          color: '#f8fafc',
          resolution: 4,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(depth + 3);
    }
  }

  private setupPointerWalk(): void {
    this.input.on(
      Phaser.Input.Events.POINTER_DOWN,
      (pointer: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
        if (!this.player || currentlyOver.length > 0) {
          return;
        }
        if (!pointer.wasTouch && !pointer.leftButtonDown()) {
          return;
        }
        const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        this.player.setWalkTarget(worldPoint.x, worldPoint.y);
      },
    );
  }

  private setupCameraAndResponsiveZoom(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.layout.worldBounds.width, this.layout.worldBounds.height);

    if (this.player) {
      cam.startFollow(this.player, true, 0.14, 0.14);
    }
    cam.setRoundPixels(true);

    const applyResponsiveZoom = (gameSize: Phaser.Structs.Size) => {
      const nextZoom = computeIntegerZoom(gameSize.width, gameSize.height, 360, 220);
      this.currentZoom = nextZoom;
      cam.setZoom(nextZoom);
      cam.setRoundPixels(true);
      this.syncTelemetry(true);
    };

    applyResponsiveZoom(this.scale.gameSize);

    this.scale.on(Phaser.Scale.Events.RESIZE, applyResponsiveZoom);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, applyResponsiveZoom);
    });
  }

  private setupRealtimeAndSessionBridge(): void {
    const initialRemotes = socketClient.setSceneHandlers({
      roomId: this.roomId,
      onSnapshot: (players) => {
        this.syncRemoteSnapshots(players);
      },
      onPlayerJoined: (player) => {
        this.upsertRemotePlayer(player);
      },
      onPlayerMoved: (payload) => {
        const remote = this.remoteAvatars.get(payload.actorKey);
        if (remote) {
          remote.updateTarget(payload.x, payload.y, payload.direction, payload.isMoving);
        }
      },
      onPlayerLeft: (actorKey) => {
        this.removeRemotePlayer(actorKey);
      },
      onPlayerProfileUpdated: (player) => {
        const remote = this.remoteAvatars.get(player.actorKey);
        if (remote) {
          remote.updateProfile(player.displayName, player.skin, player.intentTag, {
            offerTopics: player.offerTopics,
            needTopics: player.needTopics,
            helpfulRepliesCount: player.helpfulRepliesCount,
            isHost: player.isHost,
          });
        }
      },
      onPositionCorrected: (payload) => {
        this.player?.setPositionImmediate(payload.x, payload.y, payload.direction);
      },
      onChatMessage: (message) => {
        const selfKey = useSessionStore.getState().actorKey;
        if (message.senderKey === selfKey) {
          this.player?.showSpeechBubble(message.bubbleText);
          return;
        }
        const remote = this.remoteAvatars.get(message.senderKey);
        remote?.showSpeechBubble(message.bubbleText);
      },
      onPlayerEmote: (payload) => {
        const selfKey = useSessionStore.getState().actorKey;
        if (payload.actorKey === selfKey) {
          this.player?.playEmote(payload.emote, payload.active);
          return;
        }
        const remote = this.remoteAvatars.get(payload.actorKey);
        remote?.playEmote(payload.emote, payload.active);
      },
      onTriggerNearbyAction: () => {
        if (this.currentHotspot) {
          this.activateHotspot(this.currentHotspot);
        }
      },
      onRequestExitStore: () => {
        void this.exitToStreet();
      },
    });

    this.syncRemoteSnapshots(initialRemotes);

    let prevSkin = useSessionStore.getState().skin;
    const unsubscribeSession = useSessionStore.subscribe((state) => {
      if (state.skin !== prevSkin) {
        prevSkin = state.skin;
        this.player?.setSkin(state.skin);
      }
      for (const [actorKey, remote] of this.remoteAvatars.entries()) {
        remote.setHighlighted(state.highlightedActorKeys.includes(actorKey));
      }
      for (const [actorKey, remote] of this.remoteAvatars.entries()) {
        if (
          state.blockedKeys.includes(actorKey) ||
          state.blockedRelatedKeys.includes(actorKey) ||
          state.mutedKeys.includes(actorKey)
        ) {
          remote.hideSpeechBubble();
        }
      }
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribeSession();
      socketClient.clearSceneHandlers(this.roomId);
      for (const remote of this.remoteAvatars.values()) {
        remote.destroy();
      }
      this.remoteAvatars.clear();
    });
  }

  private syncRemoteSnapshots(players: PlayerSnapshot[]): void {
    const incomingKeys = new Set<string>();
    const selfKey = useSessionStore.getState().actorKey;

    for (const player of players) {
      if (player.actorKey === selfKey) {
        continue;
      }
      incomingKeys.add(player.actorKey);
      this.upsertRemotePlayer(player);
    }

    for (const key of Array.from(this.remoteAvatars.keys())) {
      if (!incomingKeys.has(key)) {
        this.removeRemotePlayer(key);
      }
    }
  }

  private upsertRemotePlayer(player: PlayerSnapshot): void {
    const existing = this.remoteAvatars.get(player.actorKey);
    if (existing) {
      existing.updateProfile(player.displayName, player.skin, player.intentTag, {
        offerTopics: player.offerTopics,
        needTopics: player.needTopics,
        helpfulRepliesCount: player.helpfulRepliesCount,
        isHost: player.isHost,
      });
      existing.updateTarget(player.x, player.y, player.direction, player.isMoving);
      return;
    }

    const avatar = new RemoteAvatar(this, player);
    this.remoteAvatars.set(player.actorKey, avatar);
  }

  private removeRemotePlayer(actorKey: string): void {
    const remote = this.remoteAvatars.get(actorKey);
    if (remote) {
      remote.destroy();
      this.remoteAvatars.delete(actorKey);
    }
  }

  private findNearestHotspot(pos: Point): InteriorHotspot | null {
    let closest: InteriorHotspot | null = null;
    let closestDist = Number.POSITIVE_INFINITY;

    for (const hotspot of this.layout.hotspots) {
      const dist = Math.hypot(pos.x - hotspot.interactX, pos.y - hotspot.interactY);
      const radius = hotspot.kind === 'exit' ? 28 : 42;
      if (dist <= radius && dist < closestDist) {
        closestDist = dist;
        closest = hotspot;
      }
    }

    return closest;
  }

  private toNearbyAction(hotspot: InteriorHotspot | null): NearbyAction | null {
    if (!hotspot) {
      return null;
    }
    const label =
      hotspot.kind === 'kiosk_coupon' && !useSessionStore.getState().features.coupons
        ? 'E · Recomendar'
        : `E · ${hotspot.label}`;
    return {
      label,
      kind: hotspot.kind,
      storeSlug: this.storeSlug,
    };
  }

  private activateHotspot(hotspot: InteriorHotspot): void {
    if (hotspot.kind === 'exit') {
      void this.exitToStreet();
      return;
    }
    if (hotspot.kind === 'office_table') {
      useSessionStore.getState().openModal('voice_zone', {
        voiceRoomId: officeVoiceRoomId(this.storeSlug),
        voiceRoomLabel: `Escritório ${this.getStoreName()}`,
      });
      return;
    }
    const targetKiosk =
      hotspot.kind === 'kiosk_coupon' && !useSessionStore.getState().features.coupons
        ? 'kiosk_value'
        : hotspot.kind;
    useChatStore.getState().openKiosk(targetKiosk, this.storeSlug);
  }

  private async exitToStreet(): Promise<void> {
    if (this.isTransitioning) {
      return;
    }
    this.isTransitioning = true;
    useChatStore.getState().closeKiosk();
    useSessionStore.getState().setActiveStoreSlug(null);

    const ack = await socketClient.exitStore();
    const storeLotIndex = this.storeDetail?.lotIndex;
    const matchedLot =
      typeof storeLotIndex === 'number'
        ? BLOCK0_LAYOUT.lots.find((l) => l.lotIndex === storeLotIndex)
        : BLOCK0_LAYOUT.lots.find((l) => l.storeSlug === this.storeSlug);

    const fallbackSpawn: Point = matchedLot
      ? {
          x: matchedLot.doorRect
            ? Math.round(matchedLot.doorRect.x + matchedLot.doorRect.width / 2)
            : Math.round(matchedLot.bounds.x + matchedLot.bounds.width / 2),
          y: matchedLot.bounds.y + matchedLot.bounds.height + 12,
        }
      : { ...BLOCK0_LAYOUT.spawn };

    const spawn = ack.ok ? { x: ack.self.x, y: ack.self.y } : fallbackSpawn;
    this.scene.start('StreetProtoScene', { spawn });
  }

  private publishDebugSnapshot(
    nearbyLabel: string | null,
    nearbyAction: NearbyAction | null,
  ): SaaSTownDebugSnapshot {
    const pos = this.player ? this.player.getWorldPosition() : { ...this.layout.spawn };
    const direction = this.player ? this.player.getDirection() : 'down';
    const fps = Math.max(0, Math.round(this.game.loop.actualFps));

    const snapshot: SaaSTownDebugSnapshot = Object.freeze({
      fps,
      zoom: this.currentZoom,
      playerX: pos.x,
      playerY: pos.y,
      direction,
      districtId:
        (this.storeDetail?.streetId as SaaSTownDebugSnapshot['districtId']) ?? 'vendas-marketing',
      nearbyLabel,
      nearbyAction: nearbyAction?.label ?? null,
      roomId: this.roomId,
      remoteCount: this.remoteAvatars.size,
      phaserVersion: Phaser.VERSION,
    });

    window.__SAAS_TOWN_DEBUG__ = snapshot;
    return snapshot;
  }

  private syncTelemetry(
    forceLookup: boolean,
    precomputedLabel?: string | null,
    precomputedAction?: NearbyAction | null,
  ): void {
    const pos = this.player ? this.player.getWorldPosition() : { ...this.layout.spawn };
    let label: string | null;
    let action: NearbyAction | null;
    const storeName = this.getStoreName();

    if (forceLookup) {
      const hotspot = this.findNearestHotspot(pos);
      this.currentHotspot = hotspot;
      label = hotspot ? `${storeName} · ${hotspot.label}` : `${storeName} · Showroom`;
      action = this.toNearbyAction(hotspot);
    } else {
      label = precomputedLabel ?? this.lastNearbyLabel;
      action =
        precomputedAction !== undefined
          ? precomputedAction
          : this.toNearbyAction(this.currentHotspot);
    }

    this.lastNearbyLabel = label;
    this.lastNearbyActionKey = action ? `${action.kind}:${action.label}` : null;
    const snapshot = this.publishDebugSnapshot(label, action);

    useHudStore.getState().setTelemetry({
      fps: snapshot.fps,
      zoom: snapshot.zoom,
      playerPos: { x: snapshot.playerX, y: snapshot.playerY },
      playerDirection: snapshot.direction,
      nearbyLabel: snapshot.nearbyLabel,
      nearbyAction: action,
      roomId: this.roomId,
      remoteCount: snapshot.remoteCount,
    });
  }
}
