import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { careerTrajectories } from './career-trajectories';
import { trajectoryStages } from './trajectory-stages';
import { skillStatusEnum } from './enums';

// One row per skill per stage. Written by: AI/Workers team.
// Status updated by: backend team (PATCH /api/trajectory/skills).
export const trajectorySkills = pgTable('trajectory_skills', {
  id: uuid('id').primaryKey().defaultRandom(),
  stage_id: uuid('stage_id').notNull().references(() => trajectoryStages.id, { onDelete: 'cascade' }),
  // Denormalised FK for fast lookup without joining through stages
  trajectory_id: uuid('trajectory_id').notNull().references(() => careerTrajectories.id, { onDelete: 'cascade' }),

  skill_name: text('skill_name').notNull(),

  // Updated by backend on PATCH /api/trajectory/skills
  status: skillStatusEnum('status').notNull().default('pending'),

  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
