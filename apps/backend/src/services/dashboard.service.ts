import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import { getDb } from '../db';
import {
  careerTrajectories,
  sessions,
  trajectoryActivities,
  trajectoryMilestones,
  trajectorySkills,
  trajectoryStages,
  users,
} from '../db/schema';
import {
  expandSkillProgress,
  reconcileSkillProgress,
  resolveCurrentStageIndex,
  stageCompletionPct,
} from './trajectory-stats';
import { computeSkillActivityPctMap } from './skills-catalog.service';
import {
  completedMilestoneValueInr,
  sumMilestoneValueInr,
  thisMonthValueInr,
} from './roi-formula';
import { formatTrajectoryId } from '../lib/trajectory-ids';
import { hasFeature } from '../lib/plan-features';
import type { PlanSlug } from '../contracts/trajectory';
import type { DashboardResponse } from '../contracts/dashboard';

type TrajectoryProgress = DashboardResponse['trajectoryProgress'];
type RoiSummary = DashboardResponse['roiSummary'];
type UpcomingSession = DashboardResponse['upcomingSessions'][number];

/** Statuses that count as an "upcoming" booking on the Riser home. */
const UPCOMING_SESSION_STATUSES = [
  'ACCEPTED',
  'SCHEDULED',
  'IN_PROGRESS',
] as const;

/** Milestone statuses that still represent outstanding work. Deliberately
 * excludes 'review_pending' — all activities are checked off, nothing left
 * to actually work on, just awaiting the Review action — so the dashboard's
 * "next milestone" card correctly skips ahead to one with real work left
 * instead of pointing at one that's effectively already finished. */
const OUTSTANDING_MILESTONE_STATUSES = ['not_started', 'in_progress'] as const;

/** "Aishwarya Krishnan" → "AK"; single names → first letter only. */
function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/**
 * Trajectory progress (card 1) + ROI summary (card 4) share a single
 * trajectory/stage/milestone read, so they are derived together.
 *
 * Returns {null, null} until a trajectory has been generated. skillProgress and
 * thisWeekActions follow the same Discover gating as getFullTrajectory(): the
 * free tier sees progress %, stage and value numbers but not the weekly plan.
 */
