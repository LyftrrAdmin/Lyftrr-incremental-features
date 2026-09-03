import { z } from 'zod';
import { planSlugSchema } from './trajectory';

// ── 1. Trajectory progress (REAL — derived from trajectory.service) ──────────
// Folds in the W16 "My Trajectory", "Skill Progress" and "This Week's Actions"
// cards, since all three originate from a single source: getFullTrajectory().
const dashTrajectorySchema = z
  .object({
    trajectoryId: z.string(),
    pathName: z.string(), // "Product Manager → Senior PM"
    currentStageNumber: z.number().int(), // 2
    totalStages: z.number().int(), // 4
    currentStageName: z.string(), // "Data-Driven PM"
    progressPct: z.number().int().min(0).max(100), // 42
    valueUnlockedInr: z.number().int(), // 120000
    valuePotentialInr: z.number().int(), // 1600000
    nextMilestone: z
      .object({
        name: z.string(), // "SQL Advanced"
        etaLabel: z.string(), // "~2 weeks" ('' when unknown)
      })
      .nullable(),
    skillProgress: z.array(
      z.object({
        skill: z.string(),
        acquiredPct: z.number().int().min(0).max(100),
        etaLabel: z.string(),
      }),
    ),
    thisWeekActions: z.array(
      z.object({
        action: z.string(),
        stageName: z.string(),
        stageNumber: z.number().int(),
      }),
    ),
    thisWeekActionsRefreshOn: z.string(), // ISO
    // True only when the last weekly background refresh actually failed —
    // never true just because the Riser finished this week's missions early.
    thisWeekActionsCanRegenerate: z.boolean(),
  })
  .nullable(); // null until a trajectory is generated

// ── 2. Lifter recommendations (PLACEHOLDER — matching engine not built) ──────
const dashLifterRecSchema = z.object({
  lifterId: z.string(),
  name: z.string(),
  initials: z.string(), // "AK"
  headline: z.string(), // "Sr. PM, Google"
  matchPct: z.number().int().min(0).max(100),
});

// ── 3. Pulse nudge (PLACEHOLDER — content engine not built) ──────────────────
const dashPulseNudgeSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    body: z.string(),
    tags: z.array(z.string()), // ["Industry Trend", "Relevant to You"]
    blurred: z.boolean(), // discover: true — frontend renders blur + upgrade CTA
  })
  .nullable();

// ── 4. ROI summary (PARTIAL — total real; month/session splits placeholder) ──
const dashRoiSummarySchema = z
  .object({
    totalValueInr: z.number().int(), // REAL — sum of completed-milestone value
    thisMonthInr: z.number().int(), // placeholder 0 until value ledger exists
    sessionsContributionInr: z.number().int(), // placeholder 0
    milestoneContributionInr: z.number().int(), // REAL
  })
  .nullable();

// ── 5. Upcoming sessions (REAL — sessions table) ─────────────────────────────
const dashUpcomingSessionSchema = z.object({
  sessionId: z.string(),
  lifterName: z.string(),
  lifterInitials: z.string(),
  topic: z.string(),
  scheduledAt: z.string(), // ISO
  status: z.string(),
});

// ── 6. Recent activity (PLACEHOLDER — activity model not built) ──────────────
const dashActivitySchema = z.object({
  id: z.string(),
  type: z.string(), // "milestone" | "session" | "stage"
  label: z.string(),
  occurredAt: z.string(), // ISO
});

// ── Tier gates (so the frontend renders locks without a second call) ─────────
const dashGatesSchema = z.object({
  communityAccess: z.boolean(), // true only on accelerate
  lifterBooking: z.boolean(), // true only on accelerate ("browse only" otherwise)
  pulseInsightsLimit: z.number().int().nullable(), // rise: 3, discover: 0, accelerate: null (unlimited)
  // Lowest tier above the caller's current plan that unlocks Pulse insights,
  // derived from the same `plans` table gates lib/plan-features.ts enforces —
  // so this frontend copy can never drift from what's actually gated (see
  // DRIFT: dashboard/rise pages hardcoded "unlock on the Rise plan" as a
  // literal string). `null` when already unlocked, or no higher tier grants it.
  pulseInsightsUnlockTier: planSlugSchema.nullable(),
});

// ── Top-level response ───────────────────────────────────────────────────────
export const dashboardResponseSchema = z.object({
  plan: planSlugSchema,
  gates: dashGatesSchema,
  trajectoryProgress: dashTrajectorySchema,
  lifterRecs: z.array(dashLifterRecSchema),
  pulseNudge: dashPulseNudgeSchema,
  roiSummary: dashRoiSummarySchema,
  upcomingSessions: z.array(dashUpcomingSessionSchema),
  recentActivity: z.array(dashActivitySchema),
});

export type DashboardResponse = z.infer<typeof dashboardResponseSchema>;
export type DashboardGates = z.infer<typeof dashGatesSchema>;
