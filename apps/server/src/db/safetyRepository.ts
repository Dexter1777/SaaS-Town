import { randomUUID } from 'node:crypto';
import type { AdminReportItem, ReportTargetType } from '@saas-town/shared';
import { and, asc, eq, or } from 'drizzle-orm';
import type { AppDatabase } from './client.js';
import { reports, userBlocks } from './schema.js';

export interface CreateReportInput {
  reporterKey: string;
  targetType: ReportTargetType;
  targetId: string;
  contextSnapshot: string;
  reason: string;
}

export interface ReportRecord {
  id: string;
  reporterKey: string;
  targetType: ReportTargetType;
  targetId: string;
  contextSnapshot: string;
  reason: string;
  status: string;
  createdAt: string;
}

export interface SafetyRepository {
  createBlock(blockerKey: string, blockedKey: string): Promise<void>;
  deleteBlock(blockerKey: string, blockedKey: string): Promise<boolean>;
  listBlockedKeys(blockerKey: string): Promise<string[]>;
  listBlockedRelatedKeys(actorKey: string): Promise<string[]>;
  isBlockedBetween(a: string, b: string): Promise<boolean>;
  createReport(input: CreateReportInput): Promise<{ id: string; createdAt: string }>;
  listReports(): Promise<ReportRecord[]>;
  updateReportStatus(id: string, status: 'hidden' | 'dismissed'): Promise<AdminReportItem | null>;
}

function toAdminReportItem(row: typeof reports.$inferSelect): AdminReportItem {
  const normalizedStatus: AdminReportItem['status'] =
    row.status === 'hidden' || row.status === 'dismissed' ? row.status : 'open';
  return {
    id: row.id,
    reporterKey: row.reporterKey,
    targetType: row.targetType as ReportTargetType,
    targetId: row.targetId,
    contextSnapshot: row.contextSnapshot,
    reason: row.reason,
    status: normalizedStatus,
    createdAt: row.createdAt,
  };
}

export function createSqliteSafetyRepository(db: AppDatabase): SafetyRepository {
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
          contextSnapshot: input.contextSnapshot,
          reason: input.reason.trim(),
          status: 'open',
          createdAt,
        })
        .run();

      return { id, createdAt };
    },

    async listReports(): Promise<ReportRecord[]> {
      const rows = db.select().from(reports).orderBy(asc(reports.createdAt)).all();
      return rows.map((row) => ({
        id: row.id,
        reporterKey: row.reporterKey,
        targetType: row.targetType as ReportTargetType,
        targetId: row.targetId,
        contextSnapshot: row.contextSnapshot,
        reason: row.reason,
        status: row.status,
        createdAt: row.createdAt,
      }));
    },

    async updateReportStatus(
      id: string,
      status: 'hidden' | 'dismissed',
    ): Promise<AdminReportItem | null> {
      const existing = db.select().from(reports).where(eq(reports.id, id)).get();
      if (!existing) {
        return null;
      }

      db.update(reports).set({ status }).where(eq(reports.id, id)).run();
      const updated = db.select().from(reports).where(eq(reports.id, id)).get();
      return updated ? toAdminReportItem(updated) : null;
    },
  };
}
