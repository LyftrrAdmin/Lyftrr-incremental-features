import { eq, inArray } from 'drizzle-orm';
import pino from 'pino';
import { config } from '../config';
import { getDb } from '../db';
import {
  profiles,
  roleLevelSkills,
  roleTracks,
  userSkills,
} from '../db/schema';
import type { RoleResolutionMeta } from '../db/schema/profiles';
import { resolveAndPersistProfileRoles } from './role-resolution.service';
import {
  classifyRelatedness,
  type MovementType,
  type Relatedness,
} from './relatedness';
import {
  composePool,
  type ExpectationRow,
  type PooledSkill,
  type QuestionOrigin,
} from './question-pool';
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
  /** Which role leg this expectation came from. Carried through the planner. */
  origin: QuestionOrigin;
};

/**
 * The point past which a pool counts as bigger than one sitting.
 *
 * A career switch can put every target-role skill in the pool at once. Measured
 * pool sizes are 3–5 for a single curated level and 6–9 for a curated same-track
 * union, so this binds only on the rich unions and on synthesized-to-synthesized
 * moves — which are exactly the sessions that would otherwise be abandoned
 * rather than completed.
 *
 * Passed to the planner as `max_skills`, where it sets `remaining_count` and
 * `timeboxed`. It does **not** limit how many questions get asked; see the
 * comment at the plan-session call.
 */
const BASELINE_MAX_SKILLS_PER_SESSION = 8;

/** Where the question pool came from. Reported so tier 3/4 is visible. */
type PoolSource = 'target' | 'current_fallback';

/** Why the target pool was unavailable. Tier 3 and tier 4 have different fixes. */
type PoolFallbackReason = 'no_expectation_rows' | 'no_target_level';

/** `profiles.movement_type` is a pg enum; narrow it for the classifier. */
function normalizeMovementType(value: string | null): MovementType | null {
  return value === 'grow_in_track' ||
    value === 'switch_careers' ||
    value === 'exploring'
    ? value
    : null;
}

/**
 * One structured line per planned question.
 *
 * Reason and ids only — never a role title, never a `function`. These are
 * aggregate signals: the case mix drives both cost and difficulty, so a 20 pp
 * week-over-week shift in `relatedness` is worth an alert.
 */
function logPlanned(
  userId: string,
  fields: {
    relatedness: Relatedness;
    poolSource: PoolSource;
    poolSize: number;
    origin: QuestionOrigin | null;
    capped: boolean;
  },
): void {
  log.info({ event: 'baseline.next.planned', userId, ...fields });
}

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
      /**
       * True when the level behind this questionnaire was LLM-synthesized
       * rather than curated, so the client can say so. A boolean rather than
       * the resolution method itself: the client has no other use for the
       * method string, and leaking it would invite branching on it.
       */
      roleMapDraft: boolean;
      suggestedLevel: number | null;
      ladder: BarsLadder;
      totalExpected: number;
      remainingCount: number;
      // Skills already resolved (answered, pre-known, or clarified-away) as of
      // THIS call — server-derived from live user_skills, not a client-side
      // counter. The frontend uses this + 1 as the current step number so
      // progress survives a remount (refresh/back-nav) instead of resetting.
      resolvedCount: number;
      // The four below are present only when TARGET_ROLE_READINESS_ENABLED is
      // on. Optional rather than nullable so that with the flag off the
      // serialized response has no trace of the feature at all, which is the
      // property A7 checks.
      /** Why this question is being asked, for the client's explanation copy. */
      origin?: QuestionOrigin;
      /** Drives the framing copy: growth within a track reads differently to a switch. */
      relatedness?: Relatedness;
      /** `current_fallback` means tier 3/4 — a working current-role check, not a failure. */
      poolSource?: PoolSource;
      /** The target role's canonical title. `roleTitle` remains the CURRENT role. */
      targetRoleTitle?: string | null;
      /**
       * True when the pool holds more skills than one sitting should cover.
       * Advisory: this service cannot know how many questions the Riser has
       * answered in *this* sitting, so the client decides when to offer a pause.
       */
      moreThanOneSitting?: boolean;
    }
  /** Nothing left to ask. Must keep meaning exactly that. */
  | { status: 'complete' }
  | { status: 'unavailable'; reason: UnavailableReason };

