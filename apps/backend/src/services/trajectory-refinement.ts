import type { PlanSlug, RefinementStatus } from '../contracts/trajectory';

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
  // Pre-computed by the caller via lib/plan-features.ts's getRefinementLimit()/
  // getRefinementCooldownDays() — same "pure builder, no DB/cache reach-in"
  // pattern as roi.service.ts/roadmap.service.ts's isGated. Previously
  // hardcoded RISE_TOTAL=5/COOLDOWN_DAYS=7/999-as-"unlimited" in this file.
  refinementLimit: number | null; // null = unlimited (Accelerate)
  cooldownDays: number;
}): RefinementStatus {
  const now = input.now ?? new Date();
  if (input.refinementLimit === 0) {
    return {
      canRefine: false,
      refinementsRemaining: 0,
      refinementsTotal: 0,
      cooldownDays: input.cooldownDays,
      nextRefineAt: null,
      isFirstRefinement: input.isFirstRefinement,
    };
  }
  if (input.refinementLimit === null) {
    // "Unlimited" as a large number, not `null` — the RefinementStatus
    // contract and 3 frontend call sites (refine pages, edit-roadmap's
    // "X/Y remaining" display) all type this as a plain `number` today;
    // changing to null=unlimited (the convention everywhere else in this
    // fix) would need a matching frontend change this pass didn't scope in.
    // Lower-risk to defer in PROD specifically: PROD's Razorpay account has
    // no Accelerate plan today (DRIFT-066), so no PROD user can reach
    // plan='accelerate' and this path is dormant there — but it's a
    // per-environment fact, not universal (e.g. a dev/staging Razorpay
    // account with a real Accelerate plan WOULD exercise this). Revisit
    // together with the frontend change either way.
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
  const remaining = Math.max(0, input.refinementLimit - used);
  let canRefine = remaining > 0;
  let nextRefineAt: string | null = null;

  if (!input.isFirstRefinement && input.lastRefinedAt) {
    const nextMs = nextCooldownDateMs(input.lastRefinedAt, input.cooldownDays);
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
    refinementsTotal: input.refinementLimit,
    cooldownDays: input.cooldownDays,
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
