import { asc, eq } from 'drizzle-orm';
import { getDb } from '../db';
import {
  careerTrajectories,
  trajectoryMilestones,
  trajectorySkills,
  trajectoryStages,
} from '../db/schema';
import type { PlanSlug } from '../contracts/trajectory';
import { planSlugSchema } from '../contracts/trajectory';
import { hasFeature } from '../lib/plan-features';
import type { RoadmapResponse } from '../contracts/roadmap';
import {
  resolveCurrentStageIndex,
  stageCompletionPct,
} from './trajectory-stats';
import {
  completedMilestoneValueInr,
  milestoneValueInr,
  thisMonthValueInr,
} from './roi-formula';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';

type TrajectoryRow = typeof careerTrajectories.$inferSelect;
type StageRow = typeof trajectoryStages.$inferSelect;
type MilestoneRow = typeof trajectoryMilestones.$inferSelect;
type SkillRow = typeof trajectorySkills.$inferSelect;

const emptySkillGaps = { have: [] as { name: string }[], need: [] as { name: string }[] };

function formatMilestoneId(uuid: string): string {
  return `ms_${uuid.replace(/-/g, '')}`;
}

type StageWithMeta = {
  stage: StageRow;
  pct: number;
  status: 'completed' | 'active' | 'pending';
};

/** Derive sequential stage statuses from per-stage completion percentages. */
export function deriveStageStatuses(
  stagePcts: { stage: StageRow; pct: number }[],
): StageWithMeta[] {
  let activeAssigned = false;
  return stagePcts.map(({ stage, pct }) => {
    let status: StageWithMeta['status'];
    if (pct >= 100) {
      status = 'completed';
    } else if (!activeAssigned) {
      status = 'active';
      activeAssigned = true;
    } else {
      status = 'pending';
    }
    return { stage, pct, status };
  });
}

function mapStageMilestones(rows: MilestoneRow[]) {
  return [...rows]
    .sort((a, b) => a.milestone_order - b.milestone_order)
    .map((m) => ({
      id: formatMilestoneId(m.id),
      name: m.name,
      completionCriteria: m.description ?? '',
      status: m.status,
      completionPercent: m.completion_percent,
      careerValueInr: milestoneValueInr(m),
      completedAt: m.status === 'done' ? m.updated_at.toISOString() : null,
    }));
}

/** Per-stage trajectory skills: acquired → have, pending → need. */
export function mapStageSkillGaps(rows: SkillRow[]) {
  const have: { name: string }[] = [];
  const need: { name: string }[] = [];
  const sorted = [...rows].sort(
    (a, b) => a.created_at.getTime() - b.created_at.getTime(),
  );
  for (const s of sorted) {
    const entry = { name: s.skill_name };
    if (s.status === 'acquired') have.push(entry);
    else need.push(entry);
  }
  return { have, need };
}

/** Pure builder — exported for unit tests. */
export function buildRoadmapPayload(input: {
  trajectory: TrajectoryRow;
  stages: StageRow[];
  milestones: MilestoneRow[];
  skills: SkillRow[];
  plan: PlanSlug;
  now?: Date; // injectable for deterministic tests; defaults to wall-clock
  // Pre-computed by the caller via lib/plan-features.ts's hasFeature() — see
  // roi.service.ts's identical comment for why this stays an explicit input
  // rather than an internal `plan === 'discover'` derivation.
  isGated: boolean;
}): RoadmapResponse {
  const { trajectory, stages, milestones, skills, plan, isGated } = input;
  const now = input.now ?? new Date();

  const milestonesByStage = new Map<string, MilestoneRow[]>();
  for (const m of milestones) {
    const arr = milestonesByStage.get(m.stage_id) ?? [];
    arr.push(m);
    milestonesByStage.set(m.stage_id, arr);
  }

  const skillsByStage = new Map<string, SkillRow[]>();
  for (const s of skills) {
    const arr = skillsByStage.get(s.stage_id) ?? [];
    arr.push(s);
    skillsByStage.set(s.stage_id, arr);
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

  const stageEntries = deriveStageStatuses(stagePcts);
  const currentStageIdx = resolveCurrentStageIndex(
    stagePcts.map((s) => ({ completionPct: s.pct })),
  );
  const current = stagePcts[currentStageIdx]!;

  const milestonesComplete = milestones.filter((m) => m.status === 'done').length;
  const totalValueUnlockedInr = completedMilestoneValueInr(milestones);
  // A genuine whole-trajectory percentage — milestones actually marked 'done'
  // over every milestone across every stage, not just the reached ones.
  // Previously this averaged only stages up to the current one (D117's
  // defensive gate against a future stage's bad data inflating the number),
  // which meant the "overall progress" headline was really just "progress
  // within the current stage" until the Riser advanced past it. Safe to
  // switch: this only counts status === 'done' (never a raw completionPercent
  // or the removed review_pending auto-promotion), so an untouched future
  // milestone can only dilute this percentage, never inflate it.
  const progressPct =
    milestones.length > 0
      ? Math.round((milestonesComplete / milestones.length) * 100)
      : 0;

  const roadmapStages: RoadmapResponse['stages'] = stageEntries.map(
    ({ stage, pct, status }) => ({
      id: stage.id,
      number: stage.stage_number,
      name: stage.name,
      timelineLabel: stage.timeline_label,
      status,
      stageCompletionPct: pct,
      milestones: isGated
        ? []
        : mapStageMilestones(milestonesByStage.get(stage.id) ?? []),
      skillGaps: isGated
        ? emptySkillGaps
        : mapStageSkillGaps(skillsByStage.get(stage.id) ?? []),
      blockers: isGated ? [] : stage.blockers ?? [],
    }),
  );

  return {
    pathName: trajectory.path_name ?? '',
    generatedAt: trajectory.generated_at?.toISOString() ?? null,
    isGated,
    summary: {
      totalValueUnlockedInr,
      thisMonthInr: thisMonthValueInr(milestones, now),
      milestonesComplete,
      milestonesTotal: milestones.length,
      currentStageNumber: current.stage.stage_number,
      currentStageName: current.stage.name,
      progressPct,
      // Real per-user timeline of the next incomplete stage (`current` is the
      // first stage not yet at 100%), instead of a hardcoded blank.
      timeToNextStageLabel: current.stage.timeline_label,
    },
    stages: roadmapStages,
  };
}

export async function getRoadmap(
  ctx: TrajectoryAuthContext,
): Promise<RoadmapResponse | null> {
  const db = getDb();
  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';

  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, ctx.userId))
    .limit(1);

  if (!rt) return null;
  if (rt.status !== 'ready' && rt.status !== 'generating') return null;
  if (rt.status === 'generating' && !rt.selected_path_id) return null;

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

  if (stages.length === 0) return null;

  return buildRoadmapPayload({
    trajectory: rt, stages, milestones, skills, plan,
    isGated: !(await hasFeature(plan, 'roadmapDetail')),
  });
}
