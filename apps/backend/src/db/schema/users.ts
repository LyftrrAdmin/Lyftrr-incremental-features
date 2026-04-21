import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { userTypeEnum } from './enums';

export const users = pgTable('users', {
  id:              uuid('id').primaryKey().defaultRandom(),
  clerk_id:        text('clerk_id').notNull().unique(),
  email:           text('email').notNull().unique(),
  name:            text('name').notNull(),
  avatar_url:      text('avatar_url'),
  user_type:       userTypeEnum('user_type').notNull(),
  org_id:          uuid('org_id'),
  enterprise_tier: text('enterprise_tier'),
  created_at:      timestamp('created_at').notNull().defaultNow(),
  updated_at:      timestamp('updated_at').notNull().defaultNow(),
});
