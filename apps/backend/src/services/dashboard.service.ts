import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import { getDb } from '../db';
import {
  careerTrajectories,
  sessions,
  trajectoryMilestones,
  trajectorySkills,
  trajectoryStages,
  users,
} from '../db/schema';
import { stageCompletionPct, trajectoryProgressPct } from './trajectory-stats';
import {
  completedMilestoneValueInr,
  sumMilestoneValueInr,
  thisMonthValueInr,
} from './roi-formula';
import { formatMilestoneId, formatTrajectoryId } from '../lib/trajectory-ids';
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

/** Milestone statuses that still represent outstanding work. */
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

  const [stages, milestones, skills] = await Promise.all([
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

  const progressPct = trajectoryProgressPct(
    stagePcts.map((s) => ({ milestoneCompletion: s.pct })),
  );

  // Current stage = first not-yet-complete stage, else the final stage.
  const current =
    stagePcts.find((s) => s.pct < 100) ?? stagePcts[stagePcts.length - 1];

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

  const isGated = plan === 'discover';
  const details = (rt.details_cache as Record<string, unknown> | null) ?? {};
  const skillProgress =
    (details.skillProgress as
      | { skill: string; acquiredPct: number; etaLabel: string }[]
      | undefined) ?? [];
  const thisWeekActions = rt.this_week_actions ?? [];

  // `details_cache` (AI snapshot) is never rewritten when the user marks
  // progress, so reconcile the two cached lists against the live tables that
  // the PATCH endpoints actually update. Matching is by normalised name — the
  // only link available until the worker emits stable IDs.
  const norm = (s: string) => s.trim().toLowerCase();
  const acquiredSkills = new Set(
    skills.filter((s) => s.status === 'acquired').map((s) => norm(s.skill_name)),
  );
  // normalised name → milestone, so an action can recover its milestone id (for
  // a stable row key) and completion date in one lookup. Last write wins on
  // duplicate names; this_week_actions are matched by name as that is the only
  // link available until the worker emits stable IDs.
  const milestoneByName = new Map(milestones.map((m) => [norm(m.name), m]));

  const trajectoryProgress: TrajectoryProgress = {
    trajectoryId: formatTrajectoryId(rt.id),
    pathName: rt.path_name ?? '',
    currentStageNumber: current?.stage.stage_number ?? 1,
    totalStages: stages.length,
    currentStageName: current?.stage.name ?? '',
    progressPct,
    valueUnlockedInr,
    valuePotentialInr,
    nextMilestone,
    skillProgress: isGated
      ? []
      : skillProgress.slice(0, 3).map((s) => ({
          ...s,
          acquiredPct: acquiredSkills.has(norm(s.skill)) ? 100 : s.acquiredPct,
        })),
    thisWeekActions: isGated
      ? []
      : thisWeekActions.slice(0, 3).map((a, i) => {
          const milestone = milestoneByName.get(norm(a.action));
          const completedAt =
            milestone?.status === 'done' ? milestone.updated_at : null;
          return {
            id: milestone ? formatMilestoneId(milestone.id) : `twa_${i}`,
            action: a.action,
            detailLabel: a.stageName ?? '',
            completed: completedAt != null,
            completedAt: completedAt ? completedAt.toISOString() : null,
          };
        }),
    thisWeekActionsRefreshOn:
      rt.this_week_actions_refresh_on?.toISOString() ??
      new Date().toISOString(),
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
