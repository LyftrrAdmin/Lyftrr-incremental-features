import { pgTable, uuid, text, timestamp, pgEnum } from 'drizzle-orm/pg-core';
import { users } from './users';
import { plans } from './plans';

export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'created', 'authenticated', 'active', 'pending', 'halted', 'cancelled', 'completed', 'expired',
]);

export const subscriptionRecords = pgTable('subscription_records', {
  id:                       uuid('id').primaryKey().defaultRandom(),
  user_id:                  uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  plan_slug:                text('plan_slug').notNull().references(() => plans.slug),
  razorpay_subscription_id: text('razorpay_subscription_id').unique(),
  status:                   subscriptionStatusEnum('status').notNull().default('created'),
  guarantee_start_at:       timestamp('guarantee_start_at'),   // 30-day guarantee window
  current_period_start:     timestamp('current_period_start'),
  current_period_end:       timestamp('current_period_end'),
  cancelled_at:             timestamp('cancelled_at'),
  created_at:               timestamp('created_at').notNull().defaultNow(),
  updated_at:               timestamp('updated_at').notNull().defaultNow(),
});
