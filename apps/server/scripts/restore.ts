import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BackupManifest } from './backup.js';

export interface RestoreOptions {
  backupPath: string;
  databasePath: string;
  uploadsDir: string;
}

export interface RestoreResult {
  restoredDatabasePath: string;
  restoredUploadsDir: string;
  restoredUploadCount: number;
}

function sha256File(filePath: string): string {
  const hash = createHash('sha256');
  hash.update(readFileSync(filePath));
  return hash.digest('hex');
}

function readAndValidateManifest(backupPath: string): BackupManifest {
  const manifestPath = join(backupPath, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`Manifesto nao encontrado em: ${manifestPath}`);
  }

  const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as Partial<BackupManifest>;
  if (
    typeof parsed.databaseFile !== 'string' ||
    typeof parsed.databaseSha256 !== 'string' ||
    !Array.isArray(parsed.uploads)
  ) {
    throw new Error('Manifesto de backup invalido.');
  }

  const backupDbPath = join(backupPath, parsed.databaseFile);
  if (!existsSync(backupDbPath)) {
    throw new Error(`Arquivo SQLite do backup nao encontrado: ${backupDbPath}`);
  }
  const actualDbSha = sha256File(backupDbPath);
  if (actualDbSha !== parsed.databaseSha256) {
    throw new Error('Checksum SHA-256 do banco SQLite nao confere com o manifesto.');
  }

  const backupUploadsDir = join(backupPath, 'uploads');
  for (const entry of parsed.uploads) {
    const filePath = join(backupUploadsDir, entry.relativePath);
    if (!existsSync(filePath)) {
      throw new Error(`Arquivo de upload ausente no backup: ${entry.relativePath}`);
    }
    const actualSha = sha256File(filePath);
    if (actualSha !== entry.sha256) {
      throw new Error(`Checksum SHA-256 invalido para upload: ${entry.relativePath}`);
    }
  }

  return parsed as BackupManifest;
}

export async function restoreDatabaseAndUploads(options: RestoreOptions): Promise<RestoreResult> {
  const backupPath = resolve(options.backupPath);
  const databasePath = resolve(options.databasePath);
  const uploadsDir = resolve(options.uploadsDir);

  const manifest = readAndValidateManifest(backupPath);
  const backupDbPath = join(backupPath, manifest.databaseFile);
  const backupUploadsDir = join(backupPath, 'uploads');

  mkdirSync(dirname(databasePath), { recursive: true });
  for (const suffix of ['-wal', '-shm']) {
    const staleFile = `${databasePath}${suffix}`;
    if (existsSync(staleFile)) {
      rmSync(staleFile, { force: true });
    }
  }
  copyFileSync(backupDbPath, databasePath);

  if (existsSync(uploadsDir)) {
    rmSync(uploadsDir, { recursive: true, force: true });
  }
  mkdirSync(uploadsDir, { recursive: true });
  if (existsSync(backupUploadsDir)) {
    cpSync(backupUploadsDir, uploadsDir, { recursive: true });
  }

  return {
    restoredDatabasePath: databasePath,
    restoredUploadsDir: uploadsDir,
    restoredUploadCount: manifest.uploads.length,
  };
}

async function runCli(): Promise<void> {
  const backupPath = process.argv[2] ?? process.env.BACKUP_PATH;
  if (!backupPath) {
    throw new Error('Informe o caminho do backup: npm run restore -- <caminho-do-backup>');
  }

  const serverRoot = resolve(dirname(new URL(import.meta.url).pathname), '..');
  const databasePath = process.env.DATABASE_PATH ?? join(serverRoot, 'data', 'saas-town.sqlite');
  const uploadsDir = process.env.UPLOADS_DIR ?? join(serverRoot, 'uploads');

  const result = await restoreDatabaseAndUploads({ backupPath, databasePath, uploadsDir });
  console.info(
    `Restore concluido em ${result.restoredDatabasePath} (${result.restoredUploadCount} arquivo(s) de upload).`,
  );
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntrypoint) {
  runCli().catch((error: unknown) => {
    console.error('Falha ao executar restore:', error);
    process.exit(1);
  });
}
