import {
  ALL_LOTS,
  type BillboardSlotDefinition,
  BLOCK0_LAYOUT,
  type BlockPropPlacement,
  type Direction,
  type DistrictId,
  EXPANSION_BLOCKS,
  getActiveColliders,
  getDistrictAtPoint,
  getLotDoorStandPoint,
  isStoreRecentlyApproved,
  type LotDefinition,
  type PlayerSnapshot,
  type Point,
  type PublicStoreDetail,
  type RoomId,
  STREET_ROOM_ID,
  TILE_SIZE,
} from '@saas-town/shared';
import Phaser from 'phaser';
import { recordStoreAnalytics } from '../../network/apiClient.js';
import { socketClient } from '../../network/socketClient.js';
import { useChatStore } from '../../store/useChatStore.js';
import { type NearbyAction, useHudStore } from '../../store/useHudStore.js';
import { useSessionStore } from '../../store/useSessionStore.js';
import { useVoiceStore } from '../../store/useVoiceStore.js';
import { getAssetEntry, TILESET_META } from '../assets/assetManifest.js';
import { isTextInputFocused } from '../entities/avatarAnimations.js';
import { PlayerAvatar } from '../entities/PlayerAvatar.js';
import { RemoteAvatar } from '../entities/RemoteAvatar.js';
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
  districtId: DistrictId;
  nearbyLabel: string | null;
  nearbyAction: string | null;
  roomId: RoomId;
  remoteCount: number;
  phaserVersion: string;
}

declare global {
  interface Window {
    __SAAS_TOWN_DEBUG__?: Readonly<SaaSTownDebugSnapshot>;
  }
}

export interface StreetSceneInitData {
  initialStoreSlug?: string | null;
  spawn?: Point;
}

interface NearbyAnchor {
  x: number;
  y: number;
  radius: number;
  label: string;
  action: NearbyAction | null;
}

export class StreetProtoScene extends Phaser.Scene {
  private player: PlayerAvatar | null = null;
  private readonly remoteAvatars = new Map<string, RemoteAvatar>();
  private currentZoom = 2;
  private hudSyncElapsedMs = 0;
  private lastNearbyLabel: string | null = null;
  private lastNearbyActionKey: string | null = null;
  private currentNearbyAction: NearbyAction | null = null;
  private readonly propAnchors: NearbyAnchor[] = [];
  private readonly lotAnchors: NearbyAnchor[] = [];
  private readonly billboardAnchors: NearbyAnchor[] = [];
  private readonly lotDisplayObjects: Phaser.GameObjects.GameObject[] = [];
  private readonly billboardDisplayObjects: Phaser.GameObjects.GameObject[] = [];
  private readonly barrierDisplayObjects: Phaser.GameObjects.GameObject[] = [];
  private interactKey: Phaser.Input.Keyboard.Key | null = null;
  private isTransitioning = false;
  private initData: StreetSceneInitData = {};

  constructor() {
    super('StreetProtoScene');
  }

  public init(data?: StreetSceneInitData): void {
    this.initData = data ?? {};
    this.isTransitioning = false;
  }

  public create(): void {
    this.propAnchors.length = 0;
    this.lotAnchors.length = 0;
    this.billboardAnchors.length = 0;
    this.lotDisplayObjects.length = 0;
    this.billboardDisplayObjects.length = 0;
    this.barrierDisplayObjects.length = 0;
    this.remoteAvatars.clear();
    this.currentNearbyAction = null;
    this.lastNearbyLabel = null;
    this.lastNearbyActionKey = null;

    useSessionStore.getState().setActiveStoreSlug(null);

    this.buildGroundLayer();
    this.renderProps();
    this.renderDynamicLots();
    this.renderExpansionBarriers();
    this.renderDynamicBillboards();

    const { spawn, teleportLot } = this.resolveInitialSpawn();
    const session = useSessionStore.getState();
    const activeColliders = getActiveColliders(session.unlockedBlocks).map((c) => c.rect);

    this.player = new PlayerAvatar(this, spawn.x, spawn.y, activeColliders, {
      skin: session.skin,
      worldBounds: BLOCK0_LAYOUT.worldBounds,
      onMoveEmit: (move) => {
        socketClient.emitMove(move);
      },
    });

    if (this.input.keyboard) {
      this.interactKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E, false);
    }

