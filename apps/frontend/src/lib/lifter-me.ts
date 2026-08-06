import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import type { AvailabilityBlock, CertificationEntry, ExperienceBand, WhoDoYouHelp, MentoringExperienceBand } from '@lyftrr/types';

export type VerificationState = 'pending' | 'under_review' | 'changes_requested' | 'approved' | 'rejected';
export type OfferingApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface LifterOffering {
  id: string;
  title: string;
  category: string;
  duration_minutes: number;
  price_inr: number;
  description: string;
  delivery_format: string;
  helping_with_tags: string[];
  is_active: boolean;
  approval_status: OfferingApprovalStatus;
  rejection_reason: string | null;
}

export interface LifterMe {
  user_id: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
  current_role: string | null;
  current_company: string | null;
  years_experience: ExperienceBand | null;
  industry: string | null;
  bio: string | null;
  key_achievements: string | null;
  certifications: CertificationEntry[];
  expertise_areas: string[];
  who_do_you_help: WhoDoYouHelp[];
  mentoring_years_experience: MentoringExperienceBand | null;
  verification: {
    status: VerificationState;
    feedback: string | null;
    reviewed_at: string | null;
  };
  service_offerings: LifterOffering[];
  availability_blocks: AvailabilityBlock[];
}

export async function fetchLifterMe(signal?: AbortSignal): Promise<LifterMe> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/me`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('lifter_only');
  if (!res.ok) throw new Error(`lifter_me_${res.status}`);
  return res.json() as Promise<LifterMe>;
}

export interface LifterDashboardSessionSummary {
  session_id: string;
  riser_name: string;
  topic: string;
  scheduled_at: string | null;
}

export interface LifterDashboardSummary {
  impact: {
    lives_impacted: number;
    value_created_paise: number;
    return_rate_pct: number;
    avg_rating: number | null;
  };
  pending_request_count: number;
  sessions_this_month: number;
  active_risers_this_month: number;
  upcoming_sessions: LifterDashboardSessionSummary[];
  recent_completed_sessions: LifterDashboardSessionSummary[];
}

/** Single-call summary backing the Lifter Dashboard's stat cards + widgets. */
export async function fetchLifterDashboard(signal?: AbortSignal): Promise<LifterDashboardSummary> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/dashboard`, { signal });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('lifter_only');
  if (!res.ok) throw new Error(`dashboard_${res.status}`);
  return res.json() as Promise<LifterDashboardSummary>;
}

export type PatchLifterOffering = Partial<{
  title: string;
  category: string;
  duration_minutes: number;
  price_inr: number;
  description: string;
  delivery_format: string;
  helping_with_tags: string[];
}>;

/** Session value/format editing — any change re-enters admin review
 * (approval_status resets to 'pending'), same as a brand-new offering. */
export async function updateLifterOffering(
  offeringId: string,
  patch: PatchLifterOffering,
  signal?: AbortSignal,
): Promise<{ offering: LifterOffering }> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/lifter/offerings/${encodeURIComponent(offeringId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
      signal,
    },
  );
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('forbidden');
  if (res.status === 404) throw new Error('offering_not_found');
  if (res.status === 400) throw new Error('invalid_body');
  if (!res.ok) throw new Error(`offering_${res.status}`);
  return res.json() as Promise<{ offering: LifterOffering }>;
}
