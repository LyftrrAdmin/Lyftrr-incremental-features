import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  index,
} from 'drizzle-orm/pg-core';
import { users } from './users';
import { careerTrajectories } from './career-trajectories';
import { trajectoryJobKindEnum, trajectoryJobStatusEnum } from './enums';

export const trajectoryGenerationJobs = pgTable(
  'trajectory_generation_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    public_job_id: text('public_job_id').notNull().unique(),
    generation_id: text('generation_id').notNull(),
    trajectory_id: uuid('trajectory_id')
      .notNull()
      .references(() => careerTrajectories.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: trajectoryJobKindEnum('kind').notNull(),
    status: trajectoryJobStatusEnum('status').notNull().default('queued'),
    consecutive_failures: integer('consecutive_failures').notNull().default(0),
    /** Set on failure — classifies what actually went wrong so a later retry
     * can tell "AI was slow/unavailable, safe to retry" apart from "a real
     * bug (e.g. a bad DB write), retrying won't help." See
     * trajectory-job-processor.ts's classifyJobError/isRetryableErrorCode. */
    error_code: text('error_code'),
    profile_snapshot:
      jsonb('profile_snapshot').$type<Record<string, unknown>>(),
    correlation_id: text('correlation_id'),
    path_option_id_for_milestones: uuid('path_option_id_for_milestones'),
    started_at: timestamp('started_at', { withTimezone: true }),
    last_event_at: timestamp('last_event_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('trajectory_generation_jobs_user_idx').on(t.user_id),
    index('trajectory_generation_jobs_traj_idx').on(t.trajectory_id),
  ],
);
