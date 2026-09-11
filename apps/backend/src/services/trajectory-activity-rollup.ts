import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from '../db';
import {
  careerTrajectories,
  skills,
  trajectoryActivities,
  trajectoryMilestones,
} from '../db/schema';
import { upsertUserSkillsMax } from './user-skills.service';

export type ActivityStatus = 'not_started' | 'in_progress' | 'done';

const PROFICIENCY_TARGET_INT: Record<string, number> = {
  entry: 1,
  intermediate: 2,
  advanced: 3,
  '1': 1,
  '2': 2,
  '3': 3,
};

export function proficiencyTargetToInt(raw: unknown): number {
  const key = String(raw ?? 'intermediate')
    .trim()
    .toLowerCase();
  return PROFICIENCY_TARGET_INT[key] ?? 2;
}

/**
 * When all activities for a skill under a milestone are done, commit
 * max(current, target) to user_skills with source='milestone'.
 */
export async function rollupMilestoneSkillProficiency(
  userId: string,
  milestoneId: string,
  skillKey?: string,
): Promise<void> {
  const db = getDb();
  const rows = await db
    .select({
      skillKey: trajectoryActivities.skill_key,
      status: trajectoryActivities.status,
      proficiencyTarget: trajectoryActivities.proficiency_target,
    })
    .from(trajectoryActivities)
    .where(eq(trajectoryActivities.milestone_id, milestoneId));

  if (rows.length === 0) return;

  const bySkill = new Map<string, { allDone: boolean; target: number }>();
  for (const row of rows) {
    if (skillKey && row.skillKey !== skillKey) continue;
    const cur = bySkill.get(row.skillKey) ?? {
      allDone: true,
      target: row.proficiencyTarget,
    };
    cur.allDone = cur.allDone && row.status === 'done';
    cur.target = Math.max(cur.target, row.proficiencyTarget);
    bySkill.set(row.skillKey, cur);
  }

  const commits: Array<{
    skillKey: string;
    proficiency: number;
    source: string;
  }> = [];
  for (const [key, info] of bySkill) {
    if (!info.allDone) continue;
    commits.push({
      skillKey: key,
      proficiency: Math.max(1, Math.min(3, info.target)),
      source: 'milestone',
    });
  }
  if (commits.length === 0) return;
  await upsertUserSkillsMax(userId, commits);
}

/** Mark every activity under a milestone done, then roll up skills. */
export async function completeMilestoneActivitiesAndRollup(
  userId: string,
  milestoneId: string,
): Promise<void> {
  const db = getDb();
  await db
    .update(trajectoryActivities)
    .set({ status: 'done', updated_at: new Date() })
    .where(eq(trajectoryActivities.milestone_id, milestoneId));
  await rollupMilestoneSkillProficiency(userId, milestoneId);
}

/**
 * Completion percent from activities when present; otherwise leave caller default.
 * Returns null when the milestone has no activities.
 */
export async function milestoneCompletionFromActivities(
  milestoneId: string,
): Promise<number | null> {
  const db = getDb();
  const rows = await db
    .select({ status: trajectoryActivities.status })
    .from(trajectoryActivities)
    .where(eq(trajectoryActivities.milestone_id, milestoneId));
  if (rows.length === 0) return null;
  const done = rows.filter((r) => r.status === 'done').length;
  return Math.round((done / rows.length) * 100);
}

export async function patchActivityStatus(
  userId: string,
  activityId: string,
  status: ActivityStatus,
): Promise<{
  id: string;
  milestoneId: string;
  status: ActivityStatus;
  milestoneCompletionPct: number | null;
}> {
  const db = getDb();
  const [row] = await db
    .select({
      activity: trajectoryActivities,
      trajUserId: careerTrajectories.user_id,
    })
    .from(trajectoryActivities)
    .innerJoin(
      careerTrajectories,
      eq(trajectoryActivities.trajectory_id, careerTrajectories.id),
    )
    .where(
      and(
        eq(trajectoryActivities.id, activityId),
        eq(careerTrajectories.user_id, userId),
      ),
    )
    .limit(1);

  if (!row) throw new Error('not_found');

  await db
    .update(trajectoryActivities)
    .set({ status, updated_at: new Date() })
    .where(eq(trajectoryActivities.id, activityId));

  if (status === 'done') {
    await rollupMilestoneSkillProficiency(
      userId,
      row.activity.milestone_id,
      row.activity.skill_key,
    );
  }

  const pct = await milestoneCompletionFromActivities(
    row.activity.milestone_id,
  );
  if (pct !== null) {
    const [milestoneRow] = await db
      .select({ status: trajectoryMilestones.status })
      .from(trajectoryMilestones)
      .where(eq(trajectoryMilestones.id, row.activity.milestone_id))
      .limit(1);

    // Checking off every activity only means the milestone is ready for
    // review — it must never auto-complete the milestone. Only the explicit
    // review-completion endpoint (PATCH /milestones/:id, driven by the
    // Review modal with evidence/skill ratings) may set status to 'done',
    // and once that review has happened, activity toggles must not undo it.
    const msStatus =
      milestoneRow?.status === 'done'
        ? 'done'
        : pct >= 100
          ? 'review_pending'
          : pct > 0
            ? 'in_progress'
            : 'not_started';
    await db
      .update(trajectoryMilestones)
      .set({
        completion_percent: pct,
        status: msStatus,
        updated_at: new Date(),
      })
      .where(eq(trajectoryMilestones.id, row.activity.milestone_id));
  }

  // One event per transition, enough to compute every online metric the spec
  // asks for (tick rate per stage, milestones stuck at 0%, median step size,
  // review_pending reached via activities) without a schema change.
  //
  // `totalRows` and `stepPct` are the point: the whole reason this work
  // exists is that two rows per milestone made every step 50%. If stepPct
  // stops shrinking after rollout, the row count has collapsed somewhere.
  //
  // Carries ids and counts only — no row text, no action text, no PII.
  const totalRows = pct === null ? 0 : await countActivitiesForMilestone(
    row.activity.milestone_id,
  );
  console.info(
    '[trajectory-activities] transition:',
    JSON.stringify({
      event: 'trajectory.activity.transition',
      milestoneId: row.activity.milestone_id,
      activityOrder: row.activity.activity_order,
      status,
      totalRows,
      completionPct: pct,
      stepPct: totalRows > 0 ? Math.round((1 / totalRows) * 100) : null,
    }),
  );

  return {
    id: activityId,
    milestoneId: row.activity.milestone_id,
    status,
    milestoneCompletionPct: pct,
  };
}

