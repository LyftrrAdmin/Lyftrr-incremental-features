import { pgTable, uuid, text, integer, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { careerTrajectories } from './career-trajectories';
import { trajectoryStages } from './trajectory-stages';
import { milestoneStatusEnum } from './enums';

// One row per milestone. Written by: AI/Workers team.
// Status + completion_percent also updated by: backend team (PATCH /api/trajectory/milestones/:id).
export const trajectoryMilestones = pgTable('trajectory_milestones', {
  id: uuid('id').primaryKey().defaultRandom(),
  stage_id: uuid('stage_id').notNull().references(() => trajectoryStages.id, { onDelete: 'cascade' }),
  // Denormalised FK for fast single-table queries without joining through stages
  trajectory_id: uuid('trajectory_id').notNull().references(() => careerTrajectories.id, { onDelete: 'cascade' }),

  milestone_order: integer('milestone_order').notNull(),
  name: text('name').notNull(),
  // Nullable: omitted from API response for Discover tier (gated server-side by backend)
  description: text('description'),
  recommended_actions: jsonb('recommended_actions').notNull().$type<string[]>().default([]),
  rationale: text('rationale').notNull(),
  career_value_inr: integer('career_value_inr').notNull(),

  // Updated by backend on PATCH /api/trajectory/milestones/:id
  status: milestoneStatusEnum('status').notNull().default('not_started'),
  completion_percent: integer('completion_percent').notNull().default(0),

  // Riser-submitted at completion time, via the Complete Milestone modal.
  evidence_link: text('evidence_link'),
  evidence_note: text('evidence_note'),

  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
