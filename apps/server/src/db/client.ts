import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';
import {
  CREATE_ACTIVE_LOT_UNIQUE_INDEX_SQL,
  CREATE_MODERATION_SANCTIONS_TABLE_SQL,
  CREATE_PHASE2_NOTIFICATIONS_TABLES_SQL,
  CREATE_PHASE2_TABLES_SQL,
  CREATE_PHASE3_LIVING_CITY_TABLES_SQL,
  CREATE_PHASE3_TABLES_SQL,
  CREATE_PHASE4_TABLES_SQL,
  CREATE_REPORTS_TABLE_SQL,
  CREATE_SAAS_STORES_TABLE_SQL,
  CREATE_USER_BLOCKS_TABLE_SQL,
  CREATE_USER_TOPICS_TABLE_SQL,
} from './schema.js';

export const DEFAULT_DATABASE_PATH = './data/saas-town.sqlite';

export type AppDatabase = BetterSQLite3Database<typeof schema>;

export interface DatabaseClient {
  db: AppDatabase;
  sqlite: Database.Database;
  databasePath: string;
  close: () => void;
}

interface TableColumnInfo {
  name: string;
}

/**
 * Migracao aditiva segura para bancos SQLite locais criados nas Fases 0 ou 1.
 * Adiciona colunas novas de `saas_stores` apenas se ainda nao existirem.
 */
function ensureSaasStoresColumns(sqlite: Database.Database): void {
  const columns = sqlite.pragma('table_info(saas_stores)') as TableColumnInfo[];
  const existing = new Set(columns.map((col) => col.name));

  if (!existing.has('highlights_json')) {
    sqlite.exec("ALTER TABLE saas_stores ADD COLUMN highlights_json TEXT NOT NULL DEFAULT '[]';");
  }
  if (!existing.has('demo_url')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN demo_url TEXT;');
  }
  if (!existing.has('has_interior')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN has_interior INTEGER NOT NULL DEFAULT 0;');
  }
  if (!existing.has('owner_id')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN owner_id TEXT;');
  }
  if (!existing.has('logo_url')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN logo_url TEXT;');
  }
  if (!existing.has('outdoor_tagline')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN outdoor_tagline TEXT;');
  }
  if (!existing.has('profile_tags_json')) {
    sqlite.exec("ALTER TABLE saas_stores ADD COLUMN profile_tags_json TEXT NOT NULL DEFAULT '[]';");
  }
  if (!existing.has('coupon_code')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN coupon_code TEXT;');
  }
  if (!existing.has('pending_changes_json')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN pending_changes_json TEXT;');
  }
  if (!existing.has('approved_at')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN approved_at TEXT;');
  }
  if (!existing.has('updated_at')) {
    sqlite.exec("ALTER TABLE saas_stores ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';");
    sqlite.exec('UPDATE saas_stores SET updated_at = COALESCE(created_at, CURRENT_TIMESTAMP);');
  }
  if (!existing.has('facade_style')) {
    sqlite.exec("ALTER TABLE saas_stores ADD COLUMN facade_style TEXT NOT NULL DEFAULT 'brick';");
  }
  if (!existing.has('product_stage')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN product_stage TEXT;');
  }
  if (!existing.has('what_i_learned')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN what_i_learned TEXT;');
  }
  if (!existing.has('where_im_stuck')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN where_im_stuck TEXT;');
  }
  if (!existing.has('partnership_offer')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN partnership_offer TEXT;');
  }
  if (!existing.has('partnership_seek')) {
    sqlite.exec('ALTER TABLE saas_stores ADD COLUMN partnership_seek TEXT;');
  }
}

