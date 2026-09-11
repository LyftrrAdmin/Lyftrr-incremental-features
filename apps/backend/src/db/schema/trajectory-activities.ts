import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  smallint,
  timestamp,
} from 'drizzle-orm/pg-core';
import { careerTrajectories } from './career-trajectories';
import { trajectoryMilestones } from './trajectory-milestones';
import { skills } from './skills';
import { activityStatusEnum } from './enums';

/** Per-user trackable activities copied from catalog taggedActivities on path select. */
export const trajectoryActivities = pgTable('trajectory_activities', {
  id: uuid('id').primaryKey().defaultRandom(),
  milestone_id: uuid('milestone_id')
    .notNull()
    .references(() => trajectoryMilestones.id, { onDelete: 'cascade' }),
  trajectory_id: uuid('trajectory_id')
    .notNull()
    .references(() => careerTrajectories.id, { onDelete: 'cascade' }),
  skill_key: text('skill_key')
    .notNull()
    .references(() => skills.key),
  action: text('action').notNull(),
  /**
   * Indented, read-only lines naming what this action covers. Never
   * checkable and never counted toward milestone completion — see
   * migration 0074.
   */
  details: jsonb('details').notNull().$type<string[]>().default([]),
  /** One line stating what the Riser walks away with. Read-only. */
  gain: text('gain'),
  activity_order: integer('activity_order').notNull().default(1),
  proficiency_target: smallint('proficiency_target').notNull().default(2),
  status: activityStatusEnum('status').notNull().default('not_started'),
  source: text('source').notNull().default('catalog'),
  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
