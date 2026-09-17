import { pgTable, text, integer, boolean, json, timestamp } from 'drizzle-orm/pg-core';
import { planBillingPeriodEnum } from './enums';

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
  // The real source of truth for monthly-vs-yearly — set once at creation
  // from the admin form's "Billing Period" field (also what's sent to
  // Razorpay's plans.create()), never re-derived from `slug` afterward. See
  // planBillingPeriodEnum's comment for why this replaced slug-suffix sniffing.
  billing_period: planBillingPeriodEnum('billing_period').notNull().default('free'),
  session_limit: integer('session_limit'),            // null = unlimited
  // Vestigial as of the marketing_extras split below — no longer written or
  // read anywhere; GET /api/payments/plans now computes its `features`
  // response field from `gates`/quotas + `marketing_extras` instead. Left in
  // place rather than dropped, to keep that change's blast radius small.
  features:      json('features').$type<string[]>().notNull().default([]),
  // Hand-authored copy with no corresponding `gates`/quota entry at all (e.g.
  // a money-back guarantee, an onboarding call) — the only part of a plan's
  // pricing-page bullet list that's still hand-typed. Everything else is
  // derived fresh from `gates`/quotas by lib/plan-feature-copy.ts, so it can
  // never drift from what's actually enforced the way the old `features`
  // column could (and did — see that column's comment).
  marketing_extras: json('marketing_extras').$type<string[]>().notNull().default([]),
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
  // RevenueCat normalizes Apple's/Google's separate store product IDs into
  // one "entitlement" concept on their side, so a single column is enough
  // here — no separate Apple/Google product-ID pair needed in our schema;
  // that mapping lives in the RevenueCat dashboard. Null until mobile IAP
  // is wired up for a given plan (e.g. 'rise' for rise-monthly/rise-yearly).
  revenuecat_entitlement_id: text('revenuecat_entitlement_id'),
  is_active:     boolean('is_active').notNull().default(true),
  created_at:    timestamp('created_at').notNull().defaultNow(),
});
