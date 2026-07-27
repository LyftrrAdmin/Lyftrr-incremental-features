import { pgTable, text, smallint, primaryKey } from 'drizzle-orm/pg-core';

// Read-only reference to a table populated by the taxonomy seed scripts
// (infra/sql/008_role_level_skills.sql), not owned or written by this backend.
export const roleLevelSkills = pgTable(
  'role_level_skills',
  {
    level_id: text('level_id').notNull(),
    skill_key: text('skill_key').notNull(),
    importance: text('importance').notNull().default('core'),
    min_proficiency: smallint('min_proficiency').notNull().default(1),
    source: text('source').notNull().default('seed'),
  },
  (table) => [primaryKey({ columns: [table.level_id, table.skill_key] })],
);
