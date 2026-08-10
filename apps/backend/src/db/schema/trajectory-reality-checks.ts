import { pgTable, uuid, text, jsonb, timestamp, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import type { RealityCheck } from '../../contracts/trajectory';

// One row per generate-paths run (keyed by generation_id, same grouping as
// trajectory_path_options) — realityCheck is a property of the whole
// generation batch, not any single path option. Written by the trajectory
// worker after parsing the AI response; acknowledged_at/resolution are set by
// the user resolving the Reality Check modal (PATCH /api/trajectory/reality-check/resolve).
export const trajectoryRealityChecks = pgTable(
  'trajectory_reality_checks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    generation_id: text('generation_id').notNull().unique(),
    payload: jsonb('payload').$type<RealityCheck>().notNull(),
    acknowledged_at: timestamp('acknowledged_at', { withTimezone: true }),
    resolution: text('resolution').$type<'nearer_goal' | 'recommended_path' | 'keep_original'>(),
    created_at: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('trajectory_reality_checks_user_idx').on(t.user_id)],
);