async function loadTrajectoryCards(
  userId: string,
  plan: PlanSlug,
): Promise<{ trajectoryProgress: TrajectoryProgress; roiSummary: RoiSummary }> {
  const db = getDb();
  const empty = { trajectoryProgress: null, roiSummary: null };

  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, userId))
    .limit(1);

  if (!rt) return empty;
  if (rt.status !== 'ready' && rt.status !== 'generating') return empty;
  if (rt.status === 'generating' && !rt.selected_path_id) return empty;

  const [stages, milestones, skills, activities] = await Promise.all([
    db
      .select()
      .from(trajectoryStages)
      .where(eq(trajectoryStages.trajectory_id, rt.id))
      .orderBy(asc(trajectoryStages.stage_number)),
    db
      .select()
      .from(trajectoryMilestones)
      .where(eq(trajectoryMilestones.trajectory_id, rt.id))
      .orderBy(asc(trajectoryMilestones.milestone_order)),
    db
      .select()
      .from(trajectorySkills)
      .where(eq(trajectorySkills.trajectory_id, rt.id)),
    db
      .select()
      .from(trajectoryActivities)
      .where(eq(trajectoryActivities.trajectory_id, rt.id)),
  ]);

  if (stages.length === 0) return empty;

  const milestonesByStage = new Map<string, typeof milestones>();
  for (const m of milestones) {
    const arr = milestonesByStage.get(m.stage_id) ?? [];
    arr.push(m);
    milestonesByStage.set(m.stage_id, arr);
  }

  const stagePcts = stages.map((st) => ({
    stage: st,
    pct: stageCompletionPct(
      (milestonesByStage.get(st.id) ?? []).map((m) => ({
        status: m.status,
        completionPercent: m.completion_percent,
      })),
    ),
  }));

  // Current stage = first not-yet-complete stage, else the final stage.
  const currentStageIdx = resolveCurrentStageIndex(
    stagePcts.map((s) => ({ completionPct: s.pct })),
  );
  const current = stagePcts[currentStageIdx];

  // A genuine whole-trajectory percentage — milestones actually marked 'done'
  // over every milestone across every stage, not just the reached ones. See
  // roadmap.service.ts's buildRoadmapPayload for why this replaced the old
  // stage-gated average (same fix, same reasoning, same response field).
  const progressPct =
    milestones.length > 0
      ? Math.round((milestones.filter((m) => m.status === 'done').length / milestones.length) * 100)
      : 0;

  // Next milestone = first outstanding milestone walking stages in order.
  let nextMilestone: { name: string; etaLabel: string } | null = null;
  for (const { stage } of stagePcts) {
    const next = (milestonesByStage.get(stage.id) ?? []).find((m) =>
      (OUTSTANDING_MILESTONE_STATUSES as readonly string[]).includes(m.status),
    );
    if (next) {
      nextMilestone = { name: next.name, etaLabel: '' };
      break;
    }
  }

  const valueUnlockedInr = completedMilestoneValueInr(milestones);
  const valuePotentialInr = sumMilestoneValueInr(milestones);

  const isGated = !(await hasFeature(plan, 'trajectoryDetail'));
  const details = (rt.details_cache as Record<string, unknown> | null) ?? {};
  const skillProgress =
    (details.skillProgress as
      | { skill: string; acquiredPct: number; etaLabel: string }[]
      | undefined) ?? [];
  // Defensive filter at read time, not just at refreshThisWeekActions' write
  // time — a stored value can predate that fix, or the background refresh
  // meant to keep it current can itself be silently failing, leaving a stale
  // multi-stage blob served indefinitely. If filtering leaves nothing, show
  // none rather than leak another stage's missions.
  const currentStageNumber = current?.stage.stage_number ?? null;
  const thisWeekActions = (rt.this_week_actions ?? []).filter(
    (a) => currentStageNumber == null || a.stageNumber === currentStageNumber,
  );

  // Real, incremental progress measured from completed milestone activities
  // (see rollupMilestoneSkillProficiency) — reconcileSkillProgress prefers
  // this over the frozen AI-cached estimate. Skipped for gated plans, whose
  // skillProgress is already forced to [] below.
  const skillProficiencyPct = isGated
    ? new Map<string, number>()
    : await computeSkillActivityPctMap(
        db,
        skills,
        activities.map((a) => ({ skillKey: a.skill_key, status: a.status })),
      );

  const trajectoryProgress: TrajectoryProgress = {
    trajectoryId: formatTrajectoryId(rt.id),
    pathName: rt.path_name ?? '',
    currentStageNumber: current?.stage.stage_number ?? 1,
    totalStages: stages.length,
    currentStageName: current?.stage.name ?? '',
    progressPct,
    valueUnlockedInr,
    valuePotentialInr,
    // Gated the same way as skillProgress/thisWeekActions below — the real
    // milestone name is trajectoryDetail-gated content on stage-details
    // (UpgradePrompt("Your next milestone unlocks on the Rise plan.")), so
    // the dashboard summary must never leak it in the response for a plan
    // that can't see it there either (D136).
    nextMilestone: isGated ? null : nextMilestone,
    // `details_cache` (AI snapshot) is never rewritten when the user marks
    // progress, so reconcile it against the live trajectory_skills table that
    // the PATCH endpoints actually update.
    skillProgress: isGated
      ? []
      : reconcileSkillProgress(
          expandSkillProgress(skillProgress, skills).slice(0, 3),
          skills,
          skillProficiencyPct,
        ),
    thisWeekActions: isGated ? [] : thisWeekActions,
    thisWeekActionsRefreshOn:
      rt.this_week_actions_refresh_on?.toISOString() ??
      new Date().toISOString(),
    // The weekly background refresh failed last time it ran — let the Riser
    // manually retry instead of waiting silently until the next attempt.
    // Never true just because they finished early; that's not a failure.
    thisWeekActionsCanRegenerate: !isGated && !!rt.this_week_actions_refresh_failed_at,
  };

  const roiSummary: RoiSummary = {
    totalValueInr: valueUnlockedInr,
    thisMonthInr: thisMonthValueInr(milestones, new Date()),
    sessionsContributionInr: 0, // placeholder — no per-session value source yet
    milestoneContributionInr: valueUnlockedInr,
  };

  return { trajectoryProgress, roiSummary };
}

/** Upcoming sessions (card 5) — scheduled, future bookings for this Riser. */
async function loadUpcomingSessions(
  userId: string,
): Promise<UpcomingSession[]> {
  const db = getDb();
  const rows = await db
    .select({
      sessionId: sessions.id,
      topic: sessions.topic,
      scheduledAt: sessions.scheduled_at,
      status: sessions.status,
      lifterName: users.name,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.lifter_id))
    .where(
      and(
        eq(sessions.riser_id, userId),
        inArray(sessions.status, [...UPCOMING_SESSION_STATUSES]),
        gte(sessions.scheduled_at, new Date()),
      ),
    )
    .orderBy(asc(sessions.scheduled_at))
    .limit(5);

  return rows.map((r) => ({
    sessionId: r.sessionId,
    lifterName: r.lifterName,
    lifterInitials: initialsFromName(r.lifterName),
    topic: r.topic,
    scheduledAt: r.scheduledAt?.toISOString() ?? '',
    status: r.status,
  }));
}

export type DashboardData = {
  trajectoryProgress: TrajectoryProgress;
  roiSummary: RoiSummary;
  upcomingSessions: UpcomingSession[];
};

/**
 * Aggregates the real, data-backed dashboard cards in parallel:
 *   1. trajectory progress, 4. ROI summary  → loadTrajectoryCards()
 *   5. upcoming sessions                     → loadUpcomingSessions()
 *
 * Cards 2 (Lifter recs), 3 (Pulse nudge) and 6 (recent activity) have no
 * backing engine yet and are supplied as placeholders by the route.
 */
export async function getDashboardData(
  userId: string,
  plan: PlanSlug,
): Promise<DashboardData> {
  const [trajectoryCards, upcomingSessions] = await Promise.all([
    loadTrajectoryCards(userId, plan),
    loadUpcomingSessions(userId),
  ]);

  return {
    trajectoryProgress: trajectoryCards.trajectoryProgress,
    roiSummary: trajectoryCards.roiSummary,
    upcomingSessions,
  };
}
