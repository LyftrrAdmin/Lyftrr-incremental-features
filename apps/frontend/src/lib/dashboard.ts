import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type DashboardPlan = 'discover' | 'rise' | 'accelerate';

export interface DashboardData {
  plan: DashboardPlan;
  gates: {
    communityAccess: boolean;
    lifterBooking: boolean;
    pulseInsightsLimit: number | null;
  };
  trajectoryProgress: {
    trajectoryId: string;
    pathName: string;
    currentStageNumber: number;
    totalStages: number;
    currentStageName: string;
    progressPct: number;
    valueUnlockedInr: number;
    valuePotentialInr: number;
    nextMilestone: { name: string; etaLabel: string } | null;
    skillProgress: { skill: string; acquiredPct: number; etaLabel: string }[];
    thisWeekActions: {
      id: string;
      action: string;
      detailLabel: string;
      completed: boolean;
      completedAt: string | null;
    }[];
    thisWeekActionsRefreshOn: string;
  } | null;
  lifterRecs: {
    lifterId: string;
    name: string;
    initials: string;
    headline: string;
    matchPct: number;
  }[];
  pulseNudge: {
    id: string;
    title: string;
    body: string;
    tags: string[];
    blurred: boolean;
  } | null;
  roiSummary: {
    totalValueInr: number;
    thisMonthInr: number;
    sessionsContributionInr: number;
    milestoneContributionInr: number;
  } | null;
  upcomingSessions: {
    sessionId: string;
    lifterName: string;
    lifterInitials: string;
    topic: string;
    scheduledAt: string;
    status: string;
  }[];
  recentActivity: {
    id: string;
    type: string;
    label: string;
    occurredAt: string;
  }[];
}

export const PLAN_LABEL: Record<DashboardPlan, string> = {
  discover: 'Discover Plan',
  rise: 'Rise Plan',
  accelerate: 'Accelerate Plan',
};

const SKILL_BAR_COLORS = ['bg-accent-cyan', 'bg-blue-500', 'bg-accent-purple'] as const;
const SKILL_TEXT_COLORS = ['text-accent-cyan', 'text-blue-500', 'text-accent-purple'] as const;

export function skillBarColor(index: number): string {
  return SKILL_BAR_COLORS[index % SKILL_BAR_COLORS.length] ?? 'bg-accent-cyan';
}

export function skillTextColor(index: number): string {
  return SKILL_TEXT_COLORS[index % SKILL_TEXT_COLORS.length] ?? 'text-accent-cyan';
}

/** ₹800000 → "₹8L", ₹120000 → "₹1.2L" */
export function formatInrLakhs(inr: number): string {
  if (inr >= 100_000) {
    const lakhs = inr / 100_000;
    const rounded = Math.round(lakhs * 10) / 10;
    return `₹${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}L`;
  }
  return `₹${inr.toLocaleString('en-IN')}`;
}

export function pulseLimitLabel(limit: number | null): string {
  if (limit === null) return 'Unlimited on Accelerate';
  if (limit === 0) return 'Upgrade to Rise';
  return `${limit}/week on Rise plan`;
}

export async function fetchDashboard(signal?: AbortSignal): Promise<DashboardData> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/dashboard`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (!res.ok) throw new Error(`dashboard_${res.status}`);
  return res.json() as Promise<DashboardData>;
}
