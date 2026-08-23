import crypto from 'crypto';
import { and, eq, count, gt, desc } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, type DrizzleDB } from '../db';
import {
  users,
  referrals,
  referralLinkClicks,
  referralRewardTiers,
  referralRewards,
  referralCashBonuses,
  subscriptionRecords,
  auditLogs,
} from '../db/schema';
import { scheduleSubscriptionActivation } from '../workers/subscription-activation.queue';
import { config } from '../config';
import {
  LIFTER_REFERRAL_SIGNUP_BONUS_INR,
  LIFTER_REFERRAL_CONVERSION_BONUS_INR,
} from '@lyftrr/constants';
import type {
  ReferralStatsResponse,
  ReferralRewardTierResponse,
  ReferralRewardTierRequest,
  AdminReferralResponse,
} from '../contracts/referrals';

const FREE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

function toBaseTier(slug: string): string {
  return slug.replace(/-monthly$|-yearly$/, '');
}

// A referrer with 10 pending (not-yet-converted) referrals must wait for one to
// convert before earning credit for another — bounds unbounded queue growth.
const MAX_PENDING_REFERRALS_PER_USER = 10;

// 32-char alphabet, no ambiguous glyphs (0/O, 1/I/L excluded). 10 chars gives a
// ~32^10 code space — collision probability stays negligible even at 100k+ users,
// which matters here because a collision on insert would silently drop the
// colliding user's account creation (see the caller in webhooks/clerk.ts for why).
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;

function randomCode(): string {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[(bytes[i] ?? 0) % CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Generates a referral code guaranteed unused as of the check (the `users.referral_code`
 * DB unique constraint is the final safety net against the vanishingly small remaining
 * race). Retries a few times on the rare chance of a pre-existing collision.
 */
export async function generateUniqueReferralCode(db: DrizzleDB): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.referral_code, code)).limit(1);
    if (!existing) return code;
  }
  throw new Error('referral_code_generation_failed');
}

async function audit(
  action: typeof auditLogs.$inferInsert['action'],
  entityId: string,
  actorUserId: string | null,
  metadata: Record<string, unknown>,
): Promise<void> {
  const db = getDb();
  await db.insert(auditLogs).values({
    actor_user_id: actorUserId ?? undefined,
    action,
    entity_type: 'referral',
    entity_id: entityId as `${string}-${string}-${string}-${string}-${string}`,
    metadata,
  });
}

export async function recordReferralClick(code: string, ipHash?: string): Promise<void> {
  const db = getDb();
  await db.insert(referralLinkClicks).values({ code, ip_hash: ipHash });
}

export type AttributionResult =
  | { attributed: true }
  | { attributed: false; reason: 'invalid_code' | 'self_referral' | 'cap_exceeded' | 'already_attributed' };

/**
 * Called right after a brand-new user row is created (webhooks/clerk.ts), if the
 * signup carried a referral code. Never throws for an ordinary attribution
 * failure (invalid code, self-referral, cap) — those are expected outcomes, not
 * errors, and must never be allowed to fail the signup itself. Only a genuine
 * DB error propagates.
 */
