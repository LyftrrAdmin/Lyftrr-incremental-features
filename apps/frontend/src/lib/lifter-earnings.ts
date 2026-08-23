import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export interface LifterEarningsSummary {
  total_earned_paise:         number;
  in_escrow_paise:            number;
  released_paise:             number;
  current_month_earned_paise: number;
}

export type LifterEarningsDisplayStatus = 'in_escrow' | 'pending' | 'completed' | 'failed';

export interface LifterEarningsSession {
  id:                  string;
  session_id:          string;
  status:              string;
  display_status:      LifterEarningsDisplayStatus;
  amount_paise:        number;
  platform_fee_paise:  number;
  lifter_payout_paise: number;
  escrow_release_at:   string | null;
  created_at:          string;
  session_topic:       string;
  riser_id:            string;
  riser_name:          string;
  riser_avatar_url:    string | null;
}

export interface LifterEarningsMonthlySnapshot {
  month:               string;
  total_earned_paise:  number;
}

export interface LifterEarnings {
  summary:          LifterEarningsSummary;
  monthly_snapshot: LifterEarningsMonthlySnapshot[];
  sessions:         LifterEarningsSession[];
}

export interface LifterPayoutHistoryRow {
  id:              string;
  amount_paise:    number;
  mode:            string;
  status:          string;
  utr:             string | null;
  failure_reason:  string | null;
  created_at:      string;
  session_topic:   string;
  riser_name:      string;
}

export interface LifterUpcomingPayoutRow {
  session_payment_id: string;
  amount_paise:        number;
  escrow_release_at:   string | null;
  session_topic:       string;
  riser_name:          string;
}

export interface LifterPayouts {
  summary: {
    pending_payout_paise: number;
    paid_out_paise:       number;
  };
  history:  LifterPayoutHistoryRow[];
  upcoming: LifterUpcomingPayoutRow[];
}

/** Range options for the Earning Snapshot chart's monthly_snapshot — must match
 * the backend's EARNINGS_SNAPSHOT_MONTHS allowlist in routes/lifter.ts. */
export type LifterEarningsMonthsRange = 3 | 6 | 12;

export async function fetchLifterEarnings(
  signal?: AbortSignal,
  months?: LifterEarningsMonthsRange,
): Promise<LifterEarnings> {
  const qs = months ? `?months=${months}` : '';
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/earnings${qs}`, { signal });
  if (!res.ok) throw new Error(`lifter_earnings_${res.status}`);
  return res.json() as Promise<LifterEarnings>;
}

export async function fetchLifterPayouts(signal?: AbortSignal): Promise<LifterPayouts> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/payouts`, { signal });
  if (!res.ok) throw new Error(`lifter_payouts_${res.status}`);
  return res.json() as Promise<LifterPayouts>;
}
