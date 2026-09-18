import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import type { DayOfWeek } from '@/lib/lifter-availability';

export type ExperienceBand = '0-2' | '3-5' | '6-10' | '10-15' | '15+';

export interface LifterCard {
  lifter_id: string;
  name: string;
  title: string;
  /** Optional until the backend bio addition reaches the dev deploy. */
  bio?: string | null;
  years_experience: ExperienceBand | null;
  expertise_tags: string[];
  rating: number | null;
  review_count: number;
  price: { min_inr: number; max_inr: number } | null;
  photo_url: string | null;
  bookable: boolean;
  match_score: number | null;
}

export interface LiftersResponse {
  lifters: LifterCard[];
  total: number;
  page: number;
  limit: number;
}

export interface LifterOffering {
  id: string;
  title: string;
  category: string;
  duration_minutes: number;
  price_inr: number;
  description: string;
  delivery_format: string;
}

export interface LifterCertification {
  name: string;
  issuer?: string;
  year?: number;
}

export interface LifterMatchDetail {
  score: number;
  covered_skills: string[];
  needed_count: number;
  journey_fit: number;
  lifter_current_title: string | null;
}

export interface LifterProfile {
  lifter_id: string;
  name: string;
  photo_url: string | null;
  title: string;
  bio: string | null;
  linkedin_url: string | null;
  industry: string | null;
  years_experience: ExperienceBand | null;
  expertise_tags: string[];
  key_achievements: string | null;
  certifications: LifterCertification[];
  session_count: number;
  rating: number | null;
  review_count: number;
  /** Composite reliability + feedback score (0-100); null until enough sessions. */
  reputation_score: number | null;
  reputation_status: 'insufficient_data' | 'scored';
  bookable: boolean;
  /** D182: true when the viewing Riser is this same Lifter (a "both" account
   * viewing its own profile) — used to hide/disable Book Session. */
  is_own_profile: boolean;
  offerings: LifterOffering[];
  /** Skill/journey match for the viewing Riser; null when there's no real signal. */
  match: LifterMatchDetail | null;
}

export interface LiftersQuery {
  page?: number;
  limit?: number;
  /** Multi-select (connect-lifter's Industry checkbox group) — matches any Lifter
   * in at least one of the given industries. A bare single value is still
   * accepted (e.g. connect/page.tsx's single-select dropdown). */
  industry?: string | string[];
  /** Multi-select (connect-lifter's Experience checkbox group) — matches any
   * Lifter in at least one of the given bands. A bare single value is still
   * accepted (e.g. connect/page.tsx's single-select dropdown). */
  experience?: ExperienceBand | ExperienceBand[];
  /** Matches an active, approved offering's category (service_offerings.category). */
  category?: string;
  price_min?: number;
  price_max?: number;
  q?: string;
  /** Backend defaults to 'relevance' when omitted. 'rating' still accepted as a
   * legacy alias for 'rating_desc', but prefer the explicit direction. */
  sort?: 'relevance' | 'rating' | 'rating_desc' | 'rating_asc';
  /** Multi-select (connect-lifter's Language checkbox group) — matches any
   * Lifter whose profile.languages includes at least one of the given values. */
  language?: string | string[];
  /** Multi-select (connect-lifter's Availability checkbox group) — matches any
   * Lifter with a recurring availability window on at least one given day. */
  availability?: DayOfWeek | DayOfWeek[];
}

export function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

