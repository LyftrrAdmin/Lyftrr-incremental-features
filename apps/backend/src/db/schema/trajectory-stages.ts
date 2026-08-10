import { pgTable, uuid, text, integer, timestamp, jsonb } from 'drizzle-orm/pg-core';
import { careerTrajectories } from './career-trajectories';

export type TrajectoryStageBlocker = {
  blocker: string;
  severity: string;
  whyItHappens: string;
  howToOvercome: string;
};

// One row per stage per trajectory. Written by: AI/Workers team (after path selection).
// Read by: backend team (assembled into CareerTrajectory shape on GET /api/trajectory).
export const trajectoryStages = pgTable('trajectory_stages', {
  id: uuid('id').primaryKey().defaultRandom(),
  trajectory_id: uuid('trajectory_id').notNull().references(() => careerTrajectories.id, { onDelete: 'cascade' }),

  stage_number: integer('stage_number').notNull(),
  name: text('name').notNull(),
  timeline_label: text('timeline_label').notNull(),
  milestone_count: integer('milestone_count').notNull(),
  blockers: jsonb('blockers').$type<TrajectoryStageBlocker[]>().notNull().default([]),

  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
