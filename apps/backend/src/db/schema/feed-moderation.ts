import { pgTable, uuid, text, timestamp, index, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users';
import { posts } from './feed-posts';

export const contentReports = pgTable(
  'content_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    target_type: text('target_type').notNull(),
    target_id: uuid('target_id').notNull(),
    reporter_id: uuid('reporter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    details: text('details'),
    status: text('status').notNull().default('open'),
    reviewed_by: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewed_at: timestamp('reviewed_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('content_reports_target_check', sql`${t.target_type} IN ('post','comment')`),
    check(
      'content_reports_reason_check',
      sql`${t.reason} IN ('spam','harassment','misinformation','inappropriate','off_topic','other')`,
    ),
    check('content_reports_status_check', sql`${t.status} IN ('open','resolved_removed','resolved_dismissed')`),
    uniqueIndex('content_reports_unique_per_reporter').on(t.target_type, t.target_id, t.reporter_id),
    index('content_reports_status_created_idx').on(t.status, t.created_at.desc()),
    index('content_reports_target_idx').on(t.target_type, t.target_id),
  ],
);

// 'share' = a user pressed share; 'visit' = a public page hit carrying ?ref=.
export const shareEvents = pgTable(
  'share_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    post_id: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    sharer_id: uuid('sharer_id').references(() => users.id, { onDelete: 'set null' }),
    event_type: text('event_type').notNull(),
    channel: text('channel').notNull().default('other'),
    ref_code: text('ref_code'),
    visitor_hash: text('visitor_hash'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('share_events_type_check', sql`${t.event_type} IN ('share','visit')`),
    check(
      'share_events_channel_check',
      sql`${t.channel} IN ('linkedin','x','whatsapp','facebook','email','copy_link','other')`,
    ),
    index('share_events_post_created_idx').on(t.post_id, t.created_at.desc()),
    index('share_events_ref_idx').on(t.ref_code).where(sql`${t.ref_code} IS NOT NULL`),
  ],
);
