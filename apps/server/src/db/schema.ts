import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/**
 * Tabela `saas_stores` modelada em SQLite (Fases 0-2) com colunas compativeis
 * com migracao direta para PostgreSQL nas fases seguintes.
 * `coupon_code` NUNCA e selecionado ou exposto em DTOs/rotas publicas (Regra 3).
 */
export const saasStores = sqliteTable('saas_stores', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ownerId: text('owner_id'),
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
  logoUrl: text('logo_url'),
  outdoorTagline: text('outdoor_tagline'),
  profileTagsJson: text('profile_tags_json').notNull().default('[]'),
  couponCode: text('coupon_code'),
  couponDescription: text('coupon_description'),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  hasInterior: integer('has_interior', { mode: 'boolean' }).notNull().default(false),
  facadeStyle: text('facade_style').notNull().default('brick'),
  productStage: text('product_stage'),
  whatILearned: text('what_i_learned'),
  whereImStuck: text('where_im_stuck'),
  partnershipOffer: text('partnership_offer'),
  partnershipSeek: text('partnership_seek'),
  pendingChangesJson: text('pending_changes_json'),
  status: text('status').notNull().default('approved'),
  approvedAt: text('approved_at'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export type SaasStoreRow = typeof saasStores.$inferSelect;
export type NewSaasStoreRow = typeof saasStores.$inferInsert;

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  emailVerifiedAt: text('email_verified_at'),
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('member'),
  status: text('status').notNull().default('active'),
  isHost: integer('is_host', { mode: 'boolean' }).notNull().default(false),
  maxStoresLimit: integer('max_stores_limit').notNull().default(2),
  skin: text('skin').notNull().default('indigo'),
  intentTag: text('intent_tag').notNull().default('Visitante'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export type UserRow = typeof users.$inferSelect;

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const emailTokens = sqliteTable('email_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  purpose: text('purpose').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: text('expires_at').notNull(),
  usedAt: text('used_at'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const consents = sqliteTable('consents', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  type: text('type').notNull(),
  version: text('version').notNull(),
  acceptedAt: text('accepted_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const storeQuestionsLeads = sqliteTable('store_questions_leads', {
  id: text('id').primaryKey(),
  storeId: integer('store_id').notNull(),
  authorId: text('author_id').notNull(),
  kind: text('kind').notNull(),
  message: text('message').notNull(),
  shareEmail: integer('share_email', { mode: 'boolean' }).notNull().default(false),
  contactEmail: text('contact_email'),
  answer: text('answer'),
  status: text('status').notNull().default('open'),
  isHidden: integer('is_hidden', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  answeredAt: text('answered_at'),
});

export const storeRecommendations = sqliteTable(
  'store_recommendations',
  {
    id: text('id').primaryKey(),
    storeId: integer('store_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [uniqueIndex('idx_store_rec_unique').on(table.storeId, table.userId)],
);

export const storeFavorites = sqliteTable(
  'store_favorites',
  {
    id: text('id').primaryKey(),
    storeId: integer('store_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [uniqueIndex('idx_store_fav_unique').on(table.storeId, table.userId)],
);

export const couponClaims = sqliteTable(
  'coupon_claims',
  {
    id: text('id').primaryKey(),
    storeId: integer('store_id').notNull(),
    userId: text('user_id').notNull(),
    claimedAt: text('claimed_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [uniqueIndex('idx_coupon_claim_unique').on(table.storeId, table.userId)],
);

export const storeAnalyticsEvents = sqliteTable('store_analytics_events', {
  id: text('id').primaryKey(),
  storeId: integer('store_id').notNull(),
  actorKey: text('actor_key').notNull(),
  eventType: text('event_type').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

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
  targetActorKey: text('target_actor_key'),
  contextSnapshot: text('context_snapshot').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('open'),
  resolutionAction: text('resolution_action'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export type ReportRow = typeof reports.$inferSelect;

export const moderationSanctions = sqliteTable('moderation_sanctions', {
  id: text('id').primaryKey(),
  targetActorKey: text('target_actor_key').notNull(),
  targetUserId: text('target_user_id'),
  ipHash: text('ip_hash'),
  action: text('action').notNull(),
  reason: text('reason').notNull(),
  expiresAt: text('expires_at'),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const plazaRequests = sqliteTable('plaza_requests', {
  id: text('id').primaryKey(),
  authorId: text('author_id').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category'),
  kind: text('kind').notNull().default('procurando'),
  topic: text('topic').notNull().default('outros'),
  status: text('status').notNull().default('open'),
  helpfulReplyId: text('helpful_reply_id'),
  isHidden: integer('is_hidden', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const plazaRequestReplies = sqliteTable('plaza_request_replies', {
  id: text('id').primaryKey(),
  requestId: text('request_id').notNull(),
  authorId: text('author_id').notNull(),
  storeId: text('store_id'),
  message: text('message').notNull(),
  isHelpful: integer('is_helpful', { mode: 'boolean' }).notNull().default(false),
  markedHelpfulAt: text('marked_helpful_at'),
  isHidden: integer('is_hidden', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const userTopics = sqliteTable(
  'user_topics',
  {
    userId: text('user_id').notNull(),
    topic: text('topic').notNull(),
    kind: text('kind').notNull(),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.topic, table.kind] }),
    index('idx_user_topics_kind_topic').on(table.kind, table.topic),
  ],
);

export const notifications = sqliteTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    referenceType: text('reference_type').notNull(),
    referenceId: text('reference_id').notNull(),
    storeSlug: text('store_slug'),
    topic: text('topic'),
    readAt: text('read_at'),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index('idx_notifications_user_created').on(table.userId, table.createdAt),
    index('idx_notifications_user_read').on(table.userId, table.readAt),
  ],
);

export const notificationPreferences = sqliteTable('notification_preferences', {
  userId: text('user_id').primaryKey(),
  emailPlazaReply: integer('email_plaza_reply', { mode: 'boolean' }).notNull().default(true),
  emailStoreQuestion: integer('email_store_question', { mode: 'boolean' }).notNull().default(true),
  emailStoreQuestionAnswer: integer('email_store_question_answer', { mode: 'boolean' })
    .notNull()
    .default(true),
  emailTopicDigest: integer('email_topic_digest', { mode: 'boolean' }).notNull().default(true),
  emailWeeklyDigest: integer('email_weekly_digest', { mode: 'boolean' }).notNull().default(false),
  emailEventReminder: integer('email_event_reminder', { mode: 'boolean' }).notNull().default(true),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const emailDispatchLog = sqliteTable(
  'email_dispatch_log',
  {
    idempotencyKey: text('idempotency_key').primaryKey(),
    userId: text('user_id').notNull(),
    jobKind: text('job_kind').notNull(),
    periodKey: text('period_key').notNull(),
    sentAt: text('sent_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index('idx_email_dispatch_user_job_period').on(table.userId, table.jobKind, table.periodKey),
  ],
);

export const storeGuestbookEntries = sqliteTable(
  'store_guestbook_entries',
  {
    id: text('id').primaryKey(),
    storeId: integer('store_id').notNull(),
    authorId: text('author_id').notNull(),
    message: text('message').notNull(),
    isHidden: integer('is_hidden', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index('idx_guestbook_store_created').on(table.storeId, table.createdAt)],
);

export const plazaEvents = sqliteTable('plaza_events', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category'),
  format: text('format').notNull().default('encontro_comunidade'),
  topic: text('topic'),
  startsAt: text('starts_at').notNull(),
  durationMinutes: integer('duration_minutes').notNull().default(60),
  timezone: text('timezone').notNull().default('America/Sao_Paulo'),
  recurrence: text('recurrence'),
  venueKind: text('venue_kind').notNull().default('plaza_mesa_1'),
  venueStoreSlug: text('venue_store_slug'),
  externalUrl: text('external_url'),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const plazaEventRsvps = sqliteTable(
  'plaza_event_rsvps',
  {
    eventId: text('event_id').notNull(),
    userId: text('user_id').notNull(),
    reminderEnabled: integer('reminder_enabled', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.userId] }),
    index('idx_plaza_event_rsvps_user').on(table.userId),
  ],
);

export const townBlocks = sqliteTable(
  'town_blocks',
  {
    id: text('id').primaryKey(),
    streetId: text('street_id').notNull(),
    blockIndex: integer('block_index').notNull(),
    unlockedAt: text('unlocked_at').notNull(),
  },
  (table) => [uniqueIndex('idx_town_blocks_unique').on(table.streetId, table.blockIndex)],
);

export const CREATE_SAAS_STORES_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS saas_stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id TEXT,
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
    logo_url TEXT,
    outdoor_tagline TEXT,
    profile_tags_json TEXT NOT NULL DEFAULT '[]',
    coupon_code TEXT,
    coupon_description TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    has_interior INTEGER NOT NULL DEFAULT 0,
    facade_style TEXT NOT NULL DEFAULT 'brick',
    product_stage TEXT,
    what_i_learned TEXT,
    where_im_stuck TEXT,
    partnership_offer TEXT,
    partnership_seek TEXT,
    pending_changes_json TEXT,
    status TEXT NOT NULL DEFAULT 'approved',
    approved_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;

export const CREATE_ACTIVE_LOT_UNIQUE_INDEX_SQL = `
  CREATE UNIQUE INDEX IF NOT EXISTS idx_saas_stores_active_lot
  ON saas_stores(street_id, lot_index)
  WHERE status != 'inactive' AND lot_index IS NOT NULL;
`;

export const CREATE_PHASE2_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email_verified_at TEXT,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    status TEXT NOT NULL DEFAULT 'active',
    is_host INTEGER NOT NULL DEFAULT 0,
    max_stores_limit INTEGER NOT NULL DEFAULT 2,
    skin TEXT NOT NULL DEFAULT 'indigo',
    intent_tag TEXT NOT NULL DEFAULT 'Visitante',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS email_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    purpose TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS consents (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    version TEXT NOT NULL,
    accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS store_questions_leads (
    id TEXT PRIMARY KEY,
    store_id INTEGER NOT NULL,
    author_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    share_email INTEGER NOT NULL DEFAULT 0,
    contact_email TEXT,
    answer TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    is_hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    answered_at TEXT
  );

  CREATE TABLE IF NOT EXISTS store_recommendations (
    id TEXT PRIMARY KEY,
    store_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(store_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS store_favorites (
    id TEXT PRIMARY KEY,
    store_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(store_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS coupon_claims (
    id TEXT PRIMARY KEY,
    store_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(store_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS store_analytics_events (
    id TEXT PRIMARY KEY,
    store_id INTEGER NOT NULL,
    actor_key TEXT NOT NULL,
    event_type TEXT NOT NULL,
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
    target_actor_key TEXT,
    context_snapshot TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    resolution_action TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;

export const CREATE_MODERATION_SANCTIONS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS moderation_sanctions (
    id TEXT PRIMARY KEY,
    target_actor_key TEXT NOT NULL,
    target_user_id TEXT,
    ip_hash TEXT,
    action TEXT NOT NULL,
    reason TEXT NOT NULL,
    expires_at TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;

export const CREATE_PHASE3_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS plaza_requests (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT,
    kind TEXT NOT NULL DEFAULT 'procurando',
    topic TEXT NOT NULL DEFAULT 'outros',
    status TEXT NOT NULL DEFAULT 'open',
    helpful_reply_id TEXT,
    is_hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS plaza_request_replies (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    store_id TEXT,
    message TEXT NOT NULL,
    is_helpful INTEGER NOT NULL DEFAULT 0,
    marked_helpful_at TEXT,
    is_hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS plaza_events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT,
    format TEXT NOT NULL DEFAULT 'encontro_comunidade',
    topic TEXT,
    starts_at TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL DEFAULT 60,
    timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    recurrence TEXT,
    venue_kind TEXT NOT NULL DEFAULT 'plaza_mesa_1',
    venue_store_slug TEXT,
    external_url TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS plaza_event_rsvps (
    event_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    reminder_enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (event_id, user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_plaza_event_rsvps_user
  ON plaza_event_rsvps(user_id);
`;

export const CREATE_USER_TOPICS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS user_topics (
    user_id TEXT NOT NULL,
    topic TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('offer', 'need')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, topic, kind)
  );

  CREATE INDEX IF NOT EXISTS idx_user_topics_kind_topic
  ON user_topics(kind, topic);
`;

export const CREATE_PHASE4_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS town_blocks (
    id TEXT PRIMARY KEY,
    street_id TEXT NOT NULL,
    block_index INTEGER NOT NULL,
    unlocked_at TEXT NOT NULL,
    UNIQUE(street_id, block_index)
  );
`;

export const CREATE_PHASE2_NOTIFICATIONS_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    reference_type TEXT NOT NULL,
    reference_id TEXT NOT NULL,
    store_slug TEXT,
    topic TEXT,
    read_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications(user_id, created_at);

  CREATE INDEX IF NOT EXISTS idx_notifications_user_read
  ON notifications(user_id, read_at);

  CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id TEXT PRIMARY KEY,
    email_plaza_reply INTEGER NOT NULL DEFAULT 1,
    email_store_question INTEGER NOT NULL DEFAULT 1,
    email_store_question_answer INTEGER NOT NULL DEFAULT 1,
    email_topic_digest INTEGER NOT NULL DEFAULT 1,
    email_weekly_digest INTEGER NOT NULL DEFAULT 0,
    email_event_reminder INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS email_dispatch_log (
    idempotency_key TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    job_kind TEXT NOT NULL,
    period_key TEXT NOT NULL,
    sent_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_email_dispatch_user_job_period
  ON email_dispatch_log(user_id, job_kind, period_key);
`;

export const CREATE_PHASE3_LIVING_CITY_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS store_guestbook_entries (
    id TEXT PRIMARY KEY,
    store_id INTEGER NOT NULL,
    author_id TEXT NOT NULL,
    message TEXT NOT NULL,
    is_hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_guestbook_store_created
  ON store_guestbook_entries(store_id, created_at DESC);
`;