export async function attributeReferralSignup(params: {
  code: string;
  referredUserId: string;
  referredUserEmail: string;
}): Promise<AttributionResult> {
  const db = getDb();
  const { code, referredUserId, referredUserEmail } = params;

  const [referrer] = await db.select().from(users).where(eq(users.referral_code, code)).limit(1);
  if (!referrer) return { attributed: false, reason: 'invalid_code' };

  if (referrer.email.toLowerCase() === referredUserEmail.toLowerCase()) {
    await audit('REFERRAL_SELF_BLOCKED', referredUserId, referrer.id, { code });
    return { attributed: false, reason: 'self_referral' };
  }

  const [{ pendingCount }] = await db
    .select({ pendingCount: count() })
    .from(referrals)
    .where(and(eq(referrals.referrer_id, referrer.id), eq(referrals.status, 'pending')));

  if (pendingCount >= MAX_PENDING_REFERRALS_PER_USER) {
    await audit('REFERRAL_CAP_EXCEEDED', referrer.id, referrer.id, { blocked_signup_user_id: referredUserId });
    return { attributed: false, reason: 'cap_exceeded' };
  }

  let newReferral: typeof referrals.$inferSelect;
  try {
    [newReferral] = await db
      .insert(referrals)
      .values({
        referrer_id: referrer.id,
        referred_user_id: referredUserId,
        code_used: code,
        status: 'pending',
      })
      .returning();
  } catch (err) {
    // Unique-violation on referred_user_id — this user is already attributed to
    // someone else (global dedup). Not an error worth surfacing, just a no-op.
    const pgCode = (err as { code?: string } | undefined)?.code;
    if (pgCode === '23505') return { attributed: false, reason: 'already_attributed' };
    throw err;
  }

  // Flat cash bonus, parallel to (not a replacement for) the Riser tier system
  // below. Fires only for referrers whose user_type is exactly 'lifter' — a
  // 'both' account keeps earning through the tier system only, unchanged.
  if (referrer.user_type === 'lifter') {
    await db.insert(referralCashBonuses).values({
      referral_id: newReferral!.id,
      referrer_id: referrer.id,
      bonus_type: 'signup',
      amount_inr: LIFTER_REFERRAL_SIGNUP_BONUS_INR,
    });
  }

  await audit('REFERRAL_SIGNUP_ATTRIBUTED', referredUserId, referrer.id, { code });
  return { attributed: true };
}

// ── Conversion (first_session) ──────────────────────────────────────────────

/**
 * Called after a session transitions to COMPLETED (sessions.service.ts). A
 * 'pending' referrals row existing for this riser IS the "is this their first
 * session" signal — once flipped to 'converted' it's never found as 'pending'
 * again, so this is naturally idempotent without a separate count check.
 */
export async function checkReferralConversion(riserId: string): Promise<void> {
  const db = getDb();
  // Joined (rather than a separate select) so this stays a single query — the
  // referrer's user_type is only needed to decide the Lifter-only cash bonus below.
  const [referral] = await db
    .select({
      id: referrals.id,
      referrer_id: referrals.referrer_id,
      referred_user_id: referrals.referred_user_id,
      code_used: referrals.code_used,
      status: referrals.status,
      signed_up_at: referrals.signed_up_at,
      converted_at: referrals.converted_at,
      created_at: referrals.created_at,
      updated_at: referrals.updated_at,
      referrerUserType: users.user_type,
    })
    .from(referrals)
    .innerJoin(users, eq(users.id, referrals.referrer_id))
    .where(and(eq(referrals.referred_user_id, riserId), eq(referrals.status, 'pending')))
    .limit(1);
  if (!referral) return;

  await db
    .update(referrals)
    .set({ status: 'converted', converted_at: new Date(), updated_at: new Date() })
    .where(eq(referrals.id, referral.id));

  await audit('REFERRAL_CONVERTED', referral.id, riserId, { referrer_id: referral.referrer_id });

  // Flat cash bonus, parallel to (not a replacement for) the Riser tier system
  // driven by checkAndGrantReferralRewards below. Fires only for referrers whose
  // user_type is exactly 'lifter'. The (referral_id, bonus_type) unique index
  // is the idempotency backstop — this function's own 'pending'-only lookup
  // above already makes it unreachable twice for the same referral in practice.
  if (referral.referrerUserType === 'lifter') {
    await db.insert(referralCashBonuses).values({
      referral_id: referral.id,
      referrer_id: referral.referrer_id,
      bonus_type: 'conversion',
      amount_inr: LIFTER_REFERRAL_CONVERSION_BONUS_INR,
    });
  }

  await checkAndGrantReferralRewards(referral.referrer_id);
}

// ── Reward tiers ─────────────────────────────────────────────────────────────

/** Checks every active reward tier against the referrer's converted-referral
 * count and grants any newly-crossed tier. Idempotent: a tier already granted
 * to this referrer (a referral_rewards row exists) is never granted again. */
