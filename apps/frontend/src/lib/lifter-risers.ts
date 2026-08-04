import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export interface LifterRiserSummary {
  riser_id:         string;
  name:             string;
  avatar_url:       string | null;
  current_role:     string | null;
  current_company:  string | null;
  session_count:    number;
  first_session_at: string;
  last_session_at:  string;
  milestones_done:  number | null;
  milestones_total: number | null;
}

export interface ListLifterRisersResult {
  risers:     LifterRiserSummary[];
  total:      number;
  page:       number;
  limit:      number;
  totalPages: number;
}

export async function fetchLifterRisers(
  query: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<ListLifterRisersResult> {
  const params = new URLSearchParams();
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(query.limit ?? 20));
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/risers?${params.toString()}`, { signal });
  if (!res.ok) throw new Error(`lifter_risers_${res.status}`);
  return res.json() as Promise<ListLifterRisersResult>;
}
