import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type RoiSource = 'milestone' | 'session' | 'stage';

export interface RoiBreakdownItem {
  source: RoiSource;
  label: string;
  valueInr: number;
}

export interface RoiHistoryItem {
  id: string;
  date: string; // ISO
  label: string;
  source: RoiSource;
  valueInr: number;
}

export interface RoiPeriodComparison {
  currentInr: number;
  previousInr: number;
  deltaInr: number;
  deltaPct: number | null;
}

export interface RoiData {
  plan: string;
  currency: 'INR';
  isGated: boolean;
  totalValueInr: number;
  thisMonthInr: number;
  milestoneContributionInr: number;
  sessionsContributionInr: number;
  stageContributionInr: number;
  breakdown: RoiBreakdownItem[];
  history: RoiHistoryItem[];
  periodComparison: RoiPeriodComparison | null;
}

export async function fetchRoi(signal?: AbortSignal): Promise<RoiData> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/me/roi`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (res.status === 404) throw new Error('no_roi');
  if (!res.ok) throw new Error(`roi_${res.status}`);
  return res.json() as Promise<RoiData>;
}

/** "Rs 1,20,000" — Indian grouping, no decimals. */
export function formatInr(value: number): string {
  return `Rs ${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

/** "+Rs 15,000" for a value-history credit. */
export function formatInrDelta(value: number): string {
  return `+${formatInr(value)}`;
}

export function formatRoiDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

// Display metadata per value source — keeps the bar/tag styling out of the page body.
export const SOURCE_META: Record<
  RoiSource,
  { tag: string; badgeVariant: 'green' | 'cyan' | 'purple'; barColor: string; amountColor: string }
> = {
  milestone: { tag: 'Milestone', badgeVariant: 'green', barColor: 'bg-accent-gold', amountColor: 'text-accent-gold' },
  session: { tag: 'Session', badgeVariant: 'cyan', barColor: 'bg-accent-cyan', amountColor: 'text-accent-cyan' },
  stage: { tag: 'Stage', badgeVariant: 'purple', barColor: 'bg-accent-purple', amountColor: 'text-accent-purple' },
};
