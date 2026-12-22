import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';
import { CREATE_SAAS_STORES_TABLE_SQL } from './schema.js';

export const DEFAULT_DATABASE_PATH = './data/saas-town.sqlite';

export type AppDatabase = BetterSQLite3Database<typeof schema>;

export interface DatabaseClient {
  db: AppDatabase;
  sqlite: Database.Database;
  databasePath: string;
  close: () => void;
}

export function createDatabase(
  databasePath: string = process.env.DATABASE_PATH ?? DEFAULT_DATABASE_PATH,
): DatabaseClient {
  const isMemory = databasePath === ':memory:';
  const targetPath = isMemory ? ':memory:' : resolve(databasePath);

  if (!isMemory) {
    mkdirSync(dirname(targetPath), { recursive: true });
  }

  const sqlite = new Database(targetPath);

  if (!isMemory) {
    sqlite.pragma('journal_mode = WAL');
  }
  sqlite.pragma('foreign_keys = ON');

  sqlite.exec(CREATE_SAAS_STORES_TABLE_SQL);

  const db = drizzle(sqlite, { schema });

  return {
    db,
    sqlite,
    databasePath: targetPath,
    close: () => {
      sqlite.close();
    },
  };
}
