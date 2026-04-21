import { pgTable, uuid, text, integer, json } from 'drizzle-orm/pg-core';
import { users } from './users';

export const profiles = pgTable('profiles', {
  user_id:          uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  bio:              text('bio'),
  linkedin_url:     text('linkedin_url'),
  current_role:     text('current_role'),
  current_company:  text('current_company'),
  years_experience: integer('years_experience'),
  industry:         text('industry'),
  skills:           json('skills').$type<string[]>().default([]),
  goals:            json('goals').$type<string[]>().default([]),
});
