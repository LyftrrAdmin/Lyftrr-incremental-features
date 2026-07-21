import {
  pgTable,
  text,
  uuid,
  smallint,
  timestamp,
  primaryKey,
} from 'drizzle-orm/pg-core';
import { users } from './users';
import { skills } from './skills';

export const userSkills = pgTable(
  'user_skills',
  {
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    skill_key: text('skill_key')
      .notNull()
      .references(() => skills.key),
    proficiency: smallint('proficiency').notNull().default(0),
    source: text('source').notNull().default('onboarding'),
    assessed_at: timestamp('assessed_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.user_id, table.skill_key] })],
);
