import type { PlanSlug, RefinementStatus } from '../contracts/trajectory';

const RISE_TOTAL = 5;
const COOLDOWN_DAYS = 7;

/** Count refinements in current UTC calendar month. */
export function refinementsThisMonthCount(
  refinementTimestampsUtc: Date[],
  now: Date = new Date(),
): number {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const start = Date.UTC(y, m, 1);
  const end = Date.UTC(y, m + 1, 1);
  return refinementTimestampsUtc.filter((d) => {
    const t = d.getTime();
    return t >= start && t < end;
  }).length;
}

export function nextCooldownDateMs(
  lastRefinedAt: Date,
  cooldownDays: number,
): number {
  return lastRefinedAt.getTime() + cooldownDays * 24 * 60 * 60 * 1000;
}

export function buildRefinementStatus(input: {
  plan: PlanSlug;
  isFirstRefinement: boolean;
  lastRefinedAt: Date | null;
  refinementLogDates: Date[];
  now?: Date;
}): RefinementStatus {
  const now = input.now ?? new Date();
  if (input.plan === 'discover') {
    return {
      canRefine: false,
      refinementsRemaining: 0,
      refinementsTotal: 0,
      cooldownDays: COOLDOWN_DAYS,
      nextRefineAt: null,
      isFirstRefinement: input.isFirstRefinement,
    };
  }
  if (input.plan === 'accelerate') {
    return {
      canRefine: true,
      refinementsRemaining: 999,
      refinementsTotal: 999,
      cooldownDays: 0,
      nextRefineAt: null,
      isFirstRefinement: input.isFirstRefinement,
    };
  }

  const used = refinementsThisMonthCount(input.refinementLogDates, now);
  const remaining = Math.max(0, RISE_TOTAL - used);
  let canRefine = remaining > 0;
  let nextRefineAt: string | null = null;

  if (!input.isFirstRefinement && input.lastRefinedAt) {
    const nextMs = nextCooldownDateMs(input.lastRefinedAt, COOLDOWN_DAYS);
    if (now.getTime() < nextMs) {
      canRefine = false;
      nextRefineAt = new Date(nextMs).toISOString();
    }
  }

  if (remaining === 0) {
    canRefine = false;
  }

  return {
    canRefine,
    refinementsRemaining: remaining,
    refinementsTotal: RISE_TOTAL,
    cooldownDays: COOLDOWN_DAYS,
    nextRefineAt,
    isFirstRefinement: input.isFirstRefinement,
  };
}

export class CooldownActiveError extends Error {
  readonly nextRefineAt: string;
  constructor(nextRefineAt: string) {
    super('COOLDOWN_ACTIVE');
    this.name = 'CooldownActiveError';
    this.nextRefineAt = nextRefineAt;
  }
}

/** Discover tier cannot call ``POST /api/trajectory/refine`` (non-reset). */
export class PlanCannotRefineError extends Error {
  constructor() {
    super('PLAN_CANNOT_REFINE');
    this.name = 'PlanCannotRefineError';
  }
}

/** ``resetToOriginal`` but ``previous_snapshot`` is missing. */
export class NoRefinementSnapshotError extends Error {
  constructor() {
    super('no_refinement_snapshot');
    this.name = 'NoRefinementSnapshotError';
  }
}

/** No selected path or trajectory not ready for refinement. */
export class TrajectoryNotReadyForRefineError extends Error {
  constructor() {
    super('trajectory_not_ready_for_refine');
    this.name = 'TrajectoryNotReadyForRefineError';
  }
}

/** `POST /api/trajectory/refine/commit` — no preview row with that id for this caller. */
export class PreviewNotFoundError extends Error {
  constructor() {
    super('preview_not_found');
    this.name = 'PreviewNotFoundError';
  }
}

/** `POST /api/trajectory/refine/commit` — preview's TTL has passed; the caller must
 * generate a fresh preview rather than commit something possibly stale. */
export class PreviewExpiredError extends Error {
  constructor() {
    super('preview_expired');
    this.name = 'PreviewExpiredError';
  }
}

export function assertCanRefine(status: RefinementStatus): void {
  if (!status.canRefine) {
    throw new CooldownActiveError(
      status.nextRefineAt ?? new Date().toISOString(),
    );
  }
}
