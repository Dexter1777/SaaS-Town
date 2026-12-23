import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';

export interface BackupManifest {
  createdAt: string;
  databaseFile: string;
  databaseSha256: string;
  uploads: Array<{
    relativePath: string;
    sha256: string;
    sizeBytes: number;
  }>;
}

export interface BackupOptions {
  databasePath: string;
  uploadsDir: string;
  backupDir: string;
}

export interface BackupResult {
  backupPath: string;
  manifestPath: string;
  manifest: BackupManifest;
}

function sha256File(filePath: string): string {
  const hash = createHash('sha256');
  hash.update(readFileSync(filePath));
  return hash.digest('hex');
}

function listFilesRecursive(rootDir: string, currentDir: string = rootDir): string[] {
  if (!existsSync(currentDir)) {
    return [];
  }
  const entries = readdirSync(currentDir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(currentDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFilesRecursive(rootDir, fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

function formatTimestampFolder(date: Date): string {
  return date.toISOString().replace(/[:.]/g, '-');
}

export async function backupDatabaseAndUploads(options: BackupOptions): Promise<BackupResult> {
  const databasePath = resolve(options.databasePath);
  const uploadsDir = resolve(options.uploadsDir);
  const backupRoot = resolve(options.backupDir);

  if (!existsSync(databasePath)) {
    throw new Error(`Banco SQLite nao encontrado em: ${databasePath}`);
  }

  const timestamp = new Date();
  const backupPath = join(backupRoot, `backup-${formatTimestampFolder(timestamp)}`);
  mkdirSync(backupPath, { recursive: true });

  const databaseFile = 'saas-town.sqlite';
  const destSqlitePath = join(backupPath, databaseFile);

  const db = new Database(databasePath, { readonly: true });
  try {
    await db.backup(destSqlitePath);
  } finally {
    db.close();
  }

  const destUploadsDir = join(backupPath, 'uploads');
  const uploadEntries: BackupManifest['uploads'] = [];
  if (existsSync(uploadsDir)) {
    cpSync(uploadsDir, destUploadsDir, { recursive: true });
    for (const filePath of listFilesRecursive(destUploadsDir)) {
      uploadEntries.push({
        relativePath: relative(destUploadsDir, filePath).split('\\').join('/'),
        sha256: sha256File(filePath),
        sizeBytes: statSync(filePath).size,
      });
    }
  }

  const manifest: BackupManifest = {
    createdAt: timestamp.toISOString(),
    databaseFile,
    databaseSha256: sha256File(destSqlitePath),
    uploads: uploadEntries,
  };

  const manifestPath = join(backupPath, 'manifest.json');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  return { backupPath, manifestPath, manifest };
}

async function runCli(): Promise<void> {
  const serverRoot = resolve(dirname(new URL(import.meta.url).pathname), '..');
  const databasePath = process.env.DATABASE_PATH ?? join(serverRoot, 'data', 'saas-town.sqlite');
  const uploadsDir = process.env.UPLOADS_DIR ?? join(serverRoot, 'uploads');
  const backupDir = process.env.BACKUP_DIR ?? process.argv[2] ?? join(serverRoot, 'backups');

  const result = await backupDatabaseAndUploads({ databasePath, uploadsDir, backupDir });
  console.info(
    `Backup concluido em ${result.backupPath} (${result.manifest.uploads.length} arquivo(s) de upload).`,
  );
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntrypoint) {
  runCli().catch((error: unknown) => {
    console.error('Falha ao executar backup:', error);
    process.exit(1);
  });
}
