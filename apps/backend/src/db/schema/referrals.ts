import { pgTable, uuid, text, integer, boolean, timestamp, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { users } from './users';
import { plans } from './plans';
import { subscriptionRecords } from './subscriptions';
import {
  referralStatusEnum,
  referralRewardTypeEnum,
  referralNoSubscriptionBehaviorEnum,
  referralRewardStatusEnum,
  referralCashBonusTypeEnum,
} from './enums';

// Anonymous, high-volume, pre-signup — not FK-constrained to a user. Purely for
// funnel-analytics (link_clicked stage); never read for reward/anti-abuse logic.
export const referralLinkClicks = pgTable('referral_link_clicks', {
  id:         uuid('id').primaryKey().defaultRandom(),
  code:       text('code').notNull(),
  clicked_at: timestamp('clicked_at', { withTimezone: true }).notNull().defaultNow(),
  ip_hash:    text('ip_hash'),
});

// One row per (referrer, referred person) pair, created at signup-attribution
// time (not at click time — the referred person's identity isn't known until
// signup). `referred_user_id` is UNIQUE — this is the global dedup mechanism:
// one user can only ever be attributed to one referrer, system-wide.
export const referrals = pgTable('referrals', {
  id:                uuid('id').primaryKey().defaultRandom(),
  referrer_id:       uuid('referrer_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  referred_user_id:  uuid('referred_user_id').notNull().unique().references(() => users.id, { onDelete: 'restrict' }),
  code_used:         text('code_used').notNull(),
  status:            referralStatusEnum('status').notNull().default('pending'),
  signed_up_at:      timestamp('signed_up_at', { withTimezone: true }).notNull().defaultNow(),
  converted_at:      timestamp('converted_at', { withTimezone: true }),
  created_at:        timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at:        timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  referrerStatusIdx: index('referrals_referrer_status_idx').on(table.referrer_id, table.status),
}));

// Admin-configurable reward rules — e.g. one row for "2 conversions" and one for
// "3 conversions", each independently deciding reward type/value/plan and what
// happens if the referrer has no active subscription to extend/discount.
export const referralRewardTiers = pgTable('referral_reward_tiers', {
  id:                      uuid('id').primaryKey().defaultRandom(),
  conversions_required:    integer('conversions_required').notNull().unique(),
  reward_type:             referralRewardTypeEnum('reward_type').notNull(),
  reward_value:            integer('reward_value'), // pct or flat inr; null for free_month
  reward_plan_slug:        text('reward_plan_slug').references(() => plans.slug),
  no_subscription_behavior: referralNoSubscriptionBehaviorEnum('no_subscription_behavior').notNull(),
  is_active:               boolean('is_active').notNull().default(true),
  created_at:              timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at:              timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Grant ledger — one row per (referrer, tier) ever granted; also the source of
// truth for idempotency (never grant the same tier to the same referrer twice)
// and for "bank_credit" rewards awaiting a real checkout to apply against.
export const referralRewards = pgTable('referral_rewards', {
  id:                            uuid('id').primaryKey().defaultRandom(),
  referrer_id:                   uuid('referrer_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  tier_id:                       uuid('tier_id').notNull().references(() => referralRewardTiers.id, { onDelete: 'restrict' }),
  status:                        referralRewardStatusEnum('status').notNull().default('pending_credit'),
  applied_subscription_record_id: uuid('applied_subscription_record_id').references(() => subscriptionRecords.id, { onDelete: 'set null' }),
  subscription_activation_job_id: text('subscription_activation_job_id'),
  granted_at:                    timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  applied_at:                    timestamp('applied_at', { withTimezone: true }),
  created_at:                    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at:                    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  referrerTierIdx: index('referral_rewards_referrer_tier_idx').on(table.referrer_id, table.tier_id),
}));

// Flat cash-bonus ledger for Lifter referrers only (Risers earn nothing here —
// they stay on the tier-based referralRewards system above, untouched). v1 is
// accrued-only: a row here just means "earned", with no payout/RazorPayX wiring
// yet. The (referral_id, bonus_type) unique index is the idempotency mechanism —
// at most one signup bonus and one conversion bonus per referral, ever.
export const referralCashBonuses = pgTable('referral_cash_bonuses', {
  id:          uuid('id').primaryKey().defaultRandom(),
  referral_id: uuid('referral_id').notNull().references(() => referrals.id, { onDelete: 'cascade' }),
  // Denormalized for cheap aggregation, matching referralRewards.referrer_id above.
  referrer_id: uuid('referrer_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  bonus_type:  referralCashBonusTypeEnum('bonus_type').notNull(),
  amount_inr:  integer('amount_inr').notNull(),
  created_at:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  referralTypeUnique: uniqueIndex('referral_cash_bonuses_referral_type_unique').on(table.referral_id, table.bonus_type),
  referrerIdx:         index('referral_cash_bonuses_referrer_idx').on(table.referrer_id),
}));
