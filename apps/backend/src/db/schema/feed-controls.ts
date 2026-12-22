import { pgTable, uuid, text, timestamp, index, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users';

/**
 * Admin-imposed Feed restrictions on a user. `muted` = may read/like but cannot post, comment or publish;
 * `no_links` = may post but only without links. Active = not lifted and not expired. A row is also the audit trail
 * (who restricted, why, who lifted). Site-wide blocking is the existing account suspension, not this table.
 */
export const feedUserRestrictions = pgTable(
  'feed_user_restrictions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    reason: text('reason').notNull(),
    expires_at: timestamp('expires_at', { withTimezone: true }),
    created_by: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lifted_at: timestamp('lifted_at', { withTimezone: true }),
    lifted_by: uuid('lifted_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    check('feed_user_restrictions_kind_check', sql`${t.kind} IN ('muted','no_links')`),
    index('feed_user_restrictions_user_idx').on(t.user_id, t.lifted_at),
    index('feed_user_restrictions_created_idx').on(t.created_at.desc()),
  ],
);

/** Domains nobody may link to in Feed content (spam / marketing sites). Admin-managed, on top of the built-in URL-shortener list. */
export const feedBlockedDomains = pgTable('feed_blocked_domains', {
  domain: text('domain').primaryKey(),
  reason: text('reason'),
  created_by: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
