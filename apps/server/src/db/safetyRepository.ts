import { randomUUID } from 'node:crypto';
import {
  type AdminReportAction,
  type AdminReportItem,
  IP_HASH_RETENTION_HOURS_DEFAULT,
  type ModerationAction,
  type ModerationSanctionItem,
  type ReportTargetType,
} from '@saas-town/shared';
import { and, asc, desc, eq, isNotNull, or } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { moderationSanctions, reports, userBlocks } from './schema.js';

export interface CreateReportInput {
  reporterKey: string;
  targetType: ReportTargetType;
  targetId: string;
  targetActorKey?: string | null;
  contextSnapshot: string;
  reason: string;
}

export interface ReportRecord {
  id: string;
  reporterKey: string;
  targetType: ReportTargetType;
  targetId: string;
  targetActorKey: string | null;
  contextSnapshot: string;
  reason: string;
  status: string;
  resolutionAction: AdminReportAction | null;
  createdAt: string;
}

export interface CreateSanctionInput {
  targetActorKey: string;
  targetUserId?: string | null;
  ipHash?: string | null;
  action: ModerationAction;
  reason: string;
  expiresAt?: string | null;
  createdBy: string;
}

export interface FindActiveSanctionQuery {
  actorKey?: string | null;
  userId?: string | null;
  ipHash?: string | null;
}

export interface SafetyRepository {
  createBlock(blockerKey: string, blockedKey: string): Promise<void>;
  deleteBlock(blockerKey: string, blockedKey: string): Promise<boolean>;
  listBlockedKeys(blockerKey: string): Promise<string[]>;
  listBlockedRelatedKeys(actorKey: string): Promise<string[]>;
  isBlockedBetween(a: string, b: string): Promise<boolean>;
  createReport(input: CreateReportInput): Promise<{ id: string; createdAt: string }>;
  getReportById(id: string): Promise<ReportRecord | null>;
  listReports(): Promise<ReportRecord[]>;
  updateReportStatus(id: string, status: 'hidden' | 'dismissed'): Promise<AdminReportItem | null>;
  updateReportResolution(
    id: string,
    patch: { status: 'hidden' | 'dismissed'; resolutionAction?: AdminReportAction | null },
  ): Promise<AdminReportItem | null>;
  createSanction(input: CreateSanctionInput): Promise<ModerationSanctionItem>;
  findActiveSanction(query: FindActiveSanctionQuery): Promise<ModerationSanctionItem | null>;
  listSanctions(): Promise<ModerationSanctionItem[]>;
  purgeExpiredIpHashes(retentionHours?: number): Promise<number>;
}

const VALID_RESOLUTION_ACTIONS = new Set<string>(['hide', 'dismiss', 'kick', 'suspend']);

function normalizeResolutionAction(raw: string | null | undefined): AdminReportAction | null {
  return raw && VALID_RESOLUTION_ACTIONS.has(raw) ? (raw as AdminReportAction) : null;
}

function toAdminReportItem(row: typeof reports.$inferSelect): AdminReportItem {
  const normalizedStatus: AdminReportItem['status'] =
    row.status === 'hidden' || row.status === 'dismissed' ? row.status : 'open';
  return {
    id: row.id,
    reporterKey: row.reporterKey,
    targetType: row.targetType as ReportTargetType,
    targetId: row.targetId,
    targetActorKey: row.targetActorKey ?? null,
    contextSnapshot: row.contextSnapshot,
    reason: row.reason,
    status: normalizedStatus,
    resolutionAction: normalizeResolutionAction(row.resolutionAction),
    createdAt: row.createdAt,
  };
}

function toReportRecord(row: typeof reports.$inferSelect): ReportRecord {
  return {
    id: row.id,
    reporterKey: row.reporterKey,
    targetType: row.targetType as ReportTargetType,
    targetId: row.targetId,
    targetActorKey: row.targetActorKey ?? null,
    contextSnapshot: row.contextSnapshot,
    reason: row.reason,
    status: row.status,
    resolutionAction: normalizeResolutionAction(row.resolutionAction),
    createdAt: row.createdAt,
  };
}

