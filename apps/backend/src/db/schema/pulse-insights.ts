import { pgTable, uuid, varchar, text, timestamp, unique, index } from 'drizzle-orm/pg-core';
import { users } from './users';

export const pulseInsights = pgTable(
  'pulse_insights',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    insight_type: varchar('insight_type', { length: 40 }).notNull(),
    triggering_event_id: text('triggering_event_id').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    rationale: text('rationale'),
    cta_url: text('cta_url'),
    cta_label: text('cta_label'),
    // Wall-clock date this was generated for, in the user's own timezone —
    // not created_at's UTC date — so "once per day" means once per the
    // user's day, not once per UTC day.
    day_key: varchar('day_key', { length: 10 }).notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('pulse_insights_user_day_uq').on(t.user_id, t.day_key),
    index('idx_pulse_insights_user_created').on(t.user_id, t.created_at),
  ],
);
