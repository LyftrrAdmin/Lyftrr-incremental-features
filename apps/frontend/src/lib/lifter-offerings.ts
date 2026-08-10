import type { ServiceOfferingInput } from '@lyftrr/types';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export interface AvailabilityBlock {
  days_of_week: string[];
  start_time: string;
  end_time: string;
}

export interface ServiceOffering {
  id: string;
  title: string;
  category: ServiceOfferingInput['category'];
  duration_minutes: number;
  price_inr: number;
  description: string;
  delivery_format: ServiceOfferingInput['delivery_format'];
  helping_with_tags: string[];
  is_active: boolean;
  approval_status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
}

export class OfferingError extends Error {}

/** Reuses `/api/lifter/me` — the only route that already returns the caller's
 * own offerings + availability summary in one call (built for onboarding's
 * edit-prefill, but the data is the same real data this page needs). */
export async function fetchMyOfferings(
  signal?: AbortSignal,
): Promise<{ offerings: ServiceOffering[]; availabilityBlocks: AvailabilityBlock[] }> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/me`, { signal });
  if (!res.ok) throw new OfferingError(`offerings_${res.status}`);
  const body = (await res.json()) as { service_offerings: ServiceOffering[]; availability_blocks: AvailabilityBlock[] };
  return { offerings: body.service_offerings, availabilityBlocks: body.availability_blocks };
}

export async function createOffering(
  input: ServiceOfferingInput,
  signal?: AbortSignal,
): Promise<ServiceOffering> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/offerings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new OfferingError(body.error ?? `offering_create_${res.status}`);
  }
  return ((await res.json()) as { offering: ServiceOffering }).offering;
}

export async function updateOffering(
  id: string,
  input: Partial<ServiceOfferingInput>,
  signal?: AbortSignal,
): Promise<ServiceOffering> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/offerings/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new OfferingError(body.error ?? `offering_update_${res.status}`);
  }
  return ((await res.json()) as { offering: ServiceOffering }).offering;
}

export async function deleteOffering(id: string, signal?: AbortSignal): Promise<void> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/offerings/${id}`, {
    method: 'DELETE',
    signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new OfferingError(body.error ?? `offering_delete_${res.status}`);
  }
}