/**
 * Why a skill check could not be produced. Additive on the wire: clients must
 * treat an unrecognised value as the generic case.
 */
export type UnavailableReason =
  | 'unresolved_role'
  | 'no_expected_skills'
  | 'ai_unavailable'
  | 'empty_plan'
  | 'anchor_timeout';

export type SubmitAnswerResult =
  | { status: 'ok' }
  | { status: 'unavailable'; reason: UnavailableReason };

/**
 * Single exit for every unavailable branch: emits one structured counter line
 * and returns the typed result. Deliberately carries no role title or other
 * free-text profile field — reason and ids only.
 */
function unavailable(
  reason: UnavailableReason,
  ctx: { userId: string; levelId?: string | null },
): { status: 'unavailable'; reason: UnavailableReason } {
  log.warn({
    event: 'baseline.next.unavailable',
    reason,
    userId: ctx.userId,
    levelId: ctx.levelId ?? null,
  });
  return { status: 'unavailable', reason };
}

/** The resolution method the AI service stamps on a synthesized level. */
const SYNTHESIZED_METHOD = 'llm_synthesized';

/** Track-id prefix the AI service gives every synthetic track. */
const SYNTHETIC_TRACK_PREFIX = 'synth_';

/**
 * Track id -> BARS anchor domain track.
 *
 * Strips the `synth_` prefix so every synthetic role in a function shares one
 * anchor cache key `(skill_key, domain_track, taxonomy_version)` instead of
 * regenerating `communication` once per synthetic track. Curated ids pass
 * through untouched — if a curated track ever starts with `synth_`, rename the
 * track, not this helper.
 */
