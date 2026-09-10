import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export interface SkillInDemand {
  skill_key: string;
  label: string;
  search_count: number;
}

export async function fetchSkillsInDemand(limit = 4, signal?: AbortSignal): Promise<SkillInDemand[]> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/lifter/skills-in-demand?limit=${limit}`,
    { signal },
  );
  if (!res.ok) throw new Error(`skills_in_demand_${res.status}`);
  const data = (await res.json()) as { skills: SkillInDemand[] };
  return data.skills;
}

export type RiserConnectionStatus = 'none' | 'pending' | 'accepted' | 'declined';

export interface RecommendedRiser {
  riser_id: string;
  name: string;
  avatar_url: string | null;
  current_role: string | null;
  current_company: string | null;
  match_pct: number;
  bio: string;
  skills: string[];
  connections_count: number;
  connection_status: RiserConnectionStatus;
}

export async function fetchRecommendedRisers(limit = 4, signal?: AbortSignal): Promise<RecommendedRiser[]> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/lifter/recommended-risers?limit=${limit}`,
    { signal },
  );
  if (!res.ok) throw new Error(`recommended_risers_${res.status}`);
  const data = (await res.json()) as { risers: RecommendedRiser[] };
  return data.risers;
}
