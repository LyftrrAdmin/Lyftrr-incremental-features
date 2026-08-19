import { pgTable, uuid, text, integer, timestamp, pgEnum, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { users } from './users';
import { plans } from './plans';

export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'created', 'authenticated', 'active', 'pending', 'halted', 'cancelled', 'completed', 'expired', 'queued',
  // A still-active record whose remaining term was superseded by an immediate,
  // prorated tier upgrade (see supersedes_record_id on the new record).
  'superseded',
]);

export const subscriptionRecords = pgTable('subscription_records', {
  id:                       uuid('id').primaryKey().defaultRandom(),
  user_id:                  uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  plan_slug:                text('plan_slug').notNull().references(() => plans.slug),
  razorpay_subscription_id: text('razorpay_subscription_id').unique(),
  status:                   subscriptionStatusEnum('status').notNull().default('created'),
  promo_code:               text('promo_code'),
  discount_applied_inr:     integer('discount_applied_inr'),
  // Unused-time credit from an old plan applied toward this record's charge
  // when this record represents an immediate tier upgrade (distinct from
  // discount_applied_inr, which is promo/referral driven).
  proration_credit_inr:     integer('proration_credit_inr'),
  // Set when this record is an immediate tier upgrade that ended the
  // referenced record's remaining term early (see subscriptionStatusEnum's
  // 'superseded' value, which is written onto that referenced record).
  supersedes_record_id:     uuid('supersedes_record_id').references((): AnyPgColumn => subscriptionRecords.id),
  guarantee_start_at:       timestamp('guarantee_start_at'),   // 30-day guarantee window
  current_period_start:     timestamp('current_period_start'),
  current_period_end:       timestamp('current_period_end'),
  cancelled_at:             timestamp('cancelled_at'),
  created_at:               timestamp('created_at').notNull().defaultNow(),
  updated_at:               timestamp('updated_at').notNull().defaultNow(),
});
