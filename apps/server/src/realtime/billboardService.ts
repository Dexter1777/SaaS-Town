import {
  type ActiveBillboardSlot,
  BILLBOARD_ROTATION_MS,
  type BillboardsRotatedPayload,
  BLOCK0_LAYOUT,
  computeBillboardWeight,
  PLAZA_BILLBOARD_SLOT_ID,
  UNANSWERED_BILLBOARD_HOURS,
} from '@saas-town/shared';
import type { PlazaRepository } from '../db/plazaRepository.js';
import type { BillboardStoreCandidate, StoreRepository } from '../db/storeRepository.js';

export function pickWeightedStore(
  candidates: readonly BillboardStoreCandidate[],
  random: () => number = Math.random,
  excludeStoreId?: string | null,
): BillboardStoreCandidate | null {
  if (candidates.length === 0) {
    return null;
  }

  const pool =
    excludeStoreId && candidates.length > 1
      ? candidates.filter((item) => item.id !== excludeStoreId)
      : candidates;

  const activePool = pool.length > 0 ? pool : candidates;
  const weighted = activePool.map((candidate) => ({
    candidate,
    weight: computeBillboardWeight(candidate.isNew, candidate.verifiedRecommendations),
  }));

  const totalWeight = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  if (totalWeight <= 0) {
    return activePool[0] ?? null;
  }

  let threshold = Math.max(0, Math.min(0.999999, random())) * totalWeight;
  for (const entry of weighted) {
    threshold -= entry.weight;
    if (threshold <= 0) {
      return entry.candidate;
    }
  }

  return weighted[weighted.length - 1]?.candidate ?? null;
}

export interface BillboardServiceOptions {
  storeRepo: StoreRepository;
  plazaRepo?: PlazaRepository;
  onRotated?: (payload: BillboardsRotatedPayload) => void;
  intervalMs?: number;
  random?: () => number;
  now?: () => Date;
}

export interface BillboardService {
  rotate: () => Promise<ActiveBillboardSlot[]>;
  getActiveSlots: () => ActiveBillboardSlot[];
  start: () => void;
  stop: () => void;
}

export function createBillboardService(options: BillboardServiceOptions): BillboardService {
  const { storeRepo, plazaRepo, onRotated, random = Math.random, now = () => new Date() } = options;
  const intervalMs = options.intervalMs ?? BILLBOARD_ROTATION_MS;

  let activeSlots: ActiveBillboardSlot[] = BLOCK0_LAYOUT.billboardSlots.map((slot) => ({
    ...slot,
    storeId: null,
    storeSlug: null,
    storeName: slot.defaultLabel,
    accentColor: '#3b82f6',
    tagline: 'Espaço publicitário na metrópole SaaS Town',
    isNew: false,
  }));

  let timer: ReturnType<typeof setInterval> | null = null;

  const rotate = async (): Promise<ActiveBillboardSlot[]> => {
    const currentNow = now();
    const cutoffMs = currentNow.getTime() - UNANSWERED_BILLBOARD_HOURS * 60 * 60 * 1000;
    const [candidates, oldestUnanswered] = await Promise.all([
      storeRepo.listStoresForBillboards(),
      plazaRepo
        ? plazaRepo.listUnansweredRequestsOlderThan(cutoffMs).then((list) => list[0] ?? null)
        : Promise.resolve(null),
    ]);
    const nextSlots: ActiveBillboardSlot[] = [];
    let previousStoreId: string | null = null;

    for (const slot of BLOCK0_LAYOUT.billboardSlots) {
      if (slot.slotId === PLAZA_BILLBOARD_SLOT_ID && oldestUnanswered) {
        const elapsedMs = Math.max(
          0,
          currentNow.getTime() - Date.parse(oldestUnanswered.createdAt),
        );
        const unansweredHours = Math.max(
          UNANSWERED_BILLBOARD_HOURS,
          Math.floor(elapsedMs / (60 * 60 * 1000)),
        );
        nextSlots.push({
          ...slot,
          storeId: null,
          storeSlug: null,
          storeName: 'Sem resposta 48h+',
          accentColor: '#f59e0b',
          tagline: oldestUnanswered.title,
          isNew: false,
          contentKind: 'unanswered_request',
          plazaRequestId: oldestUnanswered.id,
          plazaRequestTopic: oldestUnanswered.topic,
          unansweredHours,
        });
        continue;
      }

      const picked = pickWeightedStore(candidates, random, previousStoreId);
      if (!picked) {
        nextSlots.push({
          ...slot,
          storeId: null,
          storeSlug: null,
          storeName: slot.defaultLabel,
          accentColor: '#3b82f6',
          tagline: 'Espaço publicitário na metrópole SaaS Town',
          isNew: false,
          contentKind: 'store',
          plazaRequestId: null,
          plazaRequestTopic: null,
          unansweredHours: null,
        });
        previousStoreId = null;
        continue;
      }

      nextSlots.push({
        ...slot,
        storeId: picked.id,
        storeSlug: picked.slug,
        storeName: picked.name,
        accentColor: picked.accentColor,
        tagline: picked.outdoorTagline ?? picked.tagline,
        isNew: picked.isNew,
        contentKind: 'store',
        plazaRequestId: null,
        plazaRequestTopic: null,
        unansweredHours: null,
      });
      previousStoreId = picked.id;
    }

    activeSlots = nextSlots;
    onRotated?.({
      slots: activeSlots,
      rotatedAt: currentNow.toISOString(),
    });

    return activeSlots;
  };

  const start = (): void => {
    if (timer) {
      return;
    }
    timer = setInterval(() => {
      void rotate();
    }, intervalMs);
    timer.unref();
  };

  const stop = (): void => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };

  return {
    rotate,
    getActiveSlots: () => activeSlots,
    start,
    stop,
  };
}
