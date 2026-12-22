import {
  BLOCK0_LAYOUT,
  type Direction,
  type HealthResponse,
  type InteriorHotspotKind,
  type Point,
  type RoomId,
  STREET_ROOM_ID,
} from '@saas-town/shared';
import { create } from 'zustand';

export type ServerStatus = 'loading' | 'online' | 'offline';

export interface NearbyAction {
  label: string;
  kind:
    | 'enter_store'
    | 'claim_lot'
    | 'plaza_voice'
    | 'plaza_requests'
    | 'plaza_events'
    | 'outdoor'
    | InteriorHotspotKind;
  storeSlug?: string;
  lotIndex?: number;
  voiceRoomId?: string;
  slotId?: string;
}

export interface TelemetryUpdate {
  fps: number;
  zoom: number;
  playerPos: Point;
  playerDirection: Direction;
  nearbyLabel: string | null;
  nearbyAction: NearbyAction | null;
  roomId: RoomId;
  remoteCount: number;
}

interface HudState {
  fps: number;
  zoom: number;
  playerPos: Point;
  playerDirection: Direction;
  serverHealth: HealthResponse | null;
  serverStatus: ServerStatus;
  nearbyLabel: string | null;
  nearbyAction: NearbyAction | null;
  roomId: RoomId;
  remoteCount: number;
  setTelemetry: (update: TelemetryUpdate) => void;
  setServerHealth: (health: HealthResponse) => void;
  setServerOffline: () => void;
  setServerLoading: () => void;
}

export const useHudStore = create<HudState>((set) => ({
  fps: 60,
  zoom: 2,
  playerPos: { ...BLOCK0_LAYOUT.spawn },
  playerDirection: 'down',
  serverHealth: null,
  serverStatus: 'loading',
  nearbyLabel: null,
  nearbyAction: null,
  roomId: STREET_ROOM_ID,
  remoteCount: 0,
  setTelemetry: (update) =>
    set({
      fps: update.fps,
      zoom: update.zoom,
      playerPos: update.playerPos,
      playerDirection: update.playerDirection,
      nearbyLabel: update.nearbyLabel,
      nearbyAction: update.nearbyAction,
      roomId: update.roomId,
      remoteCount: update.remoteCount,
    }),
  setServerHealth: (health) =>
    set({
      serverHealth: health,
      serverStatus: 'online',
    }),
  setServerOffline: () =>
    set({
      serverHealth: null,
      serverStatus: 'offline',
    }),
  setServerLoading: () =>
    set({
      serverStatus: 'loading',
    }),
}));