export async function checkAndGrantReferralRewards(referrerId: string): Promise<void> {
  const db = getDb();

  const [{ convertedCount }] = await db
    .select({ convertedCount: count() })
    .from(referrals)
    .where(and(eq(referrals.referrer_id, referrerId), eq(referrals.status, 'converted')));

  const tiers = await db.select().from(referralRewardTiers).where(eq(referralRewardTiers.is_active, true));

  for (const tier of tiers) {
    if (tier.conversions_required > convertedCount) continue;

    const [existingGrant] = await db
      .select({ id: referralRewards.id })
      .from(referralRewards)
      .where(and(eq(referralRewards.referrer_id, referrerId), eq(referralRewards.tier_id, tier.id)))
      .limit(1);
    if (existingGrant) continue;

    await grantReferralReward(referrerId, tier);
  }
}

async function grantReferralReward(
  referrerId: string,
  tier: typeof referralRewardTiers.$inferSelect,
): Promise<void> {
  const db = getDb();

  if (tier.reward_type === 'free_month') {
    const now = new Date();
    const [activeRecord] = await db
      .select()
      .from(subscriptionRecords)
      .where(
        and(
          eq(subscriptionRecords.user_id, referrerId),
          eq(subscriptionRecords.status, 'active'),
          gt(subscriptionRecords.current_period_end, now),
        ),
      )
      .limit(1);

    if (activeRecord) {
      // Stack a free month after their current active period, same insert
      // shape payments.ts's create-order already uses for stacked orders —
      // just no Razorpay order/payment involved.
      const periodStart = activeRecord.current_period_end!;
      const periodEnd = new Date(periodStart.getTime() + FREE_MONTH_MS);
      const [newRecord] = await db
        .insert(subscriptionRecords)
        .values({
          user_id: referrerId,
          plan_slug: tier.reward_plan_slug ?? activeRecord.plan_slug,
          status: 'queued',
          current_period_start: periodStart,
          current_period_end: periodEnd,
        })
        .returning();

      const jobId = await scheduleSubscriptionActivation(newRecord!.id, periodStart);

      const [reward] = await db
        .insert(referralRewards)
        .values({
          referrer_id: referrerId,
          tier_id: tier.id,
          status: 'applied',
          applied_subscription_record_id: newRecord!.id,
          subscription_activation_job_id: jobId,
          applied_at: now,
        })
        .returning();

      await audit('REFERRAL_REWARD_GRANTED', reward!.id, referrerId, {
        tier_id: tier.id, reward_type: 'free_month', stacked: true,
      });
      return;
    }

    // No active subscription to extend — apply this tier's configured fallback.
    if (tier.no_subscription_behavior === 'grant_free_month_of_plan') {
      const planSlug = tier.reward_plan_slug ?? 'rise-monthly';
      const periodEnd = new Date(now.getTime() + FREE_MONTH_MS);
      const [newRecord] = await db
        .insert(subscriptionRecords)
        .values({
          user_id: referrerId,
          plan_slug: planSlug,
          status: 'active',
          guarantee_start_at: now,
          current_period_start: now,
          current_period_end: periodEnd,
        })
        .returning();

      await db.update(users).set({ plan: toBaseTier(planSlug), updated_at: now }).where(eq(users.id, referrerId));

      const [reward] = await db
        .insert(referralRewards)
        .values({
          referrer_id: referrerId,
          tier_id: tier.id,
          status: 'applied',
          applied_subscription_record_id: newRecord!.id,
          applied_at: now,
        })
        .returning();

      await audit('REFERRAL_REWARD_GRANTED', reward!.id, referrerId, {
        tier_id: tier.id, reward_type: 'free_month', immediate: true,
      });
      return;
    }

    if (tier.no_subscription_behavior === 'exclude') {
      const [reward] = await db
        .insert(referralRewards)
        .values({ referrer_id: referrerId, tier_id: tier.id, status: 'expired' })
        .returning();
      await audit('REFERRAL_REWARD_GRANTED', reward!.id, referrerId, {
        tier_id: tier.id, reward_type: 'free_month', excluded: true,
      });
      return;
    }
    // 'bank_credit' falls through to the shared pending_credit path below.
  }

  // discount_pct / discount_flat_inr, or a free_month banked for later — applied
  // at the referrer's next real create-order/create-subscription call.
  const [reward] = await db
    .insert(referralRewards)
    .values({ referrer_id: referrerId, tier_id: tier.id, status: 'pending_credit' })
    .returning();

  await audit('REFERRAL_REWARD_GRANTED', reward!.id, referrerId, {
    tier_id: tier.id, reward_type: tier.reward_type, banked: true,
  });
}

