import { z } from 'zod';

export const referralStatusSchema = z.enum(['pending', 'converted']);
export const referralRewardTypeSchema = z.enum(['free_month', 'discount_pct', 'discount_flat_inr']);
export const referralNoSubscriptionBehaviorSchema = z.enum([
  'grant_free_month_of_plan',
  'bank_credit',
  'exclude',
]);
export const referralRewardStatusSchema = z.enum(['pending_credit', 'applied', 'expired']);

// ── Riser-facing: GET /api/referrals/me ─────────────────────────────────────

export const referredUserSummarySchema = z.object({
  name:        z.string(),
  email:       z.string(),
  status:      referralStatusSchema,
  signedUpAt:  z.string(),
  convertedAt: z.string().nullable(),
  // Lifter-only flat cash bonus earned on this specific referral (signup +
  // conversion, additive). Always 0 for a Riser referrer's referrals.
  earnedInr:   z.number().int().nonnegative(),
});

export const referralRewardSummarySchema = z.object({
  conversionsRequired: z.number().int(),
  rewardType:          referralRewardTypeSchema,
  status:              referralRewardStatusSchema,
  grantedAt:           z.string(),
});

// The active reward ladder itself (not the referrer's own history) — lets the
// UI show real "how you earn" incentives instead of fabricated copy.
export const referralRewardTierSummarySchema = z.object({
  conversionsRequired: z.number().int(),
  rewardType:          referralRewardTypeSchema,
  rewardValue:         z.number().int().nullable(),
});

export const referralStatsResponseSchema = z.object({
  code:  z.string(),
  link:  z.string(),
  stats: z.object({
    clicked:   z.number().int().nonnegative(),
    signedUp:  z.number().int().nonnegative(),
    converted: z.number().int().nonnegative(),
    pending:   z.number().int().nonnegative(),
    // Total Lifter cash bonus earned across all referrals (0 for a Riser).
    earnedInr: z.number().int().nonnegative(),
  }),
  referredUsers: z.array(referredUserSummarySchema),
  rewards:       z.array(referralRewardSummarySchema),
  tiers:         z.array(referralRewardTierSummarySchema),
});

// ── Admin: reward tier config ────────────────────────────────────────────────

export const referralRewardTierResponseSchema = z.object({
  id:                     z.string(),
  conversionsRequired:    z.number().int(),
  rewardType:             referralRewardTypeSchema,
  rewardValue:            z.number().int().nullable(),
  rewardPlanSlug:         z.string().nullable(),
  noSubscriptionBehavior: referralNoSubscriptionBehaviorSchema,
  isActive:               z.boolean(),
  createdAt:              z.string(),
  updatedAt:              z.string(),
});

export const referralRewardTierListResponseSchema = z.object({
  tiers: z.array(referralRewardTierResponseSchema),
});

// Used for both create (POST) and full-replace update (PATCH) — this is a small
// admin-configured table, not a high-churn user list, so "PATCH replaces the
// whole row" is simpler and safer than partial-field cross-validation.
export const referralRewardTierRequestSchema = z
  .object({
    conversionsRequired:    z.number().int().positive(),
    rewardType:             referralRewardTypeSchema,
    rewardValue:            z.number().int().positive().nullable(),
    rewardPlanSlug:         z.string().nullable(),
    noSubscriptionBehavior: referralNoSubscriptionBehaviorSchema,
    isActive:               z.boolean().default(true),
  })
  .strict()
  .refine(
    (body) => body.rewardType === 'free_month' || body.rewardValue !== null,
    { message: 'reward_value_required_for_discount_types', path: ['rewardValue'] },
  )
  .refine(
    (body) => !(body.rewardType === 'free_month' && body.noSubscriptionBehavior === 'bank_credit'),
    // A banked free_month has no unambiguous "apply as a discount" meaning at
    // checkout time — only grant-immediately or exclude are valid for this type.
    { message: 'free_month_cannot_bank_credit', path: ['noSubscriptionBehavior'] },
  );

// ── Admin: oversight list ────────────────────────────────────────────────────

export const adminReferralResponseSchema = z.object({
  id:               z.string(),
  status:           referralStatusSchema,
  codeUsed:         z.string(),
  referrerName:     z.string(),
  referrerEmail:    z.string(),
  referredName:     z.string(),
  referredEmail:    z.string(),
  signedUpAt:       z.string(),
  convertedAt:      z.string().nullable(),
});

export const adminReferralListResponseSchema = z.object({
  referrals:   z.array(adminReferralResponseSchema),
  total:       z.number().int().nonnegative(),
  page:        z.number().int().positive(),
  limit:       z.number().int().positive(),
  total_pages: z.number().int().nonnegative(),
});

export type ReferralStatus = z.infer<typeof referralStatusSchema>;
export type ReferralRewardType = z.infer<typeof referralRewardTypeSchema>;
export type ReferralNoSubscriptionBehavior = z.infer<typeof referralNoSubscriptionBehaviorSchema>;
export type ReferralRewardStatus = z.infer<typeof referralRewardStatusSchema>;
export type ReferralStatsResponse = z.infer<typeof referralStatsResponseSchema>;
export type ReferralRewardTierResponse = z.infer<typeof referralRewardTierResponseSchema>;
export type ReferralRewardTierListResponse = z.infer<typeof referralRewardTierListResponseSchema>;
export type ReferralRewardTierRequest = z.infer<typeof referralRewardTierRequestSchema>;
export type AdminReferralResponse = z.infer<typeof adminReferralResponseSchema>;
export type AdminReferralListResponse = z.infer<typeof adminReferralListResponseSchema>;
