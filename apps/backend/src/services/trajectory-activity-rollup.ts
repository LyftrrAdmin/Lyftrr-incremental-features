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

  return {
    id: activityId,
    milestoneId: row.activity.milestone_id,
    status,
    milestoneCompletionPct: pct,
  };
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

/** Copy-on-select: persist tagged activities for a newly inserted milestone. */
export async function insertActivitiesForMilestone(
  trajectoryId: string,
  milestoneId: string,
  tagged: Array<{
    action: string;
    skillKey: string;
    proficiencyTarget?: unknown;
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
      activity_order: order,
      proficiency_target: target,
      status: 'not_started',
      source: 'catalog',
    });
    inserted += 1;
  }
  return inserted;
}