// ── BullMQ worker entrypoint ─────────────────────────────────────────────────

// ── Discount-credit application (checkout time) ─────────────────────────────

export interface PendingReferralCredit {
  rewardId: string;
  rewardType: 'discount_pct' | 'discount_flat_inr';
  rewardValue: number;
}

/**
 * The referrer's oldest unapplied discount-type reward, if any. Only
 * discount_pct/discount_flat_inr tiers can ever reach this — reward tiers with
 * reward_type='free_month' are only ever allowed no_subscription_behavior
 * 'grant_free_month_of_plan' or 'exclude' (enforced at the contract layer),
 * never 'bank_credit', so a free_month reward never ends up sitting here with
 * an ambiguous "how do I discount a checkout by one free month" question.
 */
export async function findPendingReferralCredit(userId: string): Promise<PendingReferralCredit | null> {
  const db = getDb();
  const [row] = await db
    .select({
      rewardId: referralRewards.id,
      rewardType: referralRewardTiers.reward_type,
      rewardValue: referralRewardTiers.reward_value,
    })
    .from(referralRewards)
    .innerJoin(referralRewardTiers, eq(referralRewardTiers.id, referralRewards.tier_id))
    .where(and(eq(referralRewards.referrer_id, userId), eq(referralRewards.status, 'pending_credit')))
    .orderBy(referralRewards.granted_at)
    .limit(1);

  if (!row || row.rewardType === 'free_month' || row.rewardValue === null) return null;
  return { rewardId: row.rewardId, rewardType: row.rewardType, rewardValue: row.rewardValue };
}

/** Marks a discount credit consumed once the order/subscription it was applied to is created. */
export async function markReferralCreditApplied(rewardId: string, subscriptionRecordId: string): Promise<void> {
  const db = getDb();
  const now = new Date();
  await db
    .update(referralRewards)
    .set({ status: 'applied', applied_subscription_record_id: subscriptionRecordId, applied_at: now, updated_at: now })
    .where(eq(referralRewards.id, rewardId));
  await audit('REFERRAL_REWARD_APPLIED', rewardId, null, { subscription_record_id: subscriptionRecordId });
}

/** Fired by subscription-activation.worker.ts when a queued reward's scheduled
 * activation time arrives. Idempotent — re-checks status is still 'queued'. */
export async function activateQueuedSubscription(subscriptionRecordId: string): Promise<void> {
  const db = getDb();
  const [record] = await db.select().from(subscriptionRecords).where(eq(subscriptionRecords.id, subscriptionRecordId)).limit(1);
  if (!record || record.status !== 'queued') return;

  const now = new Date();
  await db
    .update(subscriptionRecords)
    .set({ status: 'active', guarantee_start_at: now, updated_at: now })
    .where(eq(subscriptionRecords.id, subscriptionRecordId));

  await db.update(users).set({ plan: toBaseTier(record.plan_slug), updated_at: now }).where(eq(users.id, record.user_id));

  await audit('REFERRAL_REWARD_APPLIED', subscriptionRecordId, record.user_id, { plan_slug: record.plan_slug });
}

// ── Riser-facing stats (GET /api/referrals/me) ──────────────────────────────

