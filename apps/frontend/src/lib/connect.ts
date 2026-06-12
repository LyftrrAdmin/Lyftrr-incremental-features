import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type ExperienceBand = '0-2' | '3-5' | '6-10' | '10-15' | '15+';

export interface LifterCard {
  lifter_id: string;
  name: string;
  title: string;
  expertise_tags: string[];
  rating: number | null;
  review_count: number;
  price: { min_inr: number; max_inr: number } | null;
  photo_url: string | null;
  bookable: boolean;
  match_score: null;
}

export interface LiftersResponse {
  lifters: LifterCard[];
  total: number;
  page: number;
  limit: number;
}

export interface LiftersQuery {
  page?: number;
  limit?: number;
  industry?: string;
  experience?: ExperienceBand;
  price_min?: number;
  price_max?: number;
}

export function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

export function parsePriceRange(
  range: string,
): Pick<LiftersQuery, 'price_min' | 'price_max'> {
  if (range === 'Any') return {};
  if (range === 'Rs 500–2,000') return { price_min: 500, price_max: 2000 };
  if (range === 'Rs 2,000–5,000') return { price_min: 2000, price_max: 5000 };
  if (range === 'Rs 5,000+') return { price_min: 5000 };
  return {};
}

export async function fetchLifters(
  query: LiftersQuery,
  signal?: AbortSignal,
): Promise<LiftersResponse> {
  const params = new URLSearchParams();
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(query.limit ?? 12));
  if (query.industry && query.industry !== 'Any') {
    params.set('industry', query.industry);
  }
  if (query.experience) {
    params.set('experience', query.experience);
  }
  if (query.price_min !== undefined) {
    params.set('price_min', String(query.price_min));
  }
  if (query.price_max !== undefined) {
    params.set('price_max', String(query.price_max));
  }

  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/connect/lifters?${params.toString()}`,
    { signal },
  );
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('riser_only');
  if (!res.ok) throw new Error(`lifters_${res.status}`);
  return res.json() as Promise<LiftersResponse>;
}
