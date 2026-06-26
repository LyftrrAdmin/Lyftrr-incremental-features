import { pgTable, text, uuid, primaryKey } from 'drizzle-orm/pg-core';
import { users } from './users';
import { skills } from './skills';

export const lifterSkills = pgTable(
  'lifter_skills',
  {
    lifter_id: uuid('lifter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    skill_key: text('skill_key')
      .notNull()
      .references(() => skills.key),
    proficiency: text('proficiency').notNull().default('intermediate'),
  },
  (table) => [primaryKey({ columns: [table.lifter_id, table.skill_key] })],
);
