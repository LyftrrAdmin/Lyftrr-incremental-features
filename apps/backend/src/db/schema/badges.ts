import { pgTable, uuid, varchar, timestamp, unique, index } from 'drizzle-orm/pg-core';
import { users } from './users';

export const badges = pgTable(
  'badges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    badge_type: varchar('badge_type', { length: 30 }).notNull(),
    awarded_at: timestamp('awarded_at', { withTimezone: true }).notNull().defaultNow(),
    // The gamification_events.entity_id (milestone/stage id) that made this badge
    // eligible. Null for badges with no single triggering entity (e.g. profile_complete).
    triggered_by: varchar('triggered_by', { length: 100 }),
  },
  (t) => [
    unique('badges_user_type_uq').on(t.user_id, t.badge_type),
    index('idx_badges_user').on(t.user_id),
  ],
);
