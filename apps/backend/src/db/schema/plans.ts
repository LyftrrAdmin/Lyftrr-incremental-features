import { pgTable, text, integer, boolean, json, timestamp } from 'drizzle-orm/pg-core';

export const plans = pgTable('plans', {
  slug:          text('slug').primaryKey(),           // 'discover' | 'rise' | 'accelerate'
  display_name:  text('display_name').notNull(),      // 'Discover' | 'Rise' | 'Accelerate'
  price_inr:     integer('price_inr').notNull(),      // 0 / 599 / 999
  session_limit: integer('session_limit'),            // null = unlimited
  features:      json('features').$type<string[]>().notNull().default([]),
  razorpay_plan_id: text('razorpay_plan_id'),         // Razorpay plan ID for subscription creation
  is_active:     boolean('is_active').notNull().default(true),
  created_at:    timestamp('created_at').notNull().defaultNow(),
});
