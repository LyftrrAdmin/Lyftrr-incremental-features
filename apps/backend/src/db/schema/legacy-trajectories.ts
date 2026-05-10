import { pgTable, uuid, text, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';
import { trajectoryStatusEnum } from './enums';

// One row per Lifter. Written entirely by: AI/Workers team (triggered after first session completes).
// Read by: backend team (GET /api/trajectory/legacy).
export const legacyTrajectories = pgTable('legacy_trajectories', {
  id: uuid('id').primaryKey().defaultRandom(),
  lifter_id: uuid('lifter_id').notNull().references(() => users.id, { onDelete: 'cascade' }).unique(),

  status: trajectoryStatusEnum('status').notNull().default('generating'),
  impact_goal: text('impact_goal'),

  // Full stage + milestone structure stored as JSONB (Lifter trajectory is read-only from frontend)
  stages: jsonb('stages').$type<Array<{
    id: string;
    name: string;
    timelineLabel: string;
    milestones: Array<{
      id: string;
      name: string;
      description: string;
      rationale: string;
      completionPercent: number;
      achievedAt: string | null;
    }>;
  }>>(),

  generated_at: timestamp('generated_at', { withTimezone: true }),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
