import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export const DAYS_OF_WEEK = [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
] as const;
export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export interface AvailabilityWindow {
  day_of_week: DayOfWeek;
  start_time: string;
  end_time: string;
}

/** Round-tripped as-is on save — this editor only manages `windows`, but the
 * backend's PUT is a full declarative replace, so any existing one-off
 * exceptions (blackout/extra dates) must be sent back unchanged or they'd be
 * silently wiped. No UI writes these today; carrying them through is what
 * keeps that true even if one gets added out-of-band later. */
export interface AvailabilityException {
  date: string;
  type: 'blackout' | 'extra';
  start_time: string | null;
  end_time: string | null;
}

export interface AvailabilityConflict {
  session_id: string;
  scheduled_at: string;
  topic: string;
}

export class AvailabilityError extends Error {
  conflicts?: AvailabilityConflict[];
  constructor(message: string, conflicts?: AvailabilityConflict[]) {
    super(message);
    this.conflicts = conflicts;
  }
}

export async function fetchAvailability(
  signal?: AbortSignal,
): Promise<{ windows: AvailabilityWindow[]; exceptions: AvailabilityException[] }> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/availability`, { signal });
  if (!res.ok) throw new AvailabilityError(`availability_${res.status}`);
  const body = (await res.json()) as { windows: AvailabilityWindow[]; exceptions: AvailabilityException[] };
  return { windows: body.windows, exceptions: body.exceptions };
}

export async function saveAvailability(
  windows: AvailabilityWindow[],
  exceptions: AvailabilityException[] = [],
  signal?: AbortSignal,
): Promise<{ windows: AvailabilityWindow[] }> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/availability`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ windows, exceptions }),
    signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; conflicts?: AvailabilityConflict[] };
    throw new AvailabilityError(body.error ?? `availability_save_${res.status}`, body.conflicts);
  }
  return (await res.json()) as { windows: AvailabilityWindow[] };
}
