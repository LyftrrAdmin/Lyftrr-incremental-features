import { pgTable, uuid, varchar, timestamp, unique, index } from 'drizzle-orm/pg-core';
import { users } from './users';

export const gamificationEvents = pgTable(
  'gamification_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entity_id: varchar('entity_id', { length: 100 }).notNull(),
    event_type: varchar('event_type', { length: 30 }).notNull(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Same entity firing the same event type twice (e.g. a retried request) is a
    // no-op, not a second row — this is the "duplicate call returns 200 but does
    // not create a second event" requirement.
    unique('gamification_events_user_entity_type_uq').on(t.user_id, t.entity_id, t.event_type),
    index('idx_gamification_events_user').on(t.user_id, t.created_at),
  ],
);
