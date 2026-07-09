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
