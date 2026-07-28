import { pgTable, uuid, text, smallint, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { trajectoryMilestones } from './trajectory-milestones';

/**
 * Riser's own 1-4 proficiency self-rating per skill, submitted alongside
 * evidence when completing a milestone (Complete Milestone modal). One row
 * per (milestone, skill) — re-completing overwrites via delete+insert rather
 * than accumulating history, since a milestone is rated once at completion.
 *
 * Named `skill_name`, not `skill_key`: the modal shows a stage's skill-gap
 * display names (`trajectory_skills.skill_name`), which are denormalised
 * free text, not a validated `skills.key` catalog slug — same as
 * `trajectory_skills` itself, which has no catalog FK either.
 */
export const trajectoryMilestoneSkillRatings = pgTable(
  'trajectory_milestone_skill_ratings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    milestone_id: uuid('milestone_id')
      .notNull()
      .references(() => trajectoryMilestones.id, { onDelete: 'cascade' }),
    skill_name: text('skill_name').notNull(),
    rating: smallint('rating').notNull(),
    rated_at: timestamp('rated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    milestoneSkillUniqueIdx: uniqueIndex('trajectory_milestone_skill_ratings_unique_idx').on(
      table.milestone_id,
      table.skill_name,
    ),
  }),
);
