import { BLOCK0_LAYOUT, type Direction, type HealthResponse, type Point } from '@saas-town/shared';
import { create } from 'zustand';

export type ServerStatus = 'loading' | 'online' | 'offline';

export interface TelemetryUpdate {
  fps: number;
  zoom: number;
  playerPos: Point;
  playerDirection: Direction;
  nearbyLabel: string | null;
}

interface HudState {
  fps: number;
  zoom: number;
  playerPos: Point;
  playerDirection: Direction;
  serverHealth: HealthResponse | null;
  serverStatus: ServerStatus;
  nearbyLabel: string | null;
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
  setTelemetry: (update) =>
    set({
      fps: update.fps,
      zoom: update.zoom,
      playerPos: update.playerPos,
      playerDirection: update.playerDirection,
      nearbyLabel: update.nearbyLabel,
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
