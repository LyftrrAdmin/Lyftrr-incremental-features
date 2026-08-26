import { pgTable, text, integer, boolean, json, timestamp } from 'drizzle-orm/pg-core';

// Structured, machine-readable boolean feature flags for this plan — distinct
// from `features` below, which is human-readable marketing copy for the
// pricing page (see seed-plans.ts's PLAN_FEATURES). This is the type every
// caller of lib/plan-features.ts's hasFeature() checks against; keep it in
// sync with PlanFeatureKey there.
export interface PlanGateFlags {
  lifterBooking: boolean;
  communityAccess: boolean;
  milestoneTracking: boolean;
  roiSummary: boolean;
  roadmapDetail: boolean;
  trajectoryDetail: boolean;
  trajectoryRefinement: boolean;
  pulseInsights: boolean;
}

export const plans = pgTable('plans', {
  slug:          text('slug').primaryKey(),           // 'discover' | 'rise-monthly' | 'rise-yearly' | 'accelerate-monthly' | 'accelerate-yearly'
  display_name:  text('display_name').notNull(),
  price_inr:     integer('price_inr').notNull(),      // fallback price; Razorpay is the live source of truth
  session_limit: integer('session_limit'),            // null = unlimited
  features:      json('features').$type<string[]>().notNull().default([]),
  // Boolean feature gates, keyed by the flags above — separate from `features`
  // (marketing copy) on purpose; this is the actual enforcement data,
  // read by lib/plan-features.ts instead of any hardcoded `plan === 'x'`
  // check. Duplicated identically across a tier's monthly/yearly rows (same
  // convention `session_limit` already uses) — see seed-plans.ts's PLAN_GATES.
  gates:         json('gates').$type<PlanGateFlags>().notNull().default({
    lifterBooking: false, communityAccess: false, milestoneTracking: false,
    roiSummary: false, roadmapDetail: false, trajectoryDetail: false,
    trajectoryRefinement: false, pulseInsights: false,
  }),
  // Numeric quotas, alongside session_limit above — null = unlimited, 0 =
  // blocked entirely. Previously hardcoded in trajectory-refinement.ts
  // (RISE_TOTAL/COOLDOWN_DAYS) and libs/constants/src/auth.ts (PLAN_LIMITS) —
  // both now read these columns via lib/plan-features.ts instead.
  refinement_limit:        integer('refinement_limit'),
  refinement_cooldown_days: integer('refinement_cooldown_days').notNull().default(0),
  pulse_insights_per_week: integer('pulse_insights_per_week'),
  razorpay_plan_id: text('razorpay_plan_id'),         // Razorpay plan ID for subscription creation
  is_active:     boolean('is_active').notNull().default(true),
  created_at:    timestamp('created_at').notNull().defaultNow(),
});
