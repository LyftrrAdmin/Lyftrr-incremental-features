import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
} from 'drizzle-orm/pg-core';
import { users } from './users';
import { trajectoryStatusEnum } from './enums';

// One row per user. Written by: AI/Workers team (trajectory worker).
// Read by: backend team (GET /api/trajectory, GET /api/trajectory/refinement-status).
// Backend also writes: refinement_count, last_refined_at, previous_snapshot (on refine),
//                      status='generating' (on enqueue), trajectory_updated=false (on dismiss).
export const careerTrajectories = pgTable('user_trajectories', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' })
    .unique(),

  // Set by backend on enqueue; updated by worker on each generation run
  generation_id: text('generation_id'),
  status: trajectoryStatusEnum('status').notNull().default('generating'),

  // Set by worker after path selection + milestone generation
  selected_path_id: uuid('selected_path_id'),
  path_name: text('path_name'),
  match_score_pct: integer('match_score_pct'),
  roi_indicator: text('roi_indicator'),
  salary_lpa: text('salary_lpa'),
  timeline_label: text('timeline_label'),

  // Refinement tracking — backend writes on POST /api/trajectory/refine
  refinement_count: integer('refinement_count').notNull().default(0),
  last_refined_at: timestamp('last_refined_at', { withTimezone: true }),
  is_first_refinement_used: boolean('is_first_refinement_used')
    .notNull()
    .default(false),
  previous_snapshot: jsonb('previous_snapshot'),
  /** Riser's real committed weekly-hours pace, set whenever a refine request
   * includes `weeklyHours` (edit-roadmap's Weekly Effort control). Null until
   * the first time it's explicitly set — never a fabricated default. */
  weekly_hours_commitment: integer('weekly_hours_commitment'),

  // Set by worker when trajectory changes significantly; cleared by backend on user dismiss
  trajectory_updated: boolean('trajectory_updated').notNull().default(false),
  /** Human-readable lines for "What changed" (US7). */
  trajectory_update_changes: jsonb('trajectory_update_changes').$type<
    string[] | null
  >(),

  /** Completed Lifter sessions count for this Riser (FR-045b). Incremented when a session is marked COMPLETED. */
  sessions_count: integer('sessions_count').notNull().default(0),

  // Written by worker; refreshed weekly
  this_week_actions:
    jsonb('this_week_actions').$type<
      Array<{ action: string; stageName: string; stageNumber: number }>
    >(),
  this_week_actions_refresh_on: timestamp('this_week_actions_refresh_on', {
    withTimezone: true,
  }),
  /** Set when the periodic curate-focus refresh fails to produce a usable
   * result (AI unreachable/timeout/empty); cleared on the next successful
   * refresh. Drives whether the Riser can manually retry — never just
   * because they finished this week's missions early. */
  this_week_actions_refresh_failed_at: timestamp(
    'this_week_actions_refresh_failed_at',
    { withTimezone: true },
  ),

  /** Optional cache for detailedInsights rows (worker). */
  details_cache: jsonb('details_cache').$type<Record<string, unknown>>(),

  generated_at: timestamp('generated_at', { withTimezone: true }),
  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
