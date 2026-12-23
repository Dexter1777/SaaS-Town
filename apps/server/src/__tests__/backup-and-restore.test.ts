import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backupDatabaseAndUploads } from '../../scripts/backup.js';
import { restoreDatabaseAndUploads } from '../../scripts/restore.js';
import { createDatabase } from '../db/client.js';
import { runSeed } from '../db/seed.js';
import { createSqliteStoreRepository } from '../db/storeRepository.js';

describe('0.5: backup and restore scripts', () => {
  it('backs up SQLite DB + uploads with SHA-256 manifest, rejects corrupted backup, and restores cleanly', async () => {
    const root = mkdtempSync(join(tmpdir(), 'saas-town-bkp-'));
    const dbPath = join(root, 'data', 'saas-town.sqlite');
    const uploadsDir = join(root, 'uploads');
    const logosDir = join(uploadsDir, 'logos');
    const backupDir = join(root, 'backups');

    try {
      mkdirSync(logosDir, { recursive: true });
      const client = createDatabase(dbPath);
      const repo = createSqliteStoreRepository(client.db);
      await runSeed(repo);
      const logoBytes = Buffer.from('fake-webp-logo-bytes-v1');
      writeFileSync(join(logosDir, 'logo-1.webp'), logoBytes);

      const backup = await backupDatabaseAndUploads({
        databasePath: dbPath,
        uploadsDir,
        backupDir,
      });
      client.close();

      expect(existsSync(backup.manifestPath)).toBe(true);
      expect(backup.manifest.uploads).toHaveLength(1);
      expect(backup.manifest.uploads[0]?.relativePath).toBe('logos/logo-1.webp');

      // Delete live data
      rmSync(dbPath, { force: true });
      rmSync(uploadsDir, { recursive: true, force: true });
      expect(existsSync(dbPath)).toBe(false);
      expect(existsSync(uploadsDir)).toBe(false);

      // Restore cleanly
      const restore = await restoreDatabaseAndUploads({
        backupPath: backup.backupPath,
        databasePath: dbPath,
        uploadsDir,
      });
      expect(restore.restoredUploadCount).toBe(1);
      expect(readFileSync(join(uploadsDir, 'logos', 'logo-1.webp')).equals(logoBytes)).toBe(true);

      const reopened = createDatabase(dbPath);
      try {
        const reopenedRepo = createSqliteStoreRepository(reopened.db);
        const counts = await reopenedRepo.countStores();
        expect(counts.demo).toBe(4);
      } finally {
        reopened.close();
      }

      // Corrupt backup upload and verify restore refuses it
      writeFileSync(
        join(backup.backupPath, 'uploads', 'logos', 'logo-1.webp'),
        Buffer.from('evil'),
      );
      await expect(
        restoreDatabaseAndUploads({
          backupPath: backup.backupPath,
          databasePath: dbPath,
          uploadsDir,
        }),
      ).rejects.toThrow(/SHA-256/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
