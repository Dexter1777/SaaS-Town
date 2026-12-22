import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Tabela `saas_stores` modelada em SQLite (Fase 0) com colunas compativeis
 * com migracao direta para PostgreSQL nas fases seguintes.
 * Nenhum campo sensivel (`coupon_code`, e-mails, leads) e exposto em rotas publicas.
 */
export const saasStores = sqliteTable('saas_stores', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  description: text('description').notNull(),
  streetId: text('street_id').notNull(),
  streetName: text('street_name').notNull(),
  lotIndex: integer('lot_index'),
  category: text('category').notNull(),
  websiteUrl: text('website_url').notNull(),
  accentColor: text('accent_color').notNull(),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  couponDescription: text('coupon_description'),
  status: text('status').notNull().default('approved'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export type SaasStoreRow = typeof saasStores.$inferSelect;
export type NewSaasStoreRow = typeof saasStores.$inferInsert;

export const CREATE_SAAS_STORES_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS saas_stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    tagline TEXT NOT NULL,
    description TEXT NOT NULL,
    street_id TEXT NOT NULL,
    street_name TEXT NOT NULL,
    lot_index INTEGER,
    category TEXT NOT NULL,
    website_url TEXT NOT NULL,
    accent_color TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    coupon_description TEXT,
    status TEXT NOT NULL DEFAULT 'approved',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;