export async function getReferralStats(userId: string): Promise<ReferralStatsResponse> {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new Error('user_not_found');

  // Accounts created before the referral program launched (migration 0025) were
  // never backfilled with a code — generate one lazily on first access instead of
  // erroring, same as new signups get at provisioning time.
  let referralCode = user.referral_code;
  if (!referralCode) {
    referralCode = await generateUniqueReferralCode(db);
    await db.update(users).set({ referral_code: referralCode }).where(eq(users.id, userId));
  }

  const [clickedRow, referredRows, tierRows, activeTierRows, cashBonusRows] = await Promise.all([
    db.select({ n: count() }).from(referralLinkClicks).where(eq(referralLinkClicks.code, referralCode)),
    db
      .select({
        referralId: referrals.id,
        name: users.name,
        email: users.email,
        status: referrals.status,
        signedUpAt: referrals.signed_up_at,
        convertedAt: referrals.converted_at,
      })
      .from(referrals)
      .innerJoin(users, eq(users.id, referrals.referred_user_id))
      .where(eq(referrals.referrer_id, userId))
      .orderBy(desc(referrals.signed_up_at)),
    db
      .select({
        conversionsRequired: referralRewardTiers.conversions_required,
        rewardType: referralRewardTiers.reward_type,
        status: referralRewards.status,
        grantedAt: referralRewards.granted_at,
      })
      .from(referralRewards)
      .innerJoin(referralRewardTiers, eq(referralRewardTiers.id, referralRewards.tier_id))
      .where(eq(referralRewards.referrer_id, userId))
      .orderBy(desc(referralRewards.granted_at)),
    db
      .select({
        conversionsRequired: referralRewardTiers.conversions_required,
        rewardType: referralRewardTiers.reward_type,
        rewardValue: referralRewardTiers.reward_value,
      })
      .from(referralRewardTiers)
      .where(eq(referralRewardTiers.is_active, true))
      .orderBy(referralRewardTiers.conversions_required),
    // Lifter cash-bonus ledger — fetched as raw rows and summed in JS below
    // (per referral, and overall) rather than folded into the referredRows
    // query above, which stays a plain per-referral join.
    db
      .select({ referralId: referralCashBonuses.referral_id, amountInr: referralCashBonuses.amount_inr })
      .from(referralCashBonuses)
      .where(eq(referralCashBonuses.referrer_id, userId)),
  ]);

  const converted = referredRows.filter((r) => r.status === 'converted').length;
  const pending = referredRows.length - converted;
  const frontendUrl = config.FRONTEND_URL.split(',')[0]?.trim() ?? config.FRONTEND_URL;

  const earnedByReferralId = new Map<string, number>();
  let totalEarnedInr = 0;
  for (const bonus of cashBonusRows) {
    earnedByReferralId.set(bonus.referralId, (earnedByReferralId.get(bonus.referralId) ?? 0) + bonus.amountInr);
    totalEarnedInr += bonus.amountInr;
  }

  return {
    code: referralCode,
    link: `${frontendUrl}/r/${referralCode}`,
    stats: {
      clicked: clickedRow[0]?.n ?? 0,
      signedUp: referredRows.length,
      converted,
      pending,
      earnedInr: totalEarnedInr,
    },
    referredUsers: referredRows.map((r) => ({
      name: r.name,
      email: r.email,
      status: r.status,
      signedUpAt: r.signedUpAt.toISOString(),
      convertedAt: r.convertedAt?.toISOString() ?? null,
      earnedInr: earnedByReferralId.get(r.referralId) ?? 0,
    })),
    rewards: tierRows.map((r) => ({
      conversionsRequired: r.conversionsRequired,
      rewardType: r.rewardType,
      status: r.status,
      grantedAt: r.grantedAt.toISOString(),
    })),
    tiers: activeTierRows,
  };
}

// ── Admin: reward tier config ────────────────────────────────────────────────

