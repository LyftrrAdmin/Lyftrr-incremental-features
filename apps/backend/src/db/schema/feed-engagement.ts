import {
  pgTable, uuid, text, integer, date, timestamp, index, uniqueIndex, primaryKey, check,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users';
import { posts } from './feed-posts';

export const postReactions = pgTable(
  'post_reactions',
  {
    post_id: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.post_id, t.user_id] }),
    index('post_reactions_user_idx').on(t.user_id, t.created_at.desc()),
    index('post_reactions_post_created_idx').on(t.post_id, t.created_at),
  ],
);

// parent_id = threaded reply (one level is enforced by the service, not the schema).
export const postComments = pgTable(
  'post_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    post_id: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    parent_id: uuid('parent_id').references((): AnyPgColumn => postComments.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    status: text('status').notNull().default('visible'),
    like_count: integer('like_count').notNull().default(0),
    reply_count: integer('reply_count').notNull().default(0),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('post_comments_status_check', sql`${t.status} IN ('visible','hidden','removed')`),
    check('post_comments_body_check', sql`length(${t.body}) BETWEEN 1 AND 2000`),
    check('post_comments_counters_check', sql`${t.like_count} >= 0 AND ${t.reply_count} >= 0`),
    index('post_comments_post_parent_idx').on(t.post_id, t.parent_id, t.created_at),
    index('post_comments_parent_idx').on(t.parent_id, t.created_at).where(sql`${t.parent_id} IS NOT NULL`),
    index('post_comments_user_idx').on(t.user_id),
  ],
);

export const commentReactions = pgTable(
  'comment_reactions',
  {
    comment_id: uuid('comment_id').notNull().references(() => postComments.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.comment_id, t.user_id] }), index('comment_reactions_user_idx').on(t.user_id)],
);

export const postBookmarks = pgTable(
  'post_bookmarks',
  {
    post_id: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.post_id, t.user_id] }),
    index('post_bookmarks_user_created_idx').on(t.user_id, t.created_at.desc()),
  ],
);

// One row per viewer per post per day -> dedupes impressions at the database level.
export const postImpressions = pgTable(
  'post_impressions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    post_id: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    viewer_id: uuid('viewer_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    day: date('day').notNull().default(sql`CURRENT_DATE`),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('post_impressions_unique').on(t.post_id, t.viewer_id, t.day),
    index('post_impressions_day_idx').on(t.day),
  ],
);