export function domainTrackFromTrackId(
  trackId: string | null | undefined,
): string {
  if (!trackId) return 'general';
  if (!trackId.startsWith(SYNTHETIC_TRACK_PREFIX)) return trackId;
  return trackId.slice(SYNTHETIC_TRACK_PREFIX.length) || 'general';
}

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
      questionnaireTargetLevelId: profiles.questionnaire_target_level_id,
      targetRole: profiles.target_role,
      movementType: profiles.movement_type,
      meta: profiles.role_resolution_meta,
      resumeSkillEstimates: profiles.resume_skill_estimates,
    })
    .from(profiles)
    .where(eq(profiles.user_id, userId))
    .limit(1);

  // Re-resolve when the current level is missing (today's behaviour), and also
  // when the feature is on and this profile has a target role but no
  // questionnaire target yet.
  //
  // That second condition is the backfill, and without it the feature is a
  // silent no-op for most users. A Riser whose target resolves against the
  // curated taxonomy keeps a fresh `target` leg, so
  // shouldReusePersistedRoleResolution reuses forever and no AI call is ever
  // made from anywhere else — their `questionnaire_target_level_id` would stay
  // null and their questions would keep coming from their current role while
  // the flag claimed otherwise.
  //
  // It fires at most once per profile per input hash: the resolve persists the
  // leg, and the freshness check then reuses it. It does not retry per question
  // for a profile whose target genuinely cannot be resolved, because the retry
  // is gated on the meta leg being absent, and a resolve that produced nothing
  // leaves it absent — so the guard is `wantsBackfill` being computed once, per
  // call, from persisted state rather than from the attempt's outcome.
  const wantsBackfill =
    config.TARGET_ROLE_READINESS_ENABLED &&
    Boolean(profile?.targetRole?.trim()) &&
    !profile?.questionnaireTargetLevelId &&
    !(profile?.meta as RoleResolutionMeta | null)?.questionnaireTarget;

  if (!profile?.levelId || wantsBackfill) {
    const hadLevel = Boolean(profile?.levelId);
    try {
      await resolveAndPersistProfileRoles(userId);
    } catch {
      // A backfill failure must not cost the Riser their questionnaire: they
      // already have a current level, so fall through to the current-role pool
      // rather than showing the unresolved-role card.
      if (!hadLevel) return unavailable('unresolved_role', { userId });
    }
    const [again] = await db
      .select({
        levelId: profiles.resolved_current_level_id,
        questionnaireTargetLevelId: profiles.questionnaire_target_level_id,
        targetRole: profiles.target_role,
        movementType: profiles.movement_type,
        meta: profiles.role_resolution_meta,
        resumeSkillEstimates: profiles.resume_skill_estimates,
      })
      .from(profiles)
      .where(eq(profiles.user_id, userId))
      .limit(1);
    if (!again?.levelId) {
      if (!hadLevel) return unavailable('unresolved_role', { userId });
    } else {
      profile = again;
      if (wantsBackfill) {
        log.info({
          event: 'baseline.next.target_backfill',
          userId,
          acquired: Boolean(again.questionnaireTargetLevelId),
        });
      }
    }
  }

  const levelId = profile.levelId;
  if (!levelId) return unavailable('unresolved_role', { userId });

  const meta = profile.meta as RoleResolutionMeta | null;
  const currentLeg = meta?.current;
  const targetLeg = meta?.questionnaireTarget;
  const roleTitle = currentLeg?.canonicalTitle ?? null;
  const roleMapDraft = currentLeg?.method === SYNTHESIZED_METHOD;
  const resumeSkillEstimates = profile.resumeSkillEstimates ?? {};

  /**
   * `function` for both legs, in one query.
   *
   * Not by widening ResolvedLevelDTO or RoleResolutionLegMeta:
   * role_resolution_meta is reused whenever the input hash matches, so a widened
   * leg type would still need a fallback for every row persisted before this
   * change. One code path beats two, at the cost of one indexed lookup.
   *
   * Called only once a target pool is actually in play, so with the flag off
   * this function issues exactly the queries it issued before phase 3 — the
   * flag-off path adds nothing at all, which is what makes A7 checkable rather
   * than merely plausible.
   */
  async function classifyLegs(): Promise<Relatedness> {
    const trackIds = [currentLeg?.trackId, targetLeg?.trackId].filter(
      (id): id is string => Boolean(id),
    );
    const functionByTrackId = new Map<string, string>();
    if (trackIds.length > 0) {
      const trackRows = await db
        .select({ trackId: roleTracks.track_id, fn: roleTracks.function })
        .from(roleTracks)
        .where(inArray(roleTracks.track_id, trackIds));
      for (const row of trackRows) {
        functionByTrackId.set(row.trackId, row.fn ?? '');
      }
    }
    return classifyRelatedness(
      currentLeg
        ? {
            trackId: currentLeg.trackId,
            function: functionByTrackId.get(currentLeg.trackId) ?? '',
          }
        : null,
      targetLeg
        ? {
            trackId: targetLeg.trackId,
            function: functionByTrackId.get(targetLeg.trackId) ?? '',
          }
        : null,
      normalizeMovementType(profile.movementType),
    );
  }

  // Which levels' expectations to read. With the feature off, or with no
  // questionnaire target to read, this is exactly today's single level.
  const targetLevelId =
    config.TARGET_ROLE_READINESS_ENABLED
      ? (profile.questionnaireTargetLevelId ?? null)
      : null;
  const levelIds =
    targetLevelId && targetLevelId !== levelId
      ? [levelId, targetLevelId]
      : [levelId];

  const expectedRows = await db
    .select({
      levelId: roleLevelSkills.level_id,
      skillKey: roleLevelSkills.skill_key,
      importance: roleLevelSkills.importance,
      minProficiency: roleLevelSkills.min_proficiency,
    })
    .from(roleLevelSkills)
    .where(
      levelIds.length === 1
        ? eq(roleLevelSkills.level_id, levelIds[0]!)
        : inArray(roleLevelSkills.level_id, levelIds),
    );

  const toRow = (row: (typeof expectedRows)[number]): ExpectationRow => ({
    skillKey: row.skillKey,
    importance: row.importance === 'nice_to_have' ? 'nice_to_have' : 'core',
    minProficiency: row.minProficiency,
    label: row.skillKey,
  });
  // Split by level only when two were actually queried. With one level the
  // WHERE clause already guarantees every row belongs to it, so the flag-off
  // path does not depend on the selected `level_id` column at all — which is
  // also why it needs no change to any pre-existing test fixture.
  const twoLevels = levelIds.length === 2;
  const currentRows = twoLevels
    ? expectedRows.filter((r) => r.levelId === levelId).map(toRow)
    : expectedRows.map(toRow);
  const targetRows =
    targetLevelId && twoLevels
      ? expectedRows.filter((r) => r.levelId === targetLevelId).map(toRow)
      : targetLevelId
        ? // Target and current resolved to the same level: one query, and the
          // rows are both legs' expectations. composePool dedupes by key, so
          // handing it the same set twice is a no-op rather than a doubling.
          expectedRows.map(toRow)
        : [];

  // The degradation ladder (spec 02 §6.5). First tier that yields a pool wins,
  // and every fallback is a *working* current-role questionnaire rather than an
  // error — which is what makes shipping the flag off a no-op and every failure
  // land on today's behaviour.
  //
  //   1/2  target level resolved (curated) or synthesized  -> target pool
  //   3    target level exists but has no expectation rows -> current pool
  //   4    no target level at all                          -> current pool
  //   5    no current level either                         -> unavailable (above)
  let relatedness: Relatedness = 'same_track';
  let poolSource: PoolSource = 'current_fallback';
  let pool: PooledSkill[];
  let fallbackReason: PoolFallbackReason | null = null;

  if (targetLevelId && targetRows.length > 0) {
    relatedness = await classifyLegs();
    pool = composePool(relatedness, targetRows, currentRows);
    poolSource = 'target';
  } else {
    // Tier 3 and tier 4 are different problems with different fixes: tier 3
    // means the target level exists but carries no expectations, which is a
    // synthesis-quality problem; tier 4 means no target level was resolved at
    // all, which is a gate, cap, title-rejection or timeout problem. Collapsing
    // them would hide that difference.
    fallbackReason = targetLevelId ? 'no_expectation_rows' : 'no_target_level';
    pool = currentRows.map((row) => ({ ...row, origin: 'current' as const }));
    // Report the declared case rather than leaving the initial value standing.
    // With no target leg the classifier's derived branch cannot run, so this is
    // the same answer it would give — and it needs no track lookup, because
    // that branch reads only `movement_type`. Getting this right matters for one
    // reason: `relatedness` on the planned event drives the case-mix alert, and
    // reporting every fallback as `same_track` would quietly bias it.
    relatedness = classifyRelatedness(
      null,
      null,
      normalizeMovementType(profile.movementType),
    );
  }

  if (pool.length === 0)
    return unavailable('no_expected_skills', { userId, levelId });

  // Origin decides which level's track words this question's anchors, so keep
  // the mapping alongside the pool rather than trying to recover it later.
  const originBySkillKey = new Map(pool.map((r) => [r.skillKey, r.origin]));

  const expectedSkills: ExpectedSkill[] = pool.map((row) => ({
    skillKey: row.skillKey,
    importance: row.importance,
    label: row.label ?? row.skillKey,
    targetProficiency: minProficiencyToTarget(row.minProficiency),
    origin: row.origin,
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

  // The session-level domain track is the one the planner stamps on every item.
  // Send the leg the pool is really about; per-question correction happens at
  // the anchor call below, which is the only place the value changes behaviour.
  const domainTrack = domainTrackFromTrackId(
    poolSource === 'target' ? targetLeg?.trackId : currentLeg?.trackId,
  );

  const planRes = await fetchAiJson<{ plan: SessionPlan }>(
    '/internal/baseline/plan-session',
    {
      expectedSkills,
      knownSkills,
      domainTrack,
      // Sent for the *reporting*, not for the capping — and the difference
      // matters enough to spell out, because the spec assumed otherwise.
      //
      // `plan_session` truncates its `items` list at `max_skills`, but this
      // service only ever reads `items[0]` and re-plans on the next call. So
      // truncating the list cannot reduce how many questions get asked: with 12
      // unknown skills and a cap of 8 the Riser is still asked all 12, one call
      // at a time. Verified against the planner directly.
      //
      // What it does buy is an honest `remainingCount` and a `timeboxed` flag
      // meaning "this pool is bigger than one sitting". Capping the sitting
      // itself needs a count of answers *within* the sitting, which is state
      // this service deliberately does not keep — so the client owns it, using
      // the answer count it already tracks. See the note on
      // `moreThanOneSitting`.
      maxSkills: BASELINE_MAX_SKILLS_PER_SESSION,
    },
  );
  if (!planRes) return unavailable('ai_unavailable', { userId, levelId });

  const { plan } = planRes;
  if (plan.questionnaireComplete) {
    return { status: 'complete' };
  }
  if (plan.items.length === 0) {
    // The planner can come back with nothing left to ask without setting
    // questionnaireComplete itself (an AI-side inconsistency, confirmed live:
    // a session where knownSkills already covered every expectedSkills entry
    // still got items:[] with questionnaireComplete:false, surfacing as a
    // false "we couldn't generate a skill check" after the Riser had
    // genuinely answered everything). Don't just relay that ambiguity as
    // unavailable — we already have both lists in scope, so verify directly
    // whether every expected skill is actually known before giving up.
    const knownKeys = new Set(knownSkills.map((k) => k.skillKey));
    if (expectedSkills.every((s) => knownKeys.has(s.skillKey))) {
      return { status: 'complete' };
    }
    return unavailable('empty_plan', { userId, levelId });
  }

  const next = plan.items[0];
  const origin = originBySkillKey.get(next.skillKey) ?? 'target';

  // Per-question rather than per-session, so a mixed pool cannot word a
  // question for the wrong domain. domainTrackFromTrackId strips the `synth_`
  // prefix, so every synthetic role in a function shares one anchor cache key
  // and this widens the key count only by the number of distinct target
  // functions.
  //
  // Worth knowing before you "simplify" this away: **under today's pool rules
  // this override is the identity, always.** The spec justified it with a Legal
  // Riser targeting General Counsel getting engineering-flavoured anchors for
  // `governance`, but its own rules make that unreachable. `origin` is only ever
  // `current` inside a same-track union, and `classifyRelatedness` returns
  // `same_track` only when the two legs share a `trackId` — so both branches
  // below resolve to the same value. A cross-function move is `same_function` or
  // `different_field`, whose pools are target-only, so every question in them is
  // already worded for the target.
  //
  // It is kept because it is one line and it stops being a no-op the moment the
  // pool rules widen — Q3's "demote case 2 to case 3", or any decision to union
  // a same-function move, would make a mixed cross-track pool reachable and this
  // the only thing standing between a Legal question and an engineering anchor.
  // It is NOT covered by a test that can fail; see the note in
  // __tests__/target-readiness.test.ts.
  const anchorTrackId =
    origin === 'current' ? currentLeg?.trackId : targetLeg?.trackId;
  const anchorDomainTrack = domainTrackFromTrackId(
    anchorTrackId ?? currentLeg?.trackId,
  );

  const ladder = await generateAnchorsThroughQueue({
    skillKey: next.skillKey,
    domainTrack: anchorDomainTrack,
    roleProficiencyTarget: next.targetProficiency,
  });
  if (!ladder) return unavailable('anchor_timeout', { userId, levelId });

  if (fallbackReason) {
    log.info({
      event: 'baseline.next.pool_fallback',
      userId,
      levelId,
      reason: fallbackReason,
    });
  }
  logPlanned(userId, {
    relatedness,
    poolSource,
    poolSize: pool.length,
    origin,
    capped: plan.timeboxed,
  });

  return {
    status: 'question',
    skillKey: next.skillKey,
    skillLabel: next.skillLabel,
    domainTrack: anchorDomainTrack,
    roleTitle,
    roleMapDraft,
    // Pre-select this option — the Riser accepts it with Next, or picks a
    // different one to correct it (TI-FE-01.2). Only ever a suggestion; the
    // real answer is whatever chosenAnchorLevel actually gets submitted.
    suggestedLevel: resumeSkillEstimates[next.skillKey] ?? null,
    ladder,
    totalExpected: plan.totalExpected,
    remainingCount: plan.remainingCount,
    resolvedCount: plan.skippedCount,
    // Only when the feature is on. With it off the response is byte-identical
    // to pre-phase-3 — not merely compatible with it. That is what makes A7 a
    // real check: a client that has never heard of this feature sees no trace
    // of it, so shipping the flag off cannot move anything on the wire.
    ...(config.TARGET_ROLE_READINESS_ENABLED
      ? {
          origin,
          relatedness,
          poolSource,
          // `roleTitle` keeps meaning the CURRENT role, so
          // baselineRoleMapDraftCopy is unaffected. Added beside it rather than
          // overloading it.
          targetRoleTitle: targetLeg?.canonicalTitle ?? null,
          // "This pool is bigger than one sitting." The client pairs it with
          // its own answer count to offer a pause, because the sitting length
          // is the only part of this the client can actually know.
          moreThanOneSitting: plan.timeboxed,
        }
      : {}),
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
