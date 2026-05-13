/**
 * Per-user trajectory state (docx). AI catalog table ``career_trajectories`` is separate (infra/sql).
 * Milestones/skills reference ``riser_trajectories`` only, never the catalog PK.
 *
 * Scope: US7 (trajectory_updated badge, dismiss-update, What Changed) is intentionally out of this module.
 */

import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  bigint,
  pgEnum,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users';

/** Riser-facing trajectory lifecycle (docx TrajectoryStatus). */
export const trajectoryStatusEnum = pgEnum('trajectory_status', [
  'generating',
  'ready',
  'failed',
  'archived',
]);

export const milestoneStatusEnum = pgEnum('milestone_status', [
  'not_started',
  'in_progress',
  'done',
  'already_known',
  'not_relevant',
]);

export const skillStatusEnum = pgEnum('skill_status_traj', ['pending', 'acquired']);

export const effortLevelEnum = pgEnum('effort_level', [
  'low',
  'medium',
  'high',
  'very_high',
]);

export const trajectoryJobKindEnum = pgEnum('trajectory_job_kind', [
  'generate_paths',
  'generate_milestones',
  'refine',
]);

export const trajectoryJobStatusEnum = pgEnum('trajectory_job_status', [
  'queued',
  'processing',
  'completed',
  'failed',
  'escalated',
]);

/** One row per Riser's active trajectory instance (not the AI catalog). */
export const riserTrajectories = pgTable(
  'riser_trajectories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: trajectoryStatusEnum('status').notNull().default('generating'),
    /** Optional FK to trajectory_path_options.id (no Drizzle ref — avoids circular init). */
    selected_path_option_id: uuid('selected_path_option_id'),
    last_refined_at: timestamp('last_refined_at', { withTimezone: true }),
    /** Rise: 5/month cap + 7d gap — first refinement skips cooldown. */
    is_first_refinement: boolean('is_first_refinement').notNull().default(true),
    /** Monday refresh for this_week_actions (docx). */
    this_week_actions_refresh_on: timestamp('this_week_actions_refresh_on', {
      withTimezone: true,
    }),
    /** Cached headline fields for GET /api/trajectory (denormalized from selected path). */
    path_name: text('path_name'),
    match_score_pct: integer('match_score_pct'),
    roi_indicator: text('roi_indicator'),
    salary_lpa: text('salary_lpa'),
    timeline_label: text('timeline_label'),
    generated_at: timestamp('generated_at', { withTimezone: true }),
    /** Optional cache for detailedInsights, skillProgress rows, thisWeekActions (docx). */
    details_cache: jsonb('details_cache').$type<Record<string, unknown>>(),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('riser_trajectories_user_id_unique').on(t.user_id)]
);

export const trajectoryPathOptions = pgTable(
  'trajectory_path_options',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    riser_trajectory_id: uuid('riser_trajectory_id')
      .notNull()
      .references(() => riserTrajectories.id, { onDelete: 'cascade' }),
    generation_id: uuid('generation_id').notNull(),
    path_name: text('path_name').notNull(),
    match_score_pct: integer('match_score_pct').notNull(),
    is_best_match: boolean('is_best_match').notNull().default(false),
    roi_indicator: text('roi_indicator').notNull(),
    salary_lpa: text('salary_lpa').notNull(),
    timeline_label: text('timeline_label').notNull(),
    skill_gap_count: integer('skill_gap_count').notNull().default(0),
    effort_level: effortLevelEnum('effort_level').notNull(),
    why_this_path: text('why_this_path'),
    is_selected: boolean('is_selected').notNull().default(false),
    /** ``career_trajectories.trajectory_id`` when paths came from AI catalog retrieval. */
    catalog_trajectory_id: text('catalog_trajectory_id'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('trajectory_path_options_riser_gen_idx').on(t.riser_trajectory_id, t.generation_id),
  ]
);

/** BullMQ + SSE correlation; escalation + timeout policy. */
export const trajectoryGenerationJobs = pgTable(
  'trajectory_generation_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    public_job_id: text('public_job_id').notNull().unique(),
    generation_id: uuid('generation_id').notNull(),
    riser_trajectory_id: uuid('riser_trajectory_id')
      .notNull()
      .references(() => riserTrajectories.id, { onDelete: 'cascade' }),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: trajectoryJobKindEnum('kind').notNull(),
    status: trajectoryJobStatusEnum('status').notNull().default('queued'),
    consecutive_failures: integer('consecutive_failures').notNull().default(0),
    profile_snapshot: jsonb('profile_snapshot').$type<Record<string, unknown>>(),
    correlation_id: text('correlation_id'),
    path_option_id_for_milestones: uuid('path_option_id_for_milestones'),
    started_at: timestamp('started_at', { withTimezone: true }),
    last_event_at: timestamp('last_event_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('trajectory_generation_jobs_user_idx').on(t.user_id),
    index('trajectory_generation_jobs_traj_idx').on(t.riser_trajectory_id),
  ]
);

export const trajectoryStages = pgTable('trajectory_stages', {
  id: uuid('id').primaryKey().defaultRandom(),
  riser_trajectory_id: uuid('riser_trajectory_id')
    .notNull()
    .references(() => riserTrajectories.id, { onDelete: 'cascade' }),
  number: integer('number').notNull(),
  name: text('name').notNull(),
  timeline_label: text('timeline_label').notNull(),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const trajectoryMilestones = pgTable(
  'trajectory_milestones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    stage_id: uuid('stage_id')
      .notNull()
      .references(() => trajectoryStages.id, { onDelete: 'cascade' }),
    sort_order: integer('sort_order').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    rationale: text('rationale').notNull().default(''),
    recommended_actions: jsonb('recommended_actions')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    career_value_inr: bigint('career_value_inr', { mode: 'number' }).notNull().default(0),
    status: milestoneStatusEnum('status').notNull().default('not_started'),
    completion_percent: integer('completion_percent').notNull().default(0),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trajectory_milestones_stage_idx').on(t.stage_id)]
);

export const trajectorySkills = pgTable(
  'trajectory_skills',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    stage_id: uuid('stage_id')
      .notNull()
      .references(() => trajectoryStages.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    status: skillStatusEnum('status').notNull().default('pending'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trajectory_skills_stage_idx').on(t.stage_id)]
);

/** One row per refinement event (monthly cap + audit). */
export const trajectoryRefinementLog = pgTable(
  'trajectory_refinement_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    riser_trajectory_id: uuid('riser_trajectory_id')
      .notNull()
      .references(() => riserTrajectories.id, { onDelete: 'cascade' }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trajectory_refinement_log_user_idx').on(t.user_id, t.created_at)]
);

/** Lifter legacy trajectory (GET /api/trajectory/legacy). */
export const lifterLegacyTrajectories = pgTable(
  'lifter_legacy_trajectories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    impact_goal: text('impact_goal').notNull().default(''),
    document: jsonb('document')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: trajectoryStatusEnum('status').notNull().default('ready'),
    generated_at: timestamp('generated_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('lifter_legacy_trajectories_user_unique').on(t.user_id)]
);
