import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  real,
} from 'drizzle-orm/pg-core';
import { users } from './users';
import { effortLevelEnum } from './enums';

// 3-4 rows per generation run. Written by: AI/Workers team (trajectory worker after Gemini call).
// Read by: backend team (GET /api/trajectory/paths).
// Backend also writes: is_selected=true (on POST /api/trajectory/paths/:pathId/select).
export const trajectoryPathOptions = pgTable('trajectory_path_options', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),

  // Groups the 3-4 options from a single generation run
  generation_id: text('generation_id').notNull(),

  path_name: text('path_name').notNull(),
  match_score_pct: integer('match_score_pct').notNull(),
  is_best_match: boolean('is_best_match').notNull().default(false),
  roi_indicator: text('roi_indicator').notNull(),
  salary_lpa: text('salary_lpa').notNull(),
  timeline_label: text('timeline_label').notNull(),
  skill_gap_count: integer('skill_gap_count').notNull(),
  effort_level: effortLevelEnum('effort_level').notNull(),
  why_this_path: text('why_this_path').notNull(),

  // Set by backend on POST /api/trajectory/paths/:pathId/select
  is_selected: boolean('is_selected').notNull().default(false),

  /** AI catalog row id when paths came from retrieval service. */
  catalog_trajectory_id: text('catalog_trajectory_id'),

  /** 0-1 curated-vs-generated confidence signal from the AI catalog document. Null when the AI
   * response didn't include one (e.g. an older AI version) — not fabricated, just absent. */
  data_confidence_score: real('data_confidence_score'),

  /** `curated` or `ai`. Null on rows written before this column existed. */
  source: text('source'),

  start_level_id: text('start_level_id'),
  target_level_id: text('target_level_id'),

  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
