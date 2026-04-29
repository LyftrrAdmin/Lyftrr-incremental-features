import { pgTable, uuid, varchar, timestamp } from 'drizzle-orm/pg-core';

export const planSelections = pgTable('plan_selections', {
  id:          uuid('id').primaryKey().defaultRandom(),
  oauth_state: varchar('oauth_state', { length: 512 }).notNull().unique(),
  plan_tier:   varchar('plan_tier', { length: 20 }).notNull(),
  created_at:  timestamp('created_at').notNull().defaultNow(),
  expires_at:  timestamp('expires_at').notNull(),
});
