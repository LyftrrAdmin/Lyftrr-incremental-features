import { pgTable, uuid, text, timestamp, integer, smallint, boolean, index, uniqueIndex, primaryKey, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users';

/**
 * One-to-many live sessions (webinars, masterclasses). Live delivery is external for now: the host pastes a
 * join link (Zoom / Meet / 100ms room) that Lyftrr only reveals to registered people during the join window.
 * `status` is the host/admin-controlled state; whether it is upcoming, live or ended is derived from the clock.
 */
export const webinars = pgTable(
  'webinars',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    host_id: uuid('host_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    slug: text('slug').unique(),
    description: text('description').notNull(),
    starts_at: timestamp('starts_at', { withTimezone: true }).notNull(),
    duration_minutes: smallint('duration_minutes').notNull(),
    status: text('status').notNull().default('draft'),
    /** 0 = free. Paid webinars are blocked until checkout is built (WEBINAR_PAID_ENABLED). */
    price_paise: integer('price_paise').notNull().default(0),
    capacity: integer('capacity'),
    join_url: text('join_url'),
    /** 'external' = host's own Zoom/Meet/Teams link in join_url; 'lyftrr' = built-in 100ms room. */
    video_provider: text('video_provider').notNull().default('external'),
    /** 100ms room for 'lyftrr' webinars, created on first join. */
    hms_room_id: text('hms_room_id'),
    recording_url: text('recording_url'),
    allow_external: boolean('allow_external').notNull().default(true),
    registered_count: integer('registered_count').notNull().default(0),
    attended_count: integer('attended_count').notNull().default(0),
    hidden_at: timestamp('hidden_at', { withTimezone: true }),
    cancelled_reason: text('cancelled_reason'),
    followup_sent_at: timestamp('followup_sent_at', { withTimezone: true }),
    published_at: timestamp('published_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('webinars_status_check', sql`${t.status} IN ('draft','published','cancelled')`),
    check('webinars_duration_check', sql`${t.duration_minutes} BETWEEN 15 AND 480`),
    check('webinars_price_check', sql`${t.price_paise} >= 0`),
    check('webinars_capacity_check', sql`${t.capacity} IS NULL OR ${t.capacity} > 0`),
    check('webinars_video_provider_check', sql`${t.video_provider} IN ('external','lyftrr')`),
    index('webinars_status_starts_idx').on(t.status, t.starts_at),
    index('webinars_host_idx').on(t.host_id, t.starts_at.desc()),
  ],
);

export const webinarTags = pgTable(
  'webinar_tags',
  {
    webinar_id: uuid('webinar_id').notNull().references(() => webinars.id, { onDelete: 'cascade' }),
    tag: text('tag').notNull(),
    skill_key: text('skill_key'),
  },
  (t) => [primaryKey({ columns: [t.webinar_id, t.tag] }), index('webinar_tags_skill_idx').on(t.skill_key)],
);

/** A seat. `user_id` is null for off-platform (guest) registrants, who are identified by e-mail and `join_token`. */
export const webinarRegistrations = pgTable(
  'webinar_registrations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    webinar_id: uuid('webinar_id').notNull().references(() => webinars.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    email: text('email').notNull(),
    name: text('name').notNull(),
    status: text('status').notNull().default('registered'),
    join_token: text('join_token').notNull().unique(),
    source: text('source'),
    reminder_24h_sent_at: timestamp('reminder_24h_sent_at', { withTimezone: true }),
    reminder_1h_sent_at: timestamp('reminder_1h_sent_at', { withTimezone: true }),
    attended_at: timestamp('attended_at', { withTimezone: true }),
    cancelled_at: timestamp('cancelled_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('webinar_registrations_status_check', sql`${t.status} IN ('registered','cancelled')`),
    uniqueIndex('webinar_registrations_webinar_email_uniq').on(t.webinar_id, t.email),
    index('webinar_registrations_user_idx').on(t.user_id, t.created_at.desc()),
    index('webinar_registrations_webinar_status_idx').on(t.webinar_id, t.status),
  ],
);
