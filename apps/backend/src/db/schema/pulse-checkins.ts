import { index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users';

export const pulseCheckins = pgTable(
  'pulse_checkins',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    energy: varchar('energy', { length: 40 }).notNull(),
    life_change: text('life_change'),
    blockers: text('blockers'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_pulse_checkins_user_created').on(t.user_id, t.created_at)],
);
