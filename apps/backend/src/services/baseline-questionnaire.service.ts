import { eq } from 'drizzle-orm';
import pino from 'pino';
import { config } from '../config';
import { getDb } from '../db';
import { profiles, roleLevelSkills, userSkills } from '../db/schema';
import type { RoleResolutionMeta } from '../db/schema/profiles';
import { resolveAndPersistProfileRoles } from './role-resolution.service';
import { upsertUserSkills } from './user-skills.service';
import {
  generateAnchorsThroughQueue,
  type BarsLadder,
} from '../workers/baseline-anchor.queue';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'baseline-questionnaire' },
});

const AI_FETCH_TIMEOUT_MS = 10_000;

type ExpectedSkill = {
  skillKey: string;
  importance: 'core' | 'nice_to_have';
  label: string;
  targetProficiency: string;
};

type KnownSkill = {
  skillKey: string;
  proficiency: number;
  source: string;
};

type SessionPlanItem = {
  skillKey: string;
  skillLabel: string;
  domainTrack: string;
  targetProficiency: string;
};

type SessionPlan = {
  items: SessionPlanItem[];
  skippedCount: number;
  totalExpected: number;
  remainingCount: number;
  timeboxed: boolean;
  questionnaireComplete: boolean;
};

export type NextQuestionResult =
  | {
      status: 'question';
      skillKey: string;
      skillLabel: string;
      domainTrack: string;
      roleTitle: string | null;
      suggestedLevel: number | null;
      ladder: BarsLadder;
      totalExpected: number;
      remainingCount: number;
      // Skills already resolved (answered, pre-known, or clarified-away) as of
      // THIS call — server-derived from live user_skills, not a client-side
      // counter. The frontend uses this + 1 as the current step number so
      // progress survives a remount (refresh/back-nav) instead of resetting.
      resolvedCount: number;
    }
  | { status: 'complete' }
  | { status: 'unavailable' };

export type SubmitAnswerResult = { status: 'ok' } | { status: 'unavailable' };

/** min_proficiency (0-3) -> the AI service's target-proficiency vocabulary. */
function minProficiencyToTarget(min: number): string {
  if (min >= 3) return 'advanced';
  if (min === 2) return 'intermediate';
  return 'entry';
}

async function fetchAiJson<T>(path: string, body: unknown): Promise<T | null> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) return null;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), AI_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Api-Key': key,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({ event: 'baseline.ai.http_error', path, status: res.status });
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    log.warn({ event: 'baseline.ai.fetch_error', path, err: String(err) });
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Recomputes and returns the next baseline question for this user. No session
 * state is kept — plan-session is a pure function of (expected, known), and
 * known is read live from user_skills, so calling this again after each
 * submitAnswer() naturally advances to the next question.
 */
export async function getNextQuestion(
  userId: string,
): Promise<NextQuestionResult> {
  const db = getDb();
  let [profile] = await db
    .select({
      levelId: profiles.resolved_current_level_id,
      meta: profiles.role_resolution_meta,
      resumeSkillEstimates: profiles.resume_skill_estimates,
    })
    .from(profiles)
    .where(eq(profiles.user_id, userId))
    .limit(1);

  if (!profile?.levelId) {
    try {
      await resolveAndPersistProfileRoles(userId);
    } catch {
      return { status: 'unavailable' };
    }
    const [again] = await db
      .select({
        levelId: profiles.resolved_current_level_id,
        meta: profiles.role_resolution_meta,
        resumeSkillEstimates: profiles.resume_skill_estimates,
      })
      .from(profiles)
      .where(eq(profiles.user_id, userId))
      .limit(1);
    if (!again?.levelId) return { status: 'unavailable' };
    profile = again;
  }

  const levelId = profile.levelId;
  if (!levelId) return { status: 'unavailable' };

  const currentLeg = (profile.meta as RoleResolutionMeta | null)?.current;
  const domainTrack = currentLeg?.trackId ?? 'general';
  const roleTitle = currentLeg?.canonicalTitle ?? null;
  const resumeSkillEstimates = profile.resumeSkillEstimates ?? {};

  const expectedRows = await db
    .select({
      skillKey: roleLevelSkills.skill_key,
      importance: roleLevelSkills.importance,
      minProficiency: roleLevelSkills.min_proficiency,
    })
    .from(roleLevelSkills)
    .where(eq(roleLevelSkills.level_id, levelId));

  if (expectedRows.length === 0) return { status: 'unavailable' };

  const expectedSkills: ExpectedSkill[] = expectedRows.map((row) => ({
    skillKey: row.skillKey,
    importance: row.importance === 'nice_to_have' ? 'nice_to_have' : 'core',
    label: row.skillKey,
    targetProficiency: minProficiencyToTarget(row.minProficiency),
  }));

  // Read proficiency AND source straight from user_skills — the AI's
  // session-planner "fully known" exemption for the proficiency-0 ("Haven't
  // used it") case keys off the real source tag (e.g. baseline_questionnaire,
  // onboarding, resume). Passing a generic placeholder here instead of the
  // stored value defeats that exemption and causes the same question to be
  // re-selected indefinitely.
  const knownRows = await db
    .select({
      skillKey: userSkills.skill_key,
      proficiency: userSkills.proficiency,
      source: userSkills.source,
    })
    .from(userSkills)
    .where(eq(userSkills.user_id, userId));
  const knownSkills: KnownSkill[] = knownRows.map((row) => ({
    skillKey: row.skillKey,
    proficiency: row.proficiency,
    source: row.source,
  }));

  const planRes = await fetchAiJson<{ plan: SessionPlan }>(
    '/internal/baseline/plan-session',
    { expectedSkills, knownSkills, domainTrack },
  );
  if (!planRes) return { status: 'unavailable' };

  const { plan } = planRes;
  if (plan.questionnaireComplete) {
    return { status: 'complete' };
  }
  if (plan.items.length === 0) {
    return { status: 'unavailable' };
  }

  const next = plan.items[0];
  const ladder = await generateAnchorsThroughQueue({
    skillKey: next.skillKey,
    domainTrack: next.domainTrack,
    roleProficiencyTarget: next.targetProficiency,
  });
  if (!ladder) return { status: 'unavailable' };

  return {
    status: 'question',
    skillKey: next.skillKey,
    skillLabel: next.skillLabel,
    domainTrack: next.domainTrack,
    roleTitle,
    // Pre-select this option — the Riser accepts it with Next, or picks a
    // different one to correct it (TI-FE-01.2). Only ever a suggestion; the
    // real answer is whatever chosenAnchorLevel actually gets submitted.
    suggestedLevel: resumeSkillEstimates[next.skillKey] ?? null,
    ladder,
    totalExpected: plan.totalExpected,
    remainingCount: plan.remainingCount,
    resolvedCount: plan.skippedCount,
  };
}

/**
 * Scores an answer via the AI service and upserts the resulting proficiency
 * into user_skills — the AI does not persist, per score-answer's contract.
 */
export async function submitAnswer(
  userId: string,
  skillKey: string,
  chosenAnchorLevel: number,
): Promise<SubmitAnswerResult> {
  const res = await fetchAiJson<{
    upsert: { skillKey: string; proficiency: number; source: string };
  }>('/internal/baseline/score-answer', { skillKey, chosenAnchorLevel });
  const upsert = res?.upsert ?? {
    skillKey,
    proficiency: chosenAnchorLevel,
    source: 'baseline_questionnaire',
  };

  await upsertUserSkills(userId, [
    {
      skillKey: upsert.skillKey,
      proficiency: upsert.proficiency,
      source: upsert.source,
    },
  ]);

  return { status: 'ok' };
}
