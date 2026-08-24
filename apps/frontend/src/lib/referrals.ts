import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type ReferralStatus = 'pending' | 'converted';
export type ReferralRewardType = 'free_month' | 'discount_pct' | 'discount_flat_inr';
export type ReferralNoSubscriptionBehavior = 'grant_free_month_of_plan' | 'bank_credit' | 'exclude';
export type ReferralRewardStatus = 'pending_credit' | 'applied' | 'expired';

export interface ReferredUserSummary {
  name: string;
  email: string;
  status: ReferralStatus;
  signedUpAt: string;
  convertedAt: string | null;
  /** This referral's own flat cash bonus earned so far (Lifter referrers only — always 0 for a Riser). */
  earnedInr: number;
}

export interface ReferralRewardSummary {
  conversionsRequired: number;
  rewardType: ReferralRewardType;
  status: ReferralRewardStatus;
  grantedAt: string;
}

export interface ReferralRewardTierSummary {
  conversionsRequired: number;
  rewardType: ReferralRewardType;
  rewardValue: number | null;
}

export interface ReferralStats {
  code: string;
  link: string;
  stats: {
    clicked: number;
    signedUp: number;
    converted: number;
    pending: number;
    /** Total flat cash bonus earned (Lifter referrers only — always 0 for a Riser). */
    earnedInr: number;
  };
  referredUsers: ReferredUserSummary[];
  rewards: ReferralRewardSummary[];
  tiers: ReferralRewardTierSummary[];
}

/** "1 month free", "20% off", "₹500 off" — used wherever a reward tier is shown. */
export function formatRewardLabel(rewardType: ReferralRewardType, rewardValue: number | null): string {
  if (rewardType === 'free_month') return '1 month free';
  if (rewardType === 'discount_pct') return `${rewardValue ?? 0}% off`;
  return `₹${(rewardValue ?? 0).toLocaleString('en-IN')} off`;
}

/** "₹2,000" — used for the Lifter flat-cash referral figures (earnedInr, per-referral bonuses). */
export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

async function throwApiError(res: Response, fallback: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? fallback);
}

export async function fetchMyReferralStats(signal?: AbortSignal): Promise<ReferralStats> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/referrals/me`, { signal });
  if (!res.ok) await throwApiError(res, `referral_stats_${res.status}`);
  return res.json() as Promise<ReferralStats>;
}

// ── Admin: reward tier config ────────────────────────────────────────────────

export interface ReferralRewardTier {
  id: string;
  conversionsRequired: number;
  rewardType: ReferralRewardType;
  rewardValue: number | null;
  rewardPlanSlug: string | null;
  noSubscriptionBehavior: ReferralNoSubscriptionBehavior;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralRewardTierInput {
  conversionsRequired: number;
  rewardType: ReferralRewardType;
  rewardValue: number | null;
  rewardPlanSlug: string | null;
  noSubscriptionBehavior: ReferralNoSubscriptionBehavior;
  isActive: boolean;
}

export async function fetchReferralRewardTiers(signal?: AbortSignal): Promise<ReferralRewardTier[]> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/referral-reward-tiers`, { signal });
  if (!res.ok) await throwApiError(res, `reward_tiers_${res.status}`);
  const body = (await res.json()) as { tiers: ReferralRewardTier[] };
  return body.tiers;
}

export async function createReferralRewardTier(input: ReferralRewardTierInput): Promise<ReferralRewardTier> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/referral-reward-tiers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) await throwApiError(res, `create_reward_tier_${res.status}`);
  return res.json() as Promise<ReferralRewardTier>;
}

export async function updateReferralRewardTier(id: string, input: ReferralRewardTierInput): Promise<ReferralRewardTier> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/admin/referral-reward-tiers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) await throwApiError(res, `update_reward_tier_${res.status}`);
  return res.json() as Promise<ReferralRewardTier>;
}