function toSanctionItem(row: typeof moderationSanctions.$inferSelect): ModerationSanctionItem {
  return {
    id: row.id,
    targetActorKey: row.targetActorKey,
    targetUserId: row.targetUserId ?? null,
    action: row.action === 'suspend' ? 'suspend' : 'kick',
    reason: row.reason,
    expiresAt: row.expiresAt ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

export function createSqliteSafetyRepository(
  db: AppDatabase,
  defaultIpHashRetentionHours: number = IP_HASH_RETENTION_HOURS_DEFAULT,
): SafetyRepository {
  const purgeExpiredIpHashesSync = (retentionHours: number): number => {
    const safeHours =
      Number.isFinite(retentionHours) && retentionHours > 0
        ? retentionHours
        : IP_HASH_RETENTION_HOURS_DEFAULT;
    const cutoffMs = Date.now() - safeHours * 60 * 60 * 1000;
    const rows = db
      .select({
        id: moderationSanctions.id,
        createdAt: moderationSanctions.createdAt,
        expiresAt: moderationSanctions.expiresAt,
      })
      .from(moderationSanctions)
      .where(isNotNull(moderationSanctions.ipHash))
      .all();

    const nowMs = Date.now();
    let purged = 0;
    for (const row of rows) {
      const createdMs = Date.parse(row.createdAt);
      const expiresMs = row.expiresAt ? Date.parse(row.expiresAt) : Number.NaN;
      const pastRetention = Number.isFinite(createdMs) && createdMs <= cutoffMs;
      const expired = Number.isFinite(expiresMs) && expiresMs <= nowMs;
      if (pastRetention || expired) {
        const res = db
          .update(moderationSanctions)
          .set({ ipHash: null })
          .where(eq(moderationSanctions.id, row.id))
          .run();
        purged += res.changes;
      }
    }
    return purged;
  };

  return {
    async createBlock(blockerKey: string, blockedKey: string): Promise<void> {
      const normalizedBlocker = blockerKey.trim();
      const normalizedBlocked = blockedKey.trim();
      if (!normalizedBlocker || !normalizedBlocked || normalizedBlocker === normalizedBlocked) {
        throw new Error('Invalid block keys');
      }

      db.insert(userBlocks)
        .values({
          blockerKey: normalizedBlocker,
          blockedKey: normalizedBlocked,
        })
        .onConflictDoNothing()
        .run();
    },

    async deleteBlock(blockerKey: string, blockedKey: string): Promise<boolean> {
      const result = db
        .delete(userBlocks)
        .where(
          and(
            eq(userBlocks.blockerKey, blockerKey.trim()),
            eq(userBlocks.blockedKey, blockedKey.trim()),
          ),
        )
        .run();

      return result.changes > 0;
    },

    async listBlockedKeys(blockerKey: string): Promise<string[]> {
      const rows = db
        .select({ blockedKey: userBlocks.blockedKey })
        .from(userBlocks)
        .where(eq(userBlocks.blockerKey, blockerKey.trim()))
        .orderBy(asc(userBlocks.blockedKey))
        .all();

      return rows.map((row) => row.blockedKey);
    },

    async listBlockedRelatedKeys(actorKey: string): Promise<string[]> {
      const key = actorKey.trim();
      const rows = db
        .select({
          blockerKey: userBlocks.blockerKey,
          blockedKey: userBlocks.blockedKey,
        })
        .from(userBlocks)
        .where(or(eq(userBlocks.blockerKey, key), eq(userBlocks.blockedKey, key)))
        .all();

      const related = new Set<string>();
      for (const row of rows) {
        if (row.blockerKey !== key) {
          related.add(row.blockerKey);
        }
        if (row.blockedKey !== key) {
          related.add(row.blockedKey);
        }
      }
      return Array.from(related).sort();
    },

    async isBlockedBetween(a: string, b: string): Promise<boolean> {
      const keyA = a.trim();
      const keyB = b.trim();
      if (!keyA || !keyB || keyA === keyB) {
        return false;
      }

      const row = db
        .select({ blockerKey: userBlocks.blockerKey })
        .from(userBlocks)
        .where(
          or(
            and(eq(userBlocks.blockerKey, keyA), eq(userBlocks.blockedKey, keyB)),
            and(eq(userBlocks.blockerKey, keyB), eq(userBlocks.blockedKey, keyA)),
          ),
        )
        .get();

      return row !== undefined;
    },

    async createReport(input: CreateReportInput): Promise<{ id: string; createdAt: string }> {
      const id = randomUUID();
      const createdAt = new Date().toISOString();

      db.insert(reports)
        .values({
          id,
          reporterKey: input.reporterKey.trim(),
          targetType: input.targetType,
          targetId: input.targetId.trim(),
          targetActorKey: input.targetActorKey?.trim() || null,
          contextSnapshot: input.contextSnapshot,
          reason: input.reason.trim(),
          status: 'open',
          resolutionAction: null,
          createdAt,
        })
        .run();

      return { id, createdAt };
    },

    async getReportById(id: string): Promise<ReportRecord | null> {
      const row = db.select().from(reports).where(eq(reports.id, id)).get();
      return row ? toReportRecord(row) : null;
    },

    async listReports(): Promise<ReportRecord[]> {
      const rows = db.select().from(reports).orderBy(asc(reports.createdAt)).all();
      return rows.map(toReportRecord);
    },

    async updateReportStatus(
      id: string,
      status: 'hidden' | 'dismissed',
    ): Promise<AdminReportItem | null> {
      return this.updateReportResolution(id, { status });
    },

    async updateReportResolution(
      id: string,
      patch: { status: 'hidden' | 'dismissed'; resolutionAction?: AdminReportAction | null },
    ): Promise<AdminReportItem | null> {
      const existing = db.select().from(reports).where(eq(reports.id, id)).get();
      if (!existing) {
        return null;
      }

      const updateValues: Partial<typeof reports.$inferInsert> = {
        status: patch.status,
      };
      if (patch.resolutionAction !== undefined) {
        updateValues.resolutionAction = patch.resolutionAction;
      }

      db.update(reports).set(updateValues).where(eq(reports.id, id)).run();
      const updated = db.select().from(reports).where(eq(reports.id, id)).get();
      return updated ? toAdminReportItem(updated) : null;
    },

    async createSanction(input: CreateSanctionInput): Promise<ModerationSanctionItem> {
      purgeExpiredIpHashesSync(defaultIpHashRetentionHours);
      const id = randomUUID();
      const createdAt = new Date().toISOString();

      db.insert(moderationSanctions)
        .values({
          id,
          targetActorKey: input.targetActorKey.trim(),
          targetUserId: input.targetUserId?.trim() || null,
          ipHash: input.ipHash?.trim() || null,
          action: input.action,
          reason: input.reason.trim(),
          expiresAt: input.expiresAt ?? null,
          createdBy: input.createdBy.trim(),
          createdAt,
        })
        .run();

      const inserted = db
        .select()
        .from(moderationSanctions)
        .where(eq(moderationSanctions.id, id))
        .get();
      if (!inserted) {
        throw new Error('Failed to create moderation sanction');
      }
      return toSanctionItem(inserted);
    },

    async findActiveSanction(
      query: FindActiveSanctionQuery,
    ): Promise<ModerationSanctionItem | null> {
      purgeExpiredIpHashesSync(defaultIpHashRetentionHours);
      const conditions = [];
      const actorKey = query.actorKey?.trim();
      const userId = query.userId?.trim();
      const ipHash = query.ipHash?.trim();

      if (actorKey) {
        conditions.push(eq(moderationSanctions.targetActorKey, actorKey));
      }
      if (userId) {
        conditions.push(eq(moderationSanctions.targetUserId, userId));
      }
      if (ipHash) {
        conditions.push(eq(moderationSanctions.ipHash, ipHash));
      }

      if (conditions.length === 0) {
        return null;
      }

      const candidates = db
        .select()
        .from(moderationSanctions)
        .where(and(eq(moderationSanctions.action, 'suspend'), or(...conditions)))
        .orderBy(desc(moderationSanctions.createdAt))
        .all();

      const nowMs = Date.now();
      for (const row of candidates) {
        if (!row.expiresAt) {
          return toSanctionItem(row);
        }
        const expiresMs = Date.parse(row.expiresAt);
        if (Number.isFinite(expiresMs) && expiresMs > nowMs) {
          return toSanctionItem(row);
        }
      }
      return null;
    },

    async listSanctions(): Promise<ModerationSanctionItem[]> {
      const rows = db
        .select()
        .from(moderationSanctions)
        .orderBy(desc(moderationSanctions.createdAt))
        .all();
      return rows.map(toSanctionItem);
    },

    async purgeExpiredIpHashes(
      retentionHours: number = defaultIpHashRetentionHours,
    ): Promise<number> {
      return purgeExpiredIpHashesSync(retentionHours);
    },
  };
}