function ensurePlazaColumns(sqlite: Database.Database): void {
  const reqColumns = sqlite.pragma('table_info(plaza_requests)') as TableColumnInfo[];
  const existingReq = new Set(reqColumns.map((col) => col.name));
  if (!existingReq.has('kind')) {
    sqlite.exec("ALTER TABLE plaza_requests ADD COLUMN kind TEXT NOT NULL DEFAULT 'procurando';");
  }
  if (!existingReq.has('topic')) {
    sqlite.exec("ALTER TABLE plaza_requests ADD COLUMN topic TEXT NOT NULL DEFAULT 'outros';");
  }
  if (!existingReq.has('status')) {
    sqlite.exec("ALTER TABLE plaza_requests ADD COLUMN status TEXT NOT NULL DEFAULT 'open';");
  }
  if (!existingReq.has('helpful_reply_id')) {
    sqlite.exec('ALTER TABLE plaza_requests ADD COLUMN helpful_reply_id TEXT;');
  }

  const replyColumns = sqlite.pragma('table_info(plaza_request_replies)') as TableColumnInfo[];
  const existingReply = new Set(replyColumns.map((col) => col.name));
  if (!existingReply.has('is_helpful')) {
    sqlite.exec(
      'ALTER TABLE plaza_request_replies ADD COLUMN is_helpful INTEGER NOT NULL DEFAULT 0;',
    );
  }
  if (!existingReply.has('marked_helpful_at')) {
    sqlite.exec('ALTER TABLE plaza_request_replies ADD COLUMN marked_helpful_at TEXT;');
  }

  const eventColumns = sqlite.pragma('table_info(plaza_events)') as TableColumnInfo[];
  const existingEvents = new Set(eventColumns.map((col) => col.name));
  if (!existingEvents.has('format')) {
    sqlite.exec(
      "ALTER TABLE plaza_events ADD COLUMN format TEXT NOT NULL DEFAULT 'encontro_comunidade';",
    );
  }
  if (!existingEvents.has('topic')) {
    sqlite.exec('ALTER TABLE plaza_events ADD COLUMN topic TEXT;');
  }
  if (!existingEvents.has('duration_minutes')) {
    sqlite.exec(
      'ALTER TABLE plaza_events ADD COLUMN duration_minutes INTEGER NOT NULL DEFAULT 60;',
    );
  }
  if (!existingEvents.has('timezone')) {
    sqlite.exec(
      "ALTER TABLE plaza_events ADD COLUMN timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo';",
    );
  }
  if (!existingEvents.has('venue_kind')) {
    sqlite.exec(
      "ALTER TABLE plaza_events ADD COLUMN venue_kind TEXT NOT NULL DEFAULT 'plaza_mesa_1';",
    );
  }
  if (!existingEvents.has('venue_store_slug')) {
    sqlite.exec('ALTER TABLE plaza_events ADD COLUMN venue_store_slug TEXT;');
  }
  if (!existingEvents.has('external_url')) {
    sqlite.exec('ALTER TABLE plaza_events ADD COLUMN external_url TEXT;');
  }
}

function ensureNotificationPreferencesColumns(sqlite: Database.Database): void {
  const columns = sqlite.pragma('table_info(notification_preferences)') as TableColumnInfo[];
  const existing = new Set(columns.map((col) => col.name));
  if (!existing.has('email_event_reminder')) {
    sqlite.exec(
      'ALTER TABLE notification_preferences ADD COLUMN email_event_reminder INTEGER NOT NULL DEFAULT 1;',
    );
  }
}

function ensureUsersColumns(sqlite: Database.Database): void {
  const columns = sqlite.pragma('table_info(users)') as TableColumnInfo[];
  const existing = new Set(columns.map((col) => col.name));

  if (!existing.has('is_host')) {
    sqlite.exec('ALTER TABLE users ADD COLUMN is_host INTEGER NOT NULL DEFAULT 0;');
  }
}

function ensureReportsColumns(sqlite: Database.Database): void {
  const columns = sqlite.pragma('table_info(reports)') as TableColumnInfo[];
  const existing = new Set(columns.map((col) => col.name));

  if (!existing.has('target_actor_key')) {
    sqlite.exec('ALTER TABLE reports ADD COLUMN target_actor_key TEXT;');
  }
  if (!existing.has('resolution_action')) {
    sqlite.exec('ALTER TABLE reports ADD COLUMN resolution_action TEXT;');
  }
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
  ensureSaasStoresColumns(sqlite);
  sqlite.exec(CREATE_ACTIVE_LOT_UNIQUE_INDEX_SQL);
  sqlite.exec(CREATE_PHASE2_TABLES_SQL);
  ensureUsersColumns(sqlite);
  sqlite.exec(CREATE_PHASE3_TABLES_SQL);
  ensurePlazaColumns(sqlite);
  sqlite.exec(CREATE_USER_TOPICS_TABLE_SQL);
  sqlite.exec(CREATE_PHASE4_TABLES_SQL);
  sqlite.exec(CREATE_USER_BLOCKS_TABLE_SQL);
  sqlite.exec(CREATE_REPORTS_TABLE_SQL);
  ensureReportsColumns(sqlite);
  sqlite.exec(CREATE_MODERATION_SANCTIONS_TABLE_SQL);
  sqlite.exec(CREATE_PHASE2_NOTIFICATIONS_TABLES_SQL);
  ensureNotificationPreferencesColumns(sqlite);
  sqlite.exec(CREATE_PHASE3_LIVING_CITY_TABLES_SQL);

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
