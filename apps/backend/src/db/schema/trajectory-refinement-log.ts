import { pgTable, uuid, timestamp, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { careerTrajectories } from './career-trajectories';

export const trajectoryRefinementLog = pgTable(
  'trajectory_refinement_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    trajectory_id: uuid('trajectory_id')
      .notNull()
      .references(() => careerTrajectories.id, { onDelete: 'cascade' }),
    created_at: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('trajectory_refinement_log_user_idx').on(t.user_id, t.created_at),
  ],
);
