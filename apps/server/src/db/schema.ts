import { sql } from 'drizzle-orm';
import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Tabela `saas_stores` modelada em SQLite (Fases 0-1) com colunas compativeis
 * com migracao direta para PostgreSQL nas fases seguintes.
 * Nenhum campo sensivel (`coupon_code`, e-mails, leads) e armazenado/exposto em rotas publicas.
 */
export const saasStores = sqliteTable('saas_stores', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  description: text('description').notNull(),
  highlightsJson: text('highlights_json').notNull().default('[]'),
  streetId: text('street_id').notNull(),
  streetName: text('street_name').notNull(),
  lotIndex: integer('lot_index'),
  category: text('category').notNull(),
  websiteUrl: text('website_url').notNull(),
  demoUrl: text('demo_url'),
  accentColor: text('accent_color').notNull(),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  couponDescription: text('coupon_description'),
  hasInterior: integer('has_interior', { mode: 'boolean' }).notNull().default(false),
  status: text('status').notNull().default('approved'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export type SaasStoreRow = typeof saasStores.$inferSelect;
export type NewSaasStoreRow = typeof saasStores.$inferInsert;

export const userBlocks = sqliteTable(
  'user_blocks',
  {
    blockerKey: text('blocker_key').notNull(),
    blockedKey: text('blocked_key').notNull(),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [primaryKey({ columns: [table.blockerKey, table.blockedKey] })],
);

export type UserBlockRow = typeof userBlocks.$inferSelect;

export const reports = sqliteTable('reports', {
  id: text('id').primaryKey(),
  reporterKey: text('reporter_key').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  contextSnapshot: text('context_snapshot').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('open'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export type ReportRow = typeof reports.$inferSelect;

export const CREATE_SAAS_STORES_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS saas_stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    tagline TEXT NOT NULL,
    description TEXT NOT NULL,
    highlights_json TEXT NOT NULL DEFAULT '[]',
    street_id TEXT NOT NULL,
    street_name TEXT NOT NULL,
    lot_index INTEGER,
    category TEXT NOT NULL,
    website_url TEXT NOT NULL,
    demo_url TEXT,
    accent_color TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    coupon_description TEXT,
    has_interior INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'approved',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;

export const CREATE_USER_BLOCKS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS user_blocks (
    blocker_key TEXT NOT NULL,
    blocked_key TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (blocker_key, blocked_key)
  );
`;

export const CREATE_REPORTS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    reporter_key TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    context_snapshot TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;