function toTierResponse(row: typeof referralRewardTiers.$inferSelect): ReferralRewardTierResponse {
  return {
    id: row.id,
    conversionsRequired: row.conversions_required,
    rewardType: row.reward_type,
    rewardValue: row.reward_value,
    rewardPlanSlug: row.reward_plan_slug,
    noSubscriptionBehavior: row.no_subscription_behavior,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function listReferralRewardTiers(): Promise<ReferralRewardTierResponse[]> {
  const db = getDb();
  const rows = await db.select().from(referralRewardTiers).orderBy(referralRewardTiers.conversions_required);
  return rows.map(toTierResponse);
}

export class ReferralRewardTierError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'ReferralRewardTierError';
  }
}

export async function createReferralRewardTier(input: ReferralRewardTierRequest): Promise<ReferralRewardTierResponse> {
  const db = getDb();
  try {
    const [row] = await db
      .insert(referralRewardTiers)
      .values({
        conversions_required: input.conversionsRequired,
        reward_type: input.rewardType,
        reward_value: input.rewardValue,
        reward_plan_slug: input.rewardPlanSlug,
        no_subscription_behavior: input.noSubscriptionBehavior,
        is_active: input.isActive,
      })
      .returning();
    return toTierResponse(row!);
  } catch (err) {
    const pgCode = (err as { code?: string } | undefined)?.code;
    if (pgCode === '23505') throw new ReferralRewardTierError('conversions_required_already_exists');
    throw err;
  }
}

export async function updateReferralRewardTier(
  id: string,
  input: ReferralRewardTierRequest,
): Promise<ReferralRewardTierResponse> {
  const db = getDb();
  try {
    const [row] = await db
      .update(referralRewardTiers)
      .set({
        conversions_required: input.conversionsRequired,
        reward_type: input.rewardType,
        reward_value: input.rewardValue,
        reward_plan_slug: input.rewardPlanSlug,
        no_subscription_behavior: input.noSubscriptionBehavior,
        is_active: input.isActive,
        updated_at: new Date(),
      })
      .where(eq(referralRewardTiers.id, id))
      .returning();
    if (!row) throw new ReferralRewardTierError('tier_not_found');
    return toTierResponse(row);
  } catch (err) {
    if (err instanceof ReferralRewardTierError) throw err;
    const pgCode = (err as { code?: string } | undefined)?.code;
    if (pgCode === '23505') throw new ReferralRewardTierError('conversions_required_already_exists');
    throw err;
  }
}

// ── Admin: oversight list ────────────────────────────────────────────────────

export async function listAllReferrals({
  page,
  limit,
}: {
  page: number;
  limit: number;
}): Promise<{ referrals: AdminReferralResponse[]; total: number }> {
  const db = getDb();
  const offset = (page - 1) * limit;
  const referrerUsers = alias(users, 'referrer_users');
  const referredUsers = alias(users, 'referred_users');

  const [countResult, rows] = await Promise.all([
    db.select({ n: count() }).from(referrals),
    db
      .select({
        id: referrals.id,
        status: referrals.status,
        codeUsed: referrals.code_used,
        signedUpAt: referrals.signed_up_at,
        convertedAt: referrals.converted_at,
        referrerName: referrerUsers.name,
        referrerEmail: referrerUsers.email,
        referredName: referredUsers.name,
        referredEmail: referredUsers.email,
      })
      .from(referrals)
      .innerJoin(referrerUsers, eq(referrerUsers.id, referrals.referrer_id))
      .innerJoin(referredUsers, eq(referredUsers.id, referrals.referred_user_id))
      .orderBy(desc(referrals.signed_up_at))
      .limit(limit)
      .offset(offset),
  ]);

  const mapped: AdminReferralResponse[] = rows.map((r) => ({
    id: r.id,
    status: r.status,
    codeUsed: r.codeUsed,
    referrerName: r.referrerName,
    referrerEmail: r.referrerEmail,
    referredName: r.referredName,
    referredEmail: r.referredEmail,
    signedUpAt: r.signedUpAt.toISOString(),
    convertedAt: r.convertedAt?.toISOString() ?? null,
  }));

  return { referrals: mapped, total: countResult[0]?.n ?? 0 };
}