/** How many activity rows a milestone has. Drives the step-size metric. */
export async function countActivitiesForMilestone(
  milestoneId: string,
): Promise<number> {
  const db = getDb();
  const rows = await db
    .select({ id: trajectoryActivities.id })
    .from(trajectoryActivities)
    .where(eq(trajectoryActivities.milestone_id, milestoneId));
  return rows.length;
}

/** Filter skill keys that exist in the skills catalog (FK-safe insert). */
export async function filterKnownSkillKeys(
  skillKeys: string[],
): Promise<Set<string>> {
  if (skillKeys.length === 0) return new Set();
  const db = getDb();
  const unique = [...new Set(skillKeys.map((k) => k.trim()).filter(Boolean))];
  if (unique.length === 0) return new Set();
  const rows = await db
    .select({ key: skills.key })
    .from(skills)
    .where(inArray(skills.key, unique));
  return new Set(rows.map((r) => r.key));
}

export const MAX_ACTION_DETAILS = 4;
export const ACTION_DETAIL_MAX_LEN = 120;
export const ACTION_GAIN_MAX_LEN = 200;

/**
 * Normalise the AI service's detail lines to a plain `string[]`.
 *
 * The AI service serialises its Pydantic `ActionDetail` as `[{ text }]`, but a
 * bare `string[]` is accepted so a hand-written payload or an older arm of the
 * pipeline still works. Capped at {@link MAX_ACTION_DETAILS} entries of
 * {@link ACTION_DETAIL_MAX_LEN} characters, matching migration 0074 and the
 * content rules the AI service validates against.
 */
export function coerceActionDetails(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const text =
      typeof item === 'string'
        ? item
        : typeof (item as { text?: unknown })?.text === 'string'
          ? (item as { text: string }).text
          : '';
    const trimmed = text.trim().slice(0, ACTION_DETAIL_MAX_LEN);
    if (trimmed) out.push(trimmed);
    if (out.length === MAX_ACTION_DETAILS) break;
  }
  return out;
}

/** Normalise the one-line payoff. Empty or non-string becomes null. */
export function coerceActionGain(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, ACTION_GAIN_MAX_LEN);
  return trimmed || null;
}

/** Copy-on-select: persist tagged activities for a newly inserted milestone. */
export async function insertActivitiesForMilestone(
  trajectoryId: string,
  milestoneId: string,
  tagged: Array<{
    action: string;
    skillKey: string;
    proficiencyTarget?: unknown;
    details?: unknown;
    gain?: unknown;
  }>,
  skillTargets: Map<string, number>,
): Promise<number> {
  if (!tagged.length) return 0;
  const known = await filterKnownSkillKeys(tagged.map((t) => t.skillKey));
  const db = getDb();
  let order = 0;
  let inserted = 0;
  for (const item of tagged) {
    const key = item.skillKey.trim();
    const action = item.action.trim().slice(0, 500);
    if (!key || !action || !known.has(key)) continue;
    order += 1;
    const target =
      skillTargets.get(key) ?? proficiencyTargetToInt(item.proficiencyTarget);
    await db.insert(trajectoryActivities).values({
      milestone_id: milestoneId,
      trajectory_id: trajectoryId,
      skill_key: key,
      action,
      // Detail lines are NOT activities: they are never inserted as rows and
      // never enter milestoneCompletionFromActivities.
      details: coerceActionDetails(item.details),
      gain: coerceActionGain(item.gain),
      activity_order: order,
      proficiency_target: target,
      status: 'not_started',
      source: 'catalog',
    });
    inserted += 1;
  }
  // A row whose skill_key is absent from the `skills` table is dropped above,
  // silently. That is the last of the three places a milestone's row count can
  // collapse, and a collapsed count is exactly the defect this work exists to
  // fix — so say so rather than leaving it to be inferred from a progress bar
  // that jumps 50% at a time. No row text, no PII.
  if (inserted < tagged.length) {
    console.warn(
      '[trajectory-activities] rows dropped for unknown skill_key:',
      JSON.stringify({ milestoneId, tagged: tagged.length, inserted }),
    );
  }
  return inserted;
}
