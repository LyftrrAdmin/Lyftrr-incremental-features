import { pgTable, uuid, text, integer, smallint, timestamp, index, primaryKey, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users';
import { posts } from './feed-posts';

// Single-choice poll attached to a post (the post body is the question).
export const polls = pgTable(
  'polls',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    post_id: uuid('post_id').notNull().references(() => posts.id, { onDelete: 'cascade' }),
    ends_at: timestamp('ends_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('polls_post_unique').on(t.post_id)],
);

export const pollOptions = pgTable(
  'poll_options',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    poll_id: uuid('poll_id').notNull().references(() => polls.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    position: smallint('position').notNull(),
    vote_count: integer('vote_count').notNull().default(0),
  },
  (t) => [
    check('poll_options_label_check', sql`length(${t.label}) BETWEEN 1 AND 80`),
    check('poll_options_votes_check', sql`${t.vote_count} >= 0`),
    uniqueIndex('poll_options_poll_position_unique').on(t.poll_id, t.position),
  ],
);

export const pollVotes = pgTable(
  'poll_votes',
  {
    poll_id: uuid('poll_id').notNull().references(() => polls.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    option_id: uuid('option_id').notNull().references(() => pollOptions.id, { onDelete: 'cascade' }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.poll_id, t.user_id] }), index('poll_votes_option_idx').on(t.option_id)],
);
