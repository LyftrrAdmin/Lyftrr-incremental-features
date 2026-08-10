import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

// Full read/write shape for a Lifter editing their own calendar — richer than
// connect.ts's LifterAvailability (Riser-facing, read-only, minimal exception
// fields). A Lifter needs the full exception type/time-range to actually edit.
export interface AvailabilityWindowInput {
  day_of_week: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
  start_time: string;
  end_time: string;
}

export interface AvailabilityExceptionInput {
  date: string;
  type: 'blackout' | 'extra';
  start_time?: string | null;
  end_time?: string | null;
}

export interface AvailabilityWindow extends AvailabilityWindowInput {
  id: string;
}

export interface AvailabilityException extends AvailabilityExceptionInput {
  id: string;
}

export interface OpenSlot {
  date: string;
  start_utc: string;
  end_utc: string;
}

export interface LifterAvailabilityFull {
  timezone: string;
  max_sessions_per_week: number;
  windows: AvailabilityWindow[];
  exceptions: AvailabilityException[];
  open_slots: OpenSlot[];
}

export interface AvailabilityConflict {
  session_id: string;
  scheduled_at: string;
  topic: string;
}

export class AvailabilityConflictApiError extends Error {
  constructor(public conflicts: AvailabilityConflict[]) {
    super('availability_conflict');
  }
}

export async function fetchMyAvailability(
  lifterId: string,
  range: { from?: string; to?: string } = {},
  signal?: AbortSignal,
): Promise<LifterAvailabilityFull> {
  const params = new URLSearchParams();
  if (range.from) params.set('from', range.from);
  if (range.to) params.set('to', range.to);
  const qs = params.toString();
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/lifters/${encodeURIComponent(lifterId)}/availability${qs ? `?${qs}` : ''}`,
    { signal },
  );
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 404) throw new Error('not_found');
  if (!res.ok) throw new Error(`availability_${res.status}`);
  return res.json() as Promise<LifterAvailabilityFull>;
}

/** Full declarative replace. Throws AvailabilityConflictApiError (409) if the
 * new input would strand a future confirmed session outside the new availability. */
export async function saveMyAvailability(
  lifterId: string,
  input: { windows: AvailabilityWindowInput[]; exceptions: AvailabilityExceptionInput[] },
  signal?: AbortSignal,
): Promise<LifterAvailabilityFull> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/lifters/${encodeURIComponent(lifterId)}/availability`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal,
    },
  );
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('forbidden');
  if (res.status === 409) {
    const body = (await res.json().catch(() => ({}))) as { conflicts?: AvailabilityConflict[] };
    throw new AvailabilityConflictApiError(body.conflicts ?? []);
  }
  if (!res.ok) throw new Error(`availability_${res.status}`);
  return res.json() as Promise<LifterAvailabilityFull>;
}