// Backend sends snake_case keys (e.g. "api_design", "skill_coaching"); render them human-readable.
export function humanizeTag(key: string): string {
  return key
    .split('_')
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export async function fetchLifters(
  query: LiftersQuery,
  signal?: AbortSignal,
): Promise<LiftersResponse> {
  const params = new URLSearchParams();
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(query.limit ?? 3));
  // Normalized to an array either way — a bare single value (connect/page.tsx's
  // single-select dropdown) becomes a one-element array, then re-joined below as
  // a single comma-separated param, so the wire format is identical to before
  // for a single value. 'Any' stays the "no filter" sentinel for industry.
  const industryValues = (
    query.industry === undefined
      ? []
      : Array.isArray(query.industry)
        ? query.industry
        : [query.industry]
  ).filter((v) => v && v !== 'Any');
  if (industryValues.length > 0) {
    params.set('industry', industryValues.join(','));
  }
  const experienceValues =
    query.experience === undefined
      ? []
      : Array.isArray(query.experience)
        ? query.experience
        : [query.experience];
  if (experienceValues.length > 0) {
    params.set('experience', experienceValues.join(','));
  }
  if (query.category) {
    params.set('category', query.category);
  }
  if (query.price_min !== undefined) {
    params.set('price_min', String(query.price_min));
  }
  if (query.price_max !== undefined) {
    params.set('price_max', String(query.price_max));
  }
  if (query.q) {
    params.set('q', query.q);
  }
  if (query.sort) {
    params.set('sort', query.sort);
  }
  const languageValues =
    query.language === undefined
      ? []
      : Array.isArray(query.language)
        ? query.language
        : [query.language];
  if (languageValues.length > 0) {
    params.set('language', languageValues.join(','));
  }
  const availabilityValues =
    query.availability === undefined
      ? []
      : Array.isArray(query.availability)
        ? query.availability
        : [query.availability];
  if (availabilityValues.length > 0) {
    params.set('availability', availabilityValues.join(','));
  }

  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/connect/lifters?${params.toString()}`,
    { signal },
  );
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error === 'plan_upgrade_required' ? 'plan_upgrade_required' : 'riser_only');
  }
  if (!res.ok) throw new Error(`lifters_${res.status}`);
  return res.json() as Promise<LiftersResponse>;
}

export interface LifterReview {
  id: string;
  session_id: string;
  rating: number;
  comment: string | null;
  outcome_tags: string[];
  result_tags: string[];
  mentee_prepared: boolean | null;
  author_name: string;
  author_title: string;
  session_date: string;
  created_at: string;
}

export interface LifterReviewsResponse {
  reviews: LifterReview[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface AvailabilityWindow {
  id: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
}

export interface LifterAvailability {
  timezone: string;
  max_sessions_per_week: number;
  windows: AvailabilityWindow[];
  exceptions: { id: string; date: string }[];
  /** True UTC instants; `date` is the lifter-local calendar date for grouping. */
  open_slots: { date: string; start_utc: string; end_utc: string }[];
}

export async function fetchLifterReviews(
  id: string,
  query: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<LifterReviewsResponse> {
  const params = new URLSearchParams();
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(query.limit ?? 20));
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/lifters/${encodeURIComponent(id)}/reviews?${params.toString()}`,
    { signal },
  );
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 404) throw new Error('not_found');
  if (!res.ok) throw new Error(`reviews_${res.status}`);
  return res.json() as Promise<LifterReviewsResponse>;
}

export async function fetchLifterAvailability(
  id: string,
  range: { from?: string; to?: string; excludeSessionId?: string } = {},
  signal?: AbortSignal,
): Promise<LifterAvailability> {
  const params = new URLSearchParams();
  if (range.from) params.set('from', range.from);
  if (range.to) params.set('to', range.to);
  // Set by the reschedule picker so the session being moved doesn't shadow
  // its own currently-booked slot as unavailable.
  if (range.excludeSessionId) params.set('exclude_session_id', range.excludeSessionId);
  const qs = params.toString();
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/lifters/${encodeURIComponent(id)}/availability${qs ? `?${qs}` : ''}`,
    { signal },
  );
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 404) throw new Error('not_found');
  if (!res.ok) throw new Error(`availability_${res.status}`);
  return res.json() as Promise<LifterAvailability>;
}

export async function fetchLifterProfile(
  id: string,
  signal?: AbortSignal,
): Promise<LifterProfile> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/connect/lifters/${encodeURIComponent(id)}`,
    { signal },
  );
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (res.status === 404) throw new Error('not_found');
  if (!res.ok) throw new Error(`lifter_${res.status}`);
  return res.json() as Promise<LifterProfile>;
}