    this.setupPointerWalk();
    this.setupCameraAndResponsiveZoom();
    this.setupRealtimeAndSessionBridge(teleportLot);
    this.syncTelemetry(true);
  }

  public override update(_time: number, delta: number): void {
    if (!this.player) {
      return;
    }

    this.player.updateMovement(delta);

    for (const remote of this.remoteAvatars.values()) {
      remote.tick(delta);
    }

    if (
      this.interactKey &&
      !isTextInputFocused() &&
      Phaser.Input.Keyboard.JustDown(this.interactKey) &&
      this.currentNearbyAction
    ) {
      this.executeNearbyAction(this.currentNearbyAction);
    }

    this.hudSyncElapsedMs += delta;
    const nearby = this.findNearbyAnchor(this.player.getWorldPosition());
    const nextLabel = nearby?.label ?? null;
    const nextAction = nearby?.action ?? null;
    const nextActionKey = nextAction
      ? `${nextAction.kind}:${nextAction.storeSlug ?? nextAction.lotIndex ?? nextAction.slotId ?? nextAction.label}`
      : null;

    const changed =
      nextLabel !== this.lastNearbyLabel || nextActionKey !== this.lastNearbyActionKey;

    this.currentNearbyAction = nextAction;

    if (changed || this.hudSyncElapsedMs >= 100) {
      this.hudSyncElapsedMs = 0;
      this.lastNearbyLabel = nextLabel;
      this.lastNearbyActionKey = nextActionKey;
      this.syncTelemetry(false, nextLabel, nextAction);
    } else {
      this.publishDebugSnapshot(nextLabel, nextAction);
    }
  }

  private resolveInitialSpawn(): {
    spawn: Point;
    teleportLot: { streetId: string; lotIndex: number } | null;
  } {
    if (this.initData.spawn) {
      return { spawn: this.initData.spawn, teleportLot: null };
    }

    const slug = this.initData.initialStoreSlug?.toLowerCase();
    if (slug) {
      const storeFromState = useSessionStore
        .getState()
        .townStores.find((s) => s.slug.toLowerCase() === slug);

      if (storeFromState && storeFromState.lotIndex !== null) {
        const lot = ALL_LOTS.find(
          (l) => l.streetId === storeFromState.streetId && l.lotIndex === storeFromState.lotIndex,
        );
        if (lot) {
          return {
            spawn: getLotDoorStandPoint(lot),
            teleportLot: { streetId: lot.streetId, lotIndex: lot.lotIndex },
          };
        }
      }

      const matchedLot = ALL_LOTS.find((lot) => lot.storeSlug?.toLowerCase() === slug);
      if (matchedLot) {
        return {
          spawn: getLotDoorStandPoint(matchedLot),
          teleportLot: { streetId: matchedLot.streetId, lotIndex: matchedLot.lotIndex },
        };
      }
    }

    return { spawn: { ...BLOCK0_LAYOUT.spawn }, teleportLot: null };
  }

  private setupRealtimeAndSessionBridge(
    teleportLot: { streetId: string; lotIndex: number } | null,
  ): void {
    const initialRemotes = socketClient.setSceneHandlers({
      roomId: STREET_ROOM_ID,
      onSnapshot: (players, self) => {
        this.syncRemoteSnapshots(players);
        this.player?.setPositionImmediate(self.x, self.y, self.direction);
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
        if (this.currentNearbyAction) {
          this.executeNearbyAction(this.currentNearbyAction);
        }
      },
      onTownStoresChanged: () => {
        const unlocked = useSessionStore.getState().unlockedBlocks;
        this.player?.setSolidRects(getActiveColliders(unlocked).map((c) => c.rect));
        this.renderDynamicLots();
        this.renderExpansionBarriers();
        this.renderDynamicBillboards();
        this.syncTelemetry(true);
      },
    });

    this.syncRemoteSnapshots(initialRemotes);

    if (teleportLot) {
      void socketClient.teleportLot(teleportLot);
    }

    let prevSkin = useSessionStore.getState().skin;
    let prevTownStores = useSessionStore.getState().townStores;
    let prevReservedKeys = useSessionStore.getState().reservedLotKeys;
    let prevUnlocked = useSessionStore.getState().unlockedBlocks;
    let prevBillboards = useSessionStore.getState().billboards;

    const unsubscribeSession = useSessionStore.subscribe((state) => {
      if (state.skin !== prevSkin) {
        prevSkin = state.skin;
        this.player?.setSkin(state.skin);
      }
      if (
        state.townStores !== prevTownStores ||
        state.reservedLotKeys !== prevReservedKeys ||
        state.unlockedBlocks !== prevUnlocked
      ) {
        const unlockedChanged = state.unlockedBlocks !== prevUnlocked;
        prevTownStores = state.townStores;
        prevReservedKeys = state.reservedLotKeys;
        prevUnlocked = state.unlockedBlocks;
        if (unlockedChanged) {
          this.player?.setSolidRects(getActiveColliders(state.unlockedBlocks).map((c) => c.rect));
        }
        this.renderDynamicLots();
        this.renderExpansionBarriers();
        this.syncTelemetry(true);
      }
      if (state.billboards !== prevBillboards) {
        prevBillboards = state.billboards;
        this.renderDynamicBillboards();
        this.syncTelemetry(true);
      }
      for (const [actorKey, remote] of this.remoteAvatars.entries()) {
        remote.setHighlighted(state.highlightedActorKeys.includes(actorKey));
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
      socketClient.clearSceneHandlers(STREET_ROOM_ID);
      for (const remote of this.remoteAvatars.values()) {
        remote.destroy();
      }
      this.remoteAvatars.clear();
      this.clearDynamicLots();
      this.clearExpansionBarriers();
      this.clearDynamicBillboards();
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
      existing.setHighlighted(
        useSessionStore.getState().highlightedActorKeys.includes(player.actorKey),
      );
      return;
    }

    const avatar = new RemoteAvatar(this, player);
    avatar.setHighlighted(
      useSessionStore.getState().highlightedActorKeys.includes(player.actorKey),
    );
    this.remoteAvatars.set(player.actorKey, avatar);
  }

  private removeRemotePlayer(actorKey: string): void {
    const remote = this.remoteAvatars.get(actorKey);
    if (remote) {
      remote.destroy();
      this.remoteAvatars.delete(actorKey);
    }
  }

  private executeNearbyAction(action: NearbyAction): void {
    if (action.kind === 'enter_store' && action.storeSlug) {
      void this.enterStoreInterior(action.storeSlug);
      return;
    }
    if (action.kind === 'claim_lot') {
      useSessionStore.getState().openModal('create_store', {
        lotIndex: action.lotIndex ?? null,
        streetId: action.storeSlug ?? null,
      });
      return;
    }
    if (action.kind === 'plaza_voice' && action.voiceRoomId) {
      useSessionStore.getState().openModal('voice_zone', {
        voiceRoomId: action.voiceRoomId,
        voiceRoomLabel: action.label.replace(/^E\s*·\s*/i, ''),
      });
      return;
    }
    if (action.kind === 'plaza_requests') {
      useSessionStore.getState().openModal('plaza_requests');
      return;
    }
    if (action.kind === 'plaza_events') {
      useSessionStore.getState().openModal('plaza_events');
      return;
    }
    if (action.kind === 'outdoor' && action.slotId) {
      const slotDef = BLOCK0_LAYOUT.billboardSlots.find((s) => s.slotId === action.slotId);
      if (slotDef) {
        this.openBillboardSlot(slotDef);
      }
    }
  }

  private async enterStoreInterior(storeSlug: string): Promise<void> {
    if (this.isTransitioning) {
      return;
    }
    this.isTransitioning = true;

    useChatStore.getState().closeKiosk();
    const ack = await socketClient.enterStore(storeSlug);
    const spawn = ack.ok ? { x: ack.self.x, y: ack.self.y } : undefined;

    this.scene.start('StoreInteriorScene', {
      storeSlug,
      spawn,
    });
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
      throw new Error('Falha ao criar camada de solo da Metrópole.');
    }

    groundLayer.setDepth(DEPTH_GROUND);
    groundLayer.setVertexRoundMode('fullAuto');
  }

  private clearDynamicLots(): void {
    for (const obj of this.lotDisplayObjects) {
      obj.destroy();
    }
    this.lotDisplayObjects.length = 0;
    this.lotAnchors.length = 0;
  }

  private clearExpansionBarriers(): void {
    for (const obj of this.barrierDisplayObjects) {
      obj.destroy();
    }
    this.barrierDisplayObjects.length = 0;
  }

  private clearDynamicBillboards(): void {
    for (const obj of this.billboardDisplayObjects) {
      obj.destroy();
    }
    this.billboardDisplayObjects.length = 0;
    this.billboardAnchors.length = 0;
  }

  private findBillboardSlotForProp(prop: BlockPropPlacement): BillboardSlotDefinition | undefined {
    return BLOCK0_LAYOUT.billboardSlots.find(
      (slot) => slot.slotId === prop.id || (slot.x === prop.x && slot.y === prop.y),
    );
  }

  private openBillboardSlot(slotDef: BillboardSlotDefinition): void {
    const state = useSessionStore.getState();
    const active = state.billboards.find((b) => b.slotId === slotDef.slotId);
    if (active) {
      if (active.storeId) {
        void recordStoreAnalytics(active.storeId, 'outdoor_click', state.actorKey);
      }
      state.setSelectedOutdoor(active);
      return;
    }

    state.setSelectedOutdoor({
      ...slotDef,
      storeId: null,
      storeSlug: null,
      storeName: slotDef.defaultLabel,
      accentColor: '#38bdf8',
      tagline: 'Espaço de destaque rotativo na SaaS Town.',
      isNew: false,
    });
  }

  private trackLotObject<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.lotDisplayObjects.push(obj);
    return obj;
  }

  private renderDynamicLots(): void {
    this.clearDynamicLots();

    const { townStores, reservedLotKeys, unlockedBlocks } = useSessionStore.getState();

    for (const lot of ALL_LOTS) {
      const dynamicStore = townStores.find(
        (store) => store.streetId === lot.streetId && store.lotIndex === lot.lotIndex,
      );
      const isUnlocked =
        lot.blockIndex === 0 ||
        unlockedBlocks.some((b) => b.streetId === lot.streetId && b.blockIndex === lot.blockIndex);

      if (dynamicStore) {
        this.renderOccupiedStoreLot(lot, dynamicStore);
      } else if (!isUnlocked) {
        this.renderLockedExpansionLot(lot);
      } else if (reservedLotKeys.includes(`${lot.streetId}:${lot.lotIndex}`)) {
        this.renderReservedLot(lot);
      } else {
        this.renderFreeLot(lot);
      }
    }
  }

  private renderOccupiedStoreLot(lot: LotDefinition, store: PublicStoreDetail): void {
    const { bounds, collider, doorRect } = lot;
    const accentNum = hexColorToNumber(store.accentColor);
    const centerX = Math.round(bounds.x + bounds.width / 2);
    const facadeBottomY = collider.y + collider.height;
    const facadeDepth = computeYSortDepth(facadeBottomY);
    const hasInterior = store.hasInterior || !store.isDemo;
    const isNewStore =
      !store.isDemo && (Boolean(store.isNew) || isStoreRecentlyApproved(store.approvedAt ?? null));
    const facadeStyle = store.facadeStyle ?? lot.facadeStyle ?? 'brick';
    const isTower = facadeStyle === 'corporate_tower';

    // 1. Fachada (`corporate_tower` 112x128 ou `brick_wall` 112x112)
    const facadeEntry = getAssetEntry(isTower ? 'corporate_tower' : 'brick_wall');
    const facadeTopY = isTower ? bounds.y - (facadeEntry.height - bounds.height) : bounds.y;

    this.trackLotObject(
      this.add
        .image(bounds.x, facadeTopY, facadeEntry.key)
        .setOrigin(0, 0)
        .setDepth(facadeDepth)
        .setVertexRoundMode('fullAuto'),
    );

    // 2. Divisão de profundidade do telhado (parapeito + telhado em camada overhead)
    this.trackLotObject(
      this.add
        .image(bounds.x, facadeTopY, facadeEntry.key)
        .setOrigin(0, 0)
        .setCrop(0, 0, facadeEntry.width, isTower ? 46 : 40)
        .setDepth(DEPTH_OVERHEAD)
        .setVertexRoundMode('fullAuto'),
    );

    // 3. Porta de vidro alinhada ao térreo
    const doorEntry = getAssetEntry('glass_door');
    const doorCenterX = doorRect ? Math.round(doorRect.x + doorRect.width / 2) : centerX;
    const doorSprite = this.trackLotObject(
      this.add
        .image(doorCenterX, bounds.y + bounds.height, doorEntry.key)
        .setOrigin(doorEntry.originX, doorEntry.originY)
        .setDepth(facadeDepth + 1)
        .setVertexRoundMode('fullAuto'),
    );

    if (hasInterior) {
      doorSprite.setInteractive({ useHandCursor: true });
      doorSprite.on(
        Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
        (
          _pointer: Phaser.Input.Pointer,
          _localX: number,
          _localY: number,
          event: Phaser.Types.Input.EventData,
        ) => {
          event.stopPropagation();
          void this.enterStoreInterior(store.slug);
        },
      );
    }

    // 4. Toldo na cor da marca (camada overhead)
    const awningEntry = getAssetEntry('awning');
    const awningY = bounds.y + bounds.height - 36;
    const awning = this.trackLotObject(
      this.add
        .image(centerX, awningY, awningEntry.key)
        .setOrigin(awningEntry.originX, awningEntry.originY)
        .setDepth(DEPTH_OVERHEAD + 10)
        .setVertexRoundMode('fullAuto'),
    );

    if (this.renderer.type === Phaser.WEBGL) {
      awning.setTint(accentNum).setTintMode(Phaser.TintModes.MULTIPLY);
    }

    // 5. Letreiro comercial nítido na platibanda
    const signY = facadeTopY + 34;
    const signBg = this.trackLotObject(this.add.graphics());
    signBg.setDepth(DEPTH_OVERHEAD + 15);
    signBg.fillStyle(0x0f172a, 0.94);
    signBg.fillRect(bounds.x + 8, signY - 8, bounds.width - 16, 16);
    signBg.lineStyle(1, accentNum, 0.95);
    signBg.strokeRect(bounds.x + 8.5, signY - 7.5, bounds.width - 17, 15);

    const shortName = store.name.length > 12 ? `${store.name.slice(0, 11)}…` : store.name;
    const hasCornerBadge = store.isDemo || isNewStore;

    this.trackLotObject(
      this.add
        .text(hasCornerBadge ? centerX - 12 : centerX, signY, shortName, {
          fontFamily: 'monospace',
          fontSize: '7.5px',
          fontStyle: 'bold',
          color: '#f8fafc',
          resolution: 4,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(DEPTH_OVERHEAD + 16),
    );

    if (store.isDemo) {
      const pillX = bounds.x + bounds.width - 23;
      signBg.fillStyle(accentNum, 0.95);
      signBg.fillRect(pillX - 12, signY - 4, 22, 8);

      this.trackLotObject(
        this.add
          .text(pillX - 1, signY, 'Demo', {
            fontFamily: 'monospace',
            fontSize: '6px',
            fontStyle: 'bold',
            color: '#ffffff',
            resolution: 4,
          })
          .setOrigin(0.5, 0.5)
          .setDepth(DEPTH_OVERHEAD + 16),
      );
    } else if (isNewStore) {
      const badgeY = facadeTopY + 14;
      signBg.fillStyle(0x065f46, 0.95);
      signBg.fillRoundedRect(centerX - 38, badgeY - 5, 76, 10, 3);
      signBg.lineStyle(1, 0x34d399, 0.95);
      signBg.strokeRoundedRect(centerX - 37.5, badgeY - 4.5, 75, 9, 3);

      this.trackLotObject(
        this.add
          .text(centerX, badgeY, 'Recém-inaugurado', {
            fontFamily: 'monospace',
            fontSize: '5.5px',
            fontStyle: 'bold',
            color: '#a7f3d0',
            resolution: 4,
          })
          .setOrigin(0.5, 0.5)
          .setDepth(DEPTH_OVERHEAD + 16),
      );
    }

    // Indicador verde "De plantão" quando o dono está online na loja
    const ownerPresence = useVoiceStore.getState().officePresences[store.slug];
    if (ownerPresence?.ownerOnline) {
      const statusY = facadeTopY + 52;
      signBg.fillStyle(0x064e3b, 0.95);
      signBg.fillRoundedRect(centerX - 28, statusY - 5, 56, 10, 3);
      signBg.lineStyle(1, 0x34d399, 0.95);
      signBg.strokeRoundedRect(centerX - 27.5, statusY - 4.5, 55, 9, 3);

      this.trackLotObject(
        this.add
          .text(centerX, statusY, '● De plantão', {
            fontFamily: 'monospace',
            fontSize: '5.5px',
            fontStyle: 'bold',
            color: '#6ee7b7',
            resolution: 4,
          })
          .setOrigin(0.5, 0.5)
          .setDepth(DEPTH_OVERHEAD + 16),
      );
    }

    const suffix = store.isDemo
      ? 'Loja demonstração · Porta aberta'
      : isNewStore
        ? 'Recém-inaugurado · Porta aberta'
        : 'Porta aberta';

    this.lotAnchors.push({
      x: doorCenterX,
      y: bounds.y + bounds.height,
      radius: 46,
      label: `${store.name} (${suffix})`,
      action: hasInterior
        ? {
            label: `E · Entrar na ${store.name}`,
            kind: 'enter_store',
            storeSlug: store.slug,
          }
        : null,
    });
  }

  private renderLockedExpansionLot(lot: LotDefinition): void {
    const { collider } = lot;
    const border = this.trackLotObject(this.add.graphics());
    border.setDepth(DEPTH_DECAL);
    border.lineStyle(1, 0xf97316, 0.55);
    border.strokeRect(collider.x + 2.5, collider.y + 2.5, collider.width - 5, collider.height - 5);
    border.fillStyle(0x431407, 0.14);
    border.fillRect(collider.x + 3, collider.y + 3, collider.width - 6, collider.height - 6);
  }

  private renderReservedLot(lot: LotDefinition): void {
    const { bounds, collider } = lot;
    const centerX = Math.round(bounds.x + bounds.width / 2);

    const border = this.trackLotObject(this.add.graphics());
    border.setDepth(DEPTH_DECAL);
    border.lineStyle(1, 0xf59e0b, 0.8);
    border.strokeRect(collider.x + 2.5, collider.y + 2.5, collider.width - 5, collider.height - 5);
    border.fillStyle(0x451a03, 0.18);
    border.fillRect(collider.x + 3, collider.y + 3, collider.width - 6, collider.height - 6);

    const signEntry = getAssetEntry('free_lot_sign');
    const signY = collider.y + collider.height - 14;
    const signDepth = computeYSortDepth(signY);

    this.trackLotObject(
      this.add
        .image(centerX, signY, signEntry.key)
        .setOrigin(signEntry.originX, signEntry.originY)
        .setDepth(signDepth)
        .setVertexRoundMode('fullAuto'),
    );

    const labelY = signY + 8;
    const badge = this.trackLotObject(this.add.graphics());
    badge.setDepth(signDepth + 1);
    badge.fillStyle(0x0f172a, 0.9);
    badge.fillRect(centerX - 38, labelY - 6, 76, 12);
    badge.lineStyle(1, 0xf59e0b, 0.9);
    badge.strokeRect(centerX - 37.5, labelY - 5.5, 75, 11);

    this.trackLotObject(
      this.add
        .text(centerX, labelY, 'Lote Reservado', {
          fontFamily: 'monospace',
          fontSize: '6.5px',
          fontStyle: 'bold',
          color: '#fde68a',
          resolution: 4,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(signDepth + 2),
    );

    this.lotAnchors.push({
      x: centerX,
      y: collider.y + collider.height + 16,
      radius: 42,
      label: `Lote ${lot.lotIndex + 1} · Em revisão`,
      action: null,
    });
  }

  private renderFreeLot(lot: LotDefinition): void {
    const { bounds, collider } = lot;
    const centerX = Math.round(bounds.x + bounds.width / 2);

    const border = this.trackLotObject(this.add.graphics());
    border.setDepth(DEPTH_DECAL);
    border.lineStyle(1, 0x94a3b8, 0.75);
    border.strokeRect(collider.x + 2.5, collider.y + 2.5, collider.width - 5, collider.height - 5);
    border.fillStyle(0x0f172a, 0.12);
    border.fillRect(collider.x + 3, collider.y + 3, collider.width - 6, collider.height - 6);

    const signEntry = getAssetEntry('free_lot_sign');
    const signY = collider.y + collider.height - 14;
    const signDepth = computeYSortDepth(signY);

    const signSprite = this.trackLotObject(
      this.add
        .image(centerX, signY, signEntry.key)
        .setOrigin(signEntry.originX, signEntry.originY)
        .setDepth(signDepth)
        .setVertexRoundMode('fullAuto'),
    );

    signSprite.setInteractive({ useHandCursor: true });
    signSprite.on(
      Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
      (
        _pointer: Phaser.Input.Pointer,
        _localX: number,
        _localY: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        event.stopPropagation();
        useSessionStore.getState().openModal('create_store', {
          lotIndex: lot.lotIndex,
          streetId: lot.streetId,
        });
      },
    );

    const labelY = signY + 8;
    const badge = this.trackLotObject(this.add.graphics());
    badge.setDepth(signDepth + 1);
    badge.fillStyle(0x0f172a, 0.88);
    badge.fillRect(centerX - 34, labelY - 6, 68, 12);
    badge.lineStyle(1, 0x34d399, 0.85);
    badge.strokeRect(centerX - 33.5, labelY - 5.5, 67, 11);

    this.trackLotObject(
      this.add
        .text(centerX, labelY, 'Lote Livre +', {
          fontFamily: 'monospace',
          fontSize: '7px',
          fontStyle: 'bold',
          color: '#a7f3d0',
          resolution: 4,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(signDepth + 2),
    );

    this.lotAnchors.push({
      x: centerX,
      y: collider.y + collider.height + 16,
      radius: 42,
      label: `Lote Livre + (Lote ${lot.lotIndex + 1} disponível)`,
      action: {
        label: `E · Cadastrar SaaS (Lote ${lot.lotIndex + 1})`,
        kind: 'claim_lot',
        lotIndex: lot.lotIndex,
        storeSlug: lot.streetId,
      },
    });
  }

  private renderExpansionBarriers(): void {
    this.clearExpansionBarriers();
    const { unlockedBlocks } = useSessionStore.getState();

    for (const block of EXPANSION_BLOCKS) {
      const unlocked = unlockedBlocks.some(
        (b) => b.streetId === block.streetId && b.blockIndex === block.blockIndex,
      );
      if (unlocked) {
        continue;
      }

      const entry = getAssetEntry('expansion_barrier');
      const depth = computeYSortDepth(block.prop.y);

      this.barrierDisplayObjects.push(
        this.add
          .image(block.prop.x, block.prop.y, entry.key)
          .setOrigin(entry.originX, entry.originY)
          .setDepth(depth)
          .setVertexRoundMode('fullAuto'),
      );

      const bg = this.add.graphics();
      bg.setDepth(depth + 1);
      bg.fillStyle(0x0f172a, 0.9);
      bg.fillRoundedRect(block.prop.x - 32, block.prop.y - 42, 64, 12, 3);
      bg.lineStyle(1, 0xf97316, 0.9);
      bg.strokeRoundedRect(block.prop.x - 31.5, block.prop.y - 41.5, 63, 11, 3);
      this.barrierDisplayObjects.push(bg);

      this.barrierDisplayObjects.push(
        this.add
          .text(block.prop.x, block.prop.y - 36, 'Expansão', {
            fontFamily: 'monospace',
            fontSize: '6.5px',
            fontStyle: 'bold',
            color: '#fdba74',
            resolution: 4,
          })
          .setOrigin(0.5, 0.5)
          .setDepth(depth + 2),
      );
    }
  }

  private renderDynamicBillboards(): void {
    this.clearDynamicBillboards();
    const { billboards } = useSessionStore.getState();

    for (const slotDef of BLOCK0_LAYOUT.billboardSlots) {
      const active = billboards.find((b) => b.slotId === slotDef.slotId);
      const label = active?.storeName ?? slotDef.defaultLabel;
      const accent = hexColorToNumber(active?.accentColor ?? '#38bdf8');
      const isTower = slotDef.kind === 'tower';
      const depth =
        slotDef.kind === 'street' ? computeYSortDepth(slotDef.y) + 3 : DEPTH_OVERHEAD + 60;
      const pillWidth = Math.max(54, label.length * 5 + 12);
      const textY = Math.round(slotDef.y - (isTower ? 50 : slotDef.kind === 'roof' ? 36 : 48));

      const bg = this.add.graphics();
      const pillX = Math.round(slotDef.x - pillWidth / 2);
      const pillY = textY - 7;
      bg.setDepth(depth);
      bg.fillStyle(0x0f172a, 0.94);
      bg.fillRoundedRect(pillX, pillY, pillWidth, 14, 3);
      bg.lineStyle(1, accent, 0.95);
      bg.strokeRoundedRect(pillX + 0.5, pillY + 0.5, pillWidth - 1, 13, 3);
      bg.setInteractive(
        new Phaser.Geom.Rectangle(pillX, pillY, pillWidth, 14),
        Phaser.Geom.Rectangle.Contains,
      );
      if (bg.input) {
        bg.input.cursor = 'pointer';
      }
      bg.on(
        Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
        (
          _pointer: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          event: Phaser.Types.Input.EventData,
        ) => {
          event.stopPropagation();
          this.openBillboardSlot(slotDef);
        },
      );
      this.billboardDisplayObjects.push(bg);

      const textObj = this.add
        .text(slotDef.x, textY, label, {
          fontFamily: 'monospace',
          fontSize: '6.5px',
          fontStyle: 'bold',
          color: '#f8fafc',
          resolution: 4,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(depth + 1)
        .setInteractive({ useHandCursor: true });

      textObj.on(
        Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
        (
          _pointer: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          event: Phaser.Types.Input.EventData,
        ) => {
          event.stopPropagation();
          this.openBillboardSlot(slotDef);
        },
      );
      this.billboardDisplayObjects.push(textObj);

      if (slotDef.kind !== 'roof') {
        this.billboardAnchors.push({
          x: slotDef.x,
          y: slotDef.kind === 'tower' ? slotDef.y + 84 : slotDef.y,
          radius: 48,
          label: `Outdoor · ${label}`,
          action: {
            label: 'E · Ver outdoor',
            kind: 'outdoor',
            slotId: slotDef.slotId,
          },
        });
      }
    }
  }

  private renderProps(): void {
    for (const prop of BLOCK0_LAYOUT.props) {
      this.renderSingleProp(prop, this.findBillboardSlotForProp(prop));
    }

    // Hotspots interativos da Praça Central
    for (const hotspot of BLOCK0_LAYOUT.plazaHotspots) {
      if (hotspot.kind === 'voice_table' && hotspot.voiceRoomId) {
        this.propAnchors.push({
          x: hotspot.interactX,
          y: hotspot.interactY,
          radius: 44,
          label: `Praça Central · ${hotspot.label}`,
          action: {
            label: `E · ${hotspot.label}`,
            kind: 'plaza_voice',
            voiceRoomId: hotspot.voiceRoomId,
          },
        });
      } else if (hotspot.kind === 'request_board') {
        this.propAnchors.push({
          x: hotspot.interactX,
          y: hotspot.interactY,
          radius: 44,
          label: 'Mural “Estou procurando…”',
          action: {
            label: 'E · Mural de Pedidos',
            kind: 'plaza_requests',
          },
        });
      } else if (hotspot.kind === 'events_board') {
        this.propAnchors.push({
          x: hotspot.interactX,
          y: hotspot.interactY,
          radius: 44,
          label: 'Quadro de Eventos · Praça Central',
          action: {
            label: 'E · Quadro de Eventos',
            kind: 'plaza_events',
          },
        });
      }
    }
  }

  private renderSingleProp(
    prop: BlockPropPlacement,
    matchedBillboardSlot?: BillboardSlotDefinition,
  ): void {
    const entry = getAssetEntry(prop.assetId);
    const depth =
      entry.depthRule === 'overhead'
        ? DEPTH_OVERHEAD + 50
        : entry.depthRule === 'ground'
          ? DEPTH_GROUND + 5
          : computeYSortDepth(prop.y);

    const sprite = this.add
      .image(prop.x, prop.y, entry.key)
      .setOrigin(entry.originX, entry.originY)
      .setDepth(depth)
      .setVertexRoundMode('fullAuto');

    const isBillboardAsset =
      prop.assetId === 'billboard_street' ||
      prop.assetId === 'billboard_roof' ||
      prop.assetId === 'billboard_tower';

    if (matchedBillboardSlot || isBillboardAsset) {
      sprite.setInteractive({ useHandCursor: true });
      sprite.on(
        Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
        (
          _pointer: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          event: Phaser.Types.Input.EventData,
        ) => {
          event.stopPropagation();
          if (matchedBillboardSlot) {
            this.openBillboardSlot(matchedBillboardSlot);
          } else {
            useSessionStore.getState().setSelectedOutdoor({
              slotId: prop.id,
              x: prop.x,
              y: prop.y,
              kind:
                prop.assetId === 'billboard_tower'
                  ? 'tower'
                  : prop.assetId === 'billboard_roof'
                    ? 'roof'
                    : 'street',
              defaultLabel: prop.label ?? 'Destaque SaaS',
              storeId: null,
              storeSlug: null,
              storeName: prop.label ?? 'Destaque SaaS',
              accentColor: '#38bdf8',
              tagline: 'Espaço de destaque rotativo na SaaS Town.',
              isNew: false,
            });
          }
        },
      );
    } else if (prop.assetId === 'voice_table') {
      const matched = BLOCK0_LAYOUT.plazaHotspots.find(
        (h) => h.kind === 'voice_table' && prop.id.endsWith(h.id),
      );
      if (matched?.voiceRoomId) {
        sprite.setInteractive({ useHandCursor: true });
        sprite.on(
          Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
          (
            _pointer: Phaser.Input.Pointer,
            _lx: number,
            _ly: number,
            event: Phaser.Types.Input.EventData,
          ) => {
            event.stopPropagation();
            useSessionStore.getState().openModal('voice_zone', {
              voiceRoomId: matched.voiceRoomId,
              voiceRoomLabel: matched.label,
            });
          },
        );
      }
    } else if (prop.assetId === 'request_board' || prop.assetId === 'events_board') {
      const modalKind = prop.assetId === 'request_board' ? 'plaza_requests' : 'plaza_events';
      sprite.setInteractive({ useHandCursor: true });
      sprite.on(
        Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN,
        (
          _pointer: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          event: Phaser.Types.Input.EventData,
        ) => {
          event.stopPropagation();
          useSessionStore.getState().openModal(modalKind);
        },
      );
    }

    if (prop.label && !matchedBillboardSlot) {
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

    const isPlazaInteractive =
      prop.assetId === 'voice_table' ||
      prop.assetId === 'request_board' ||
      prop.assetId === 'events_board' ||
      prop.assetId === 'fountain' ||
      prop.assetId === 'corporate_tower_tall';

    if (prop.assetId !== 'billboard_roof' && !isPlazaInteractive) {
      this.propAnchors.push({
        x: prop.x,
        y: prop.y,
        radius: 40,
        label,
        action: null,
      });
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
    cam.setBounds(0, 0, BLOCK0_LAYOUT.worldBounds.width, BLOCK0_LAYOUT.worldBounds.height);

    if (this.player) {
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

    this.scale.on(Phaser.Scale.Events.RESIZE, applyResponsiveZoom);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, applyResponsiveZoom);
    });
  }

  private findNearbyAnchor(pos: Point): NearbyAnchor | null {
    let closest: NearbyAnchor | null = null;
    let closestDist = Number.POSITIVE_INFINITY;

    const allAnchors = [...this.lotAnchors, ...this.billboardAnchors, ...this.propAnchors];
    for (const anchor of allAnchors) {
      const dist = Math.hypot(pos.x - anchor.x, pos.y - anchor.y);
      if (dist <= anchor.radius && dist < closestDist) {
        closestDist = dist;
        closest = anchor;
      }
    }

    return closest;
  }

  private publishDebugSnapshot(
    nearbyLabel: string | null,
    nearbyAction: NearbyAction | null,
  ): SaaSTownDebugSnapshot {
    const pos = this.player ? this.player.getWorldPosition() : { ...BLOCK0_LAYOUT.spawn };
    const direction = this.player ? this.player.getDirection() : 'down';
    const fps = Math.max(0, Math.round(this.game.loop.actualFps));

    const snapshot: SaaSTownDebugSnapshot = Object.freeze({
      fps,
      zoom: this.currentZoom,
      playerX: pos.x,
      playerY: pos.y,
      direction,
      districtId: getDistrictAtPoint(pos),
      nearbyLabel,
      nearbyAction: nearbyAction?.label ?? null,
      roomId: STREET_ROOM_ID,
      remoteCount: this.remoteAvatars.size,
      phaserVersion: Phaser.VERSION,
    });

    window.__SAAS_TOWN_DEBUG__ = snapshot;
    return snapshot;
  }

  private syncTelemetry(
    forceNearbyLookup: boolean,
    precomputedLabel?: string | null,
    precomputedAction?: NearbyAction | null,
  ): void {
    const pos = this.player ? this.player.getWorldPosition() : { ...BLOCK0_LAYOUT.spawn };
    let label: string | null;
    let action: NearbyAction | null;

    if (forceNearbyLookup) {
      const found = this.findNearbyAnchor(pos);
      label = found?.label ?? null;
      action = found?.action ?? null;
    } else {
      label = precomputedLabel ?? this.lastNearbyLabel;
      action = precomputedAction !== undefined ? precomputedAction : this.currentNearbyAction;
    }

    this.lastNearbyLabel = label;
    this.currentNearbyAction = action;
    this.lastNearbyActionKey = action
      ? `${action.kind}:${action.storeSlug ?? action.lotIndex ?? action.slotId ?? action.label}`
      : null;

    const snapshot = this.publishDebugSnapshot(label, action);

    useHudStore.getState().setTelemetry({
      fps: snapshot.fps,
      zoom: snapshot.zoom,
      playerPos: { x: snapshot.playerX, y: snapshot.playerY },
      playerDirection: snapshot.direction,
      nearbyLabel: snapshot.nearbyLabel,
      nearbyAction: action,
      roomId: STREET_ROOM_ID,
      remoteCount: snapshot.remoteCount,
    });
  }
}
