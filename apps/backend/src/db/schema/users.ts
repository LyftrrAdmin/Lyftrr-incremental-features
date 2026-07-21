import { pgTable, uuid, text, timestamp, boolean } from 'drizzle-orm/pg-core';
import { userTypeEnum } from './enums';

export const users = pgTable('users', {
  id:              uuid('id').primaryKey().defaultRandom(),
  clerk_id:        text('clerk_id').notNull().unique(),
  email:           text('email').notNull().unique(),
  name:            text('name').notNull(),
  avatar_url:      text('avatar_url'),
  user_type:       userTypeEnum('user_type').notNull(),
  plan:            text('plan').notNull().default('discover'),  // FK to plans.slug — set at onboarding complete
  is_admin:        boolean('is_admin').notNull().default(false),
  org_id:          uuid('org_id'),
  enterprise_tier: text('enterprise_tier'),
  // Generated at signup (webhooks/clerk.ts) and backfilled for pre-existing users
  // via db/scripts/backfill-referral-codes.ts — every user always has one.
  referral_code:   text('referral_code').unique(),
  created_at:      timestamp('created_at').notNull().defaultNow(),
  updated_at:      timestamp('updated_at').notNull().defaultNow(),
});
