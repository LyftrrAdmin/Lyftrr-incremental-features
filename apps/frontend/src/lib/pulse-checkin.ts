import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

// Mirrors apps/backend/src/contracts/pulse.ts's PULSE_ENERGY_OPTIONS —
// keep in sync if the backend enum ever changes.
export const PULSE_ENERGY_OPTIONS = ['Fired up', 'Steady', 'Struggling', 'Rethinking It'] as const;
export type PulseEnergy = (typeof PULSE_ENERGY_OPTIONS)[number];

export interface PulseCheckin {
  id: string;
  energy: PulseEnergy;
  lifeChange: string | null;
  blockers: string | null;
  createdAt: string;
}

export interface PulseCheckinInput {
  energy: PulseEnergy;
  lifeChange: string;
  blockers?: string;
}

export interface PulseCheckinStatus {
  checkin: PulseCheckin | null;
  isGated: boolean;
  /** Lowest tier above the caller's current plan that unlocks Pulse insights
   * — null once unlocked. Derived server-side from the same `plans` gates
   * lib/plan-features.ts enforces, so "unlock on the X plan" copy can't
   * drift from what's actually gated. */
  unlockTier: 'discover' | 'rise' | 'accelerate' | null;
}

export async function fetchLatestPulseCheckin(signal?: AbortSignal): Promise<PulseCheckinStatus> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/dashboard/pulse/check-in`, { signal });
  if (!res.ok) throw new Error('pulse_checkin_fetch_failed');
  return (await res.json()) as PulseCheckinStatus;
}

export async function submitPulseCheckin(input: PulseCheckinInput): Promise<PulseCheckin> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/dashboard/pulse/check-in`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'pulse_checkin_submit_failed');
  }
  return res.json() as Promise<PulseCheckin>;
}

/** "Monthly" check-in is due once the calendar month has rolled over since
 * the last submission — not a 30-day rolling window, to match the literal
 * "Monthly Pulse Checkin Due" label (due once per calendar month, not once
 * every 30 days). */
export function isPulseCheckinDue(latest: PulseCheckin | null, now: Date = new Date()): boolean {
  if (!latest) return true;
  const last = new Date(latest.createdAt);
  return last.getUTCFullYear() !== now.getUTCFullYear() || last.getUTCMonth() !== now.getUTCMonth();
}
