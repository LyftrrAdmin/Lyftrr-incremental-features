import type { trajectoryMilestones } from '../db/schema/trajectory-milestones';

type MilestoneRow = typeof trajectoryMilestones.$inferSelect;

/**
 * Single source of truth for converting career events into rupee value.
 *
 * The exact coefficients are PENDING SIGN-OFF FROM SANTOSH (P2-BE-07 AC:
 * "Formula needs Santosh sign-off before starting"). Every rupee figure the ROI
 * endpoint reports funnels through this module, so swapping in the agreed
 * formula is a one-file change. Until then:
 *
 *   - milestone      → the AI-assigned `career_value_inr` (already market-calibrated)
 *   - session        → 0  (no per-session value source exists in the schema yet)
 *   - stage progress  → 0  (deferred; a "base value" per the W22 methodology,
 *                          which is a distinct bonus — NOT the sum of a stage's
 *                          milestone values — so it cannot be derived here)
 */

/** Rupee value credited for a completed milestone. */
export function milestoneValueInr(milestone: MilestoneRow): number {
  return Math.max(0, milestone.career_value_inr);
}

/**
 * Sum the value of every milestone in the list. Used for "potential" totals
 * (value still on the table).
 */
export function sumMilestoneValueInr(milestones: MilestoneRow[]): number {
  return milestones.reduce((sum, m) => sum + milestoneValueInr(m), 0);
}

/**
 * Statuses that count as "career value unlocked".
 * Only `done` for now — pending Santosh sign-off on whether `already_known`
 * and `not_relevant` should contribute.
 */
const RESOLVED_STATUSES = new Set(['done']);

/**
 * Total career value unlocked so far = sum of value across resolved milestones.
 * `already_known` counts because the user already holds that skill/knowledge.
 * `not_relevant` counts because it has been consciously dismissed as inapplicable.
 *
 * This is THE definition of "career value" shared by the dashboard ROI card,
 * the roadmap summary and the ROI endpoint — keep all three reading from here
 * so they never drift apart when the formula changes.
 */
export function completedMilestoneValueInr(milestones: MilestoneRow[]): number {
  return sumMilestoneValueInr(milestones.filter((m) => RESOLVED_STATUSES.has(m.status)));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Length of the "this month" / period-comparison window. */
export const ROI_PERIOD_DAYS = 30;

/**
 * Value of completed milestones whose completion timestamp (`updated_at`) falls
 * in the half-open window [from, to).
 *
 * Caveat: `updated_at` is mutable — any later edit to a completed milestone
 * moves it — so windowed figures are approximate until an append-only value
 * ledger exists. Shared by the dashboard, roadmap and ROI so "this month" is
 * the same number on every screen.
 */
export function completedValueInWindow(
  milestones: MilestoneRow[],
  from: Date,
  to: Date,
): number {
  return milestones
    .filter((m) => RESOLVED_STATUSES.has(m.status))
    .reduce((sum, m) => {
      const t = m.updated_at.getTime();
      return t >= from.getTime() && t < to.getTime()
        ? sum + milestoneValueInr(m)
        : sum;
    }, 0);
}

/** Rolling-30-day "This Month" value. */
export function thisMonthValueInr(milestones: MilestoneRow[], now: Date): number {
  const from = new Date(now.getTime() - ROI_PERIOD_DAYS * DAY_MS);
  return completedValueInWindow(milestones, from, now);
}

/** Value in the 30-day window immediately before "this month". */
export function previousMonthValueInr(
  milestones: MilestoneRow[],
  now: Date,
): number {
  const to = new Date(now.getTime() - ROI_PERIOD_DAYS * DAY_MS);
  const from = new Date(now.getTime() - 2 * ROI_PERIOD_DAYS * DAY_MS);
  return completedValueInWindow(milestones, from, to);
}

/** Length of the value-history window (P2-BE-07). */
export const ROI_HISTORY_DAYS = 90;

/**
 * Completed milestones whose completion (`updated_at`) falls in the last
 * {@link ROI_HISTORY_DAYS}, used to build the value-history timeline. Returned
 * newest first.
 *
 * Same `updated_at` caveat as the windowed helpers: completion time is mutable,
 * so a later edit to a completed milestone shifts whether it falls in-window.
 */
export function completedMilestonesInHistoryWindow(
  milestones: MilestoneRow[],
  now: Date,
): MilestoneRow[] {
  const windowStart = now.getTime() - ROI_HISTORY_DAYS * DAY_MS;
  return milestones
    .filter((m) => {
      if (!RESOLVED_STATUSES.has(m.status)) return false;
      const t = m.updated_at.getTime();
      return t >= windowStart && t <= now.getTime();
    })
    .sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime()); // newest first
}

/** Pending Santosh sign-off — no per-session value source exists yet. */
export function sessionValueInr(): number {
  return 0;
}

/** Pending Santosh sign-off — stage progression deferred. */
export function stageProgressionValueInr(): number {
  return 0;
}
