import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { EXPERIENCE_BAND_YEARS, type ExperienceBand } from '@lyftrr/types';
import { getDb } from '../db';
import {
  legacyTrajectories,
  profiles,
  careerTrajectories,
  trajectoryActivities,
  trajectoryGenerationJobs,
  trajectoryMilestones,
  trajectoryMilestoneSkillRatings,
  trajectoryPathOptions,
  trajectoryRealityChecks,
  trajectoryRefinementLog,
  trajectorySkills,
  trajectoryStages,
  users,
} from '../db/schema';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { planSlugSchema, type PlanSlug } from '../contracts/trajectory';
import { hasFeature, getRefinementLimit, getRefinementCooldownDays } from '../lib/plan-features';
import {
  formatGenerationId,
  formatJobId,
  formatTrajectoryId,
  newGenerationUuid,
  bullMqJobIdFromPublicJobId,
  parseGenerationId,
} from '../lib/trajectory-ids';
import { publishTrajectoryGen, publishTrajectoryUpd } from './trajectory-redis';
import { isRetryableErrorCode } from './trajectory-error-codes';
import { recalculateAndCacheRoi } from './roi-cache';
import {
  cancelPendingTrajectoryJobsForUser,
  enqueueTrajectoryJob,
} from '../workers/trajectory.queue';
import {
  isUncommittedTrajectory,
  nearerGoalSuggestion,
  withHydratedNearerGoal,
} from './reality-check-targets';
import {
  aggregateTrajectoryStats,
  expandSkillProgress,
  parseTimelineLabelToMonths,
  reconcileSkillProgress,
  resolveCurrentStageIndex,
  stageCompletionPct,
  trajectoryProgressPct,
} from './trajectory-stats';
import {
  buildSkillLookupFromCatalog,
  computeSkillActivityPctMap,
  loadCatalogFromDb,
  normalizeLookupToken,
} from './skills-catalog.service';
import {
  assertCanRefine,
  buildRefinementStatus,
  NoRefinementSnapshotError,
  PlanCannotRefineError,
  TrajectoryNotReadyForRefineError,
} from './trajectory-refinement';
import {
  parsePreviousSnapshot,
  type TrajectorySnapshotV1,
} from './trajectory-snapshot';
import {
  buildRoleResolutionInput,
  computeRoleResolutionInputHash,
} from './role-resolution.service';
import { loadUserSkillProficiency, upsertUserSkillsMax } from './user-skills.service';
import { patchUserProfile } from './user-profile.service';
import { completeMilestoneActivitiesAndRollup } from './trajectory-activity-rollup';
import type { RoleResolutionMeta } from '../db/schema/profiles';
import {
  milestoneStatusSchema,
  skillStatusSchema,
  trajectoryPathOptionSchema,
  type RefinementStatus,
  type RealityCheck,
} from '../contracts/trajectory';
import type { z } from 'zod';

type PathOpt = z.infer<typeof trajectoryPathOptionSchema>;
type MilestoneStatus = z.infer<typeof milestoneStatusSchema>;
type SkillStatus = z.infer<typeof skillStatusSchema>;

export class GenerationInProgressError extends Error {
  constructor() {
    super('A trajectory generation is already in progress for this user');
    this.name = 'GenerationInProgressError';
  }
}

/** `POST /api/trajectory/retry` with no trajectory on file for this user at all. */
export class NoTrajectoryToRetryError extends Error {
  constructor() {
    super('No trajectory generation found for this user');
    this.name = 'NoTrajectoryToRetryError';
  }
}

/** `POST /api/trajectory/retry` on a trajectory that isn't in a failed state,
 * or whose last failure wasn't classified as retryable (e.g. a real bug, not
 * apps/AI being slow/unavailable) — retrying it would just fail identically. */
export class TrajectoryNotRetryableError extends Error {
  constructor() {
    super('This trajectory generation cannot be retried');
    this.name = 'TrajectoryNotRetryableError';
  }
}

/** ``patchMilestone`` to status 'done' but the milestone's own
 * trajectory_activities are not all done yet. */
export class MilestoneActivitiesIncompleteError extends Error {
  constructor() {
    super('Complete all activities before marking this milestone as reviewed.');
    this.name = 'MilestoneActivitiesIncompleteError';
  }
}

/** ``milestoneTracking`` gate (lib/plan-features.ts) is false for the
 * caller's plan — QA row 106: milestone tracking must be blocked for a plan
 * that doesn't include it. Never name a specific tier in the message — which
 * plans have this gate is admin-managed and dynamic (/admin/plans), not
 * fixed. Named/worded for the product's own term for this feature ("Pulse
 * Insights") — still backed by the `milestoneTracking` DB gate flag, not the
 * separate `pulseInsights` flag used for the AI dashboard insight cards;
 * don't confuse the two when reading hasFeature() call sites. */
export class PulseInsightsNotAvailableError extends Error {
  constructor() {
    super('Pulse Insights is not available on your current plan.');
    this.name = 'PulseInsightsNotAvailableError';
  }
}

type SnapshotProfileSource = {
  current_role: string | null;
  target_role: string | null;
  years_experience: ExperienceBand | null;
  skills: string[] | null;
  industry: string | null;
  career_ambition: string | null;
  target_timeline: string | null;
  professional_function: string | null;
  movement_type: string | null;
  salary_dip_comfort: string | null;
  resolved_current_level_id: string | null;
  resolved_target_level_id: string | null;
  role_resolution_meta: RoleResolutionMeta | null;
};

export function toAiProfileSnapshot(
  p: SnapshotProfileSource | null | undefined,
  skillProficiency: Record<string, number>,
  fallbackInputHash: string | null = null,
) {
  if (!p) {
    return {
      current_role: '',
      target_role: '',
      years_experience: 0,
      years_experience_band: null as ExperienceBand | null,
      skills: [] as string[],
      industry: '',
      career_ambition: undefined as string | undefined,
      target_timeline: undefined as string | undefined,
      professional_function: '',
      movement_type: undefined as string | undefined,
      salary_dip_comfort: undefined as string | undefined,
      resolved_current_level_id: null as string | null,
      resolved_target_level_id: null as string | null,
      role_resolution_input_hash: fallbackInputHash,
      skill_proficiency: skillProficiency,
    };
  }
  const sk = (p.skills as string[] | null) ?? [];
  const band = p.years_experience;
  const meta = p.role_resolution_meta;
  return {
    current_role: p.current_role ?? '',
    target_role: p.target_role ?? '',
    years_experience: band ? EXPERIENCE_BAND_YEARS[band] : 0,
    // Carried alongside the lossy representative int above purely so AI-side
    // display copy (e.g. the Reality Check goal summary) can show the user's
    // actual selected band instead of a number they never entered.
    years_experience_band: band ?? null,
    skills: sk,
    industry: p.industry ?? '',
    career_ambition: p.career_ambition ?? undefined,
    target_timeline: p.target_timeline ?? undefined,
    professional_function: p.professional_function ?? '',
    movement_type: p.movement_type ?? undefined,
    salary_dip_comfort: p.salary_dip_comfort ?? undefined,
    resolved_current_level_id: p.resolved_current_level_id ?? null,
    resolved_target_level_id: p.resolved_target_level_id ?? null,
    role_resolution_input_hash:
      meta?.current?.inputHash ?? fallbackInputHash,
    skill_proficiency: skillProficiency,
  };
}

export async function loadProfileSnapshot(userId: string) {
  const db = getDb();
  const skillProficiency = await loadUserSkillProficiency(userId);
  const [p] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.user_id, userId))
    .limit(1);
  if (!p) {
    return toAiProfileSnapshot(null, skillProficiency);
  }
  const [userRow] = await db
    .select({ userType: users.user_type })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const input = buildRoleResolutionInput(
    p,
    (userRow?.userType as 'riser' | 'lifter' | 'both') ?? 'riser',
  );
  return toAiProfileSnapshot(
    p,
    skillProficiency,
    computeRoleResolutionInputHash(input),
  );
}

export async function postGenerate(userId: string, correlationId?: string, model?: string) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, userId))
    .limit(1);

  if (existing?.status === 'generating') {
    throw new GenerationInProgressError();
  }

  if (existing?.status === 'ready' && existing.generation_id) {
    const readyPaths = await db
      .select()
      .from(trajectoryPathOptions)
      .where(
        and(
          eq(trajectoryPathOptions.user_id, userId),
          eq(trajectoryPathOptions.generation_id, existing.generation_id),
        ),
      );
    if (readyPaths.length > 0) {
      // A client that calls /generate and then unconditionally waits for the SSE
      // paths_ready event (rather than first checking this response's status field)
      // would otherwise hang forever here — this branch used to return without ever
      // publishing anything. Emit the same event the worker publishes on real
      // completion so any such listener still resolves.
      const [originalJob] = await db
        .select({ public_job_id: trajectoryGenerationJobs.public_job_id })
        .from(trajectoryGenerationJobs)
        .where(
          and(
            eq(trajectoryGenerationJobs.generation_id, existing.generation_id),
            eq(trajectoryGenerationJobs.user_id, userId),
          ),
        )
        .orderBy(desc(trajectoryGenerationJobs.created_at))
        .limit(1);
      // Include realityCheck here too — otherwise a client that resolves from
      // this SSE event (rather than the GET /paths poll backstop) never sees
      // it, since showPaths() only acts on whichever source resolves first.
      const [realityCheckRow] = await db
        .select()
        .from(trajectoryRealityChecks)
        .where(eq(trajectoryRealityChecks.generation_id, existing.generation_id))
        .limit(1);
      await publishTrajectoryGen(userId, {
        type: 'paths_ready',
        jobId: originalJob?.public_job_id ?? formatJobId(),
        generationId: formatGenerationId(existing.generation_id),
        paths: readyPaths.map((r) => mapTrajectoryPathOptionRow(r)),
        realityCheck: realityCheckRow?.payload
          ? withHydratedNearerGoal(realityCheckRow.payload)
          : null,
      });
      return {
        alreadyReady: true as const,
        generationId: formatGenerationId(existing.generation_id),
        trajectoryId: existing.id,
      };
    }
    // status says 'ready' but the path rows are gone (e.g. manual cleanup) —
    // fall through and regenerate for real.
  }

  const result = await enqueueGenerationJob(userId, existing, correlationId, model);
  return { alreadyReady: false as const, ...result };
}

/** Shared by `postGenerate` (idempotent-safe: skips if already ready) and
 * `regeneratePathsForRealityCheckResolution` (always forces a fresh run) —
 * the actual "mint a generation, reset path options, enqueue the job" work,
 * factored out so neither caller reimplements job enqueueing. */
async function enqueueGenerationJob(
  userId: string,
  existing: typeof careerTrajectories.$inferSelect | undefined,
  correlationId?: string,
  model?: string,
  autoSelectBestPath?: boolean,
) {
  const db = getDb();
  const profile = await loadProfileSnapshot(userId);
  let trajId: string;
  const genUuid = newGenerationUuid();
  if (!existing) {
    const [ins] = await db
      .insert(careerTrajectories)
      .values({ user_id: userId, status: 'generating', generation_id: genUuid })
      .returning({ id: careerTrajectories.id });
    trajId = ins!.id;
  } else {
    trajId = existing.id;
    await db
      .update(careerTrajectories)
      .set({
        status: 'generating',
        generation_id: genUuid,
        updated_at: new Date(),
      })
      .where(eq(careerTrajectories.id, trajId));
    await db
      .delete(trajectoryPathOptions)
      .where(eq(trajectoryPathOptions.user_id, userId));
  }

  const publicJobId = formatJobId();

  await db.insert(trajectoryGenerationJobs).values({
    public_job_id: publicJobId,
    generation_id: genUuid,
    trajectory_id: trajId,
    user_id: userId,
    kind: 'generate_paths',
    status: 'queued',
    profile_snapshot: profile as unknown as Record<string, unknown>,
    correlation_id: correlationId ?? null,
    last_event_at: new Date(),
  });

  await publishTrajectoryGen(userId, {
    type: 'queued',
    jobId: publicJobId,
    generationId: formatGenerationId(genUuid),
    estimatedSeconds: 60,
  });

  await enqueueTrajectoryJob(
    {
      userId,
      publicJobId,
      generationUuid: genUuid,
      trajectoryId: trajId,
      kind: 'generate_paths',
      correlationId,
      profileSnapshot: profile,
      model,
      autoSelectBestPath,
    },
    bullMqJobIdFromPublicJobId(publicJobId),
  );

  return {
    publicJobId,
    genUuid,
    estimatedSeconds: 60,
    trajectoryId: trajId,
  };
}

/**
 * `POST /api/trajectory/retry` — re-runs whichever phase (`generate_paths` or
 * `generate_milestones`) most recently failed, instead of the frontend's old
 * `window.location.reload()` "Try again". Uses a fresh public/BullMQ job id
 * so it never collides with the failed job's own retained BullMQ record
 * (`removeOnFail: 50` keeps those around).
 *
 * Two deliberate gates, not just "is this trajectory `failed`":
 *  - The status flip (`failed` -> `generating`) happens in one atomic
 *    UPDATE...WHERE, so two near-simultaneous retry calls (a double-click, or
 *    an auto-retry racing a manual one) can't both pass and both enqueue.
 *  - The last job's `error_code` (trajectory-error-codes.ts) must be one of
 *    the AI-unavailable/timeout/crash family. A genuine bug (e.g. the
 *    `trajectory_skills` insert failure found in prod logs, caused by a bad
 *    skill_key, not a slow AI call) fails the exact same way every time —
 *    retrying it isn't a fix, so it's surfaced as not-retryable instead.
 *
 * Scoped to `generate_paths`/`generate_milestones` only — a failed `refine`/
 * `refine_preview` job needs its own recovery data (the pre-refine snapshot
 * and refinement request aren't persisted on the job row) and isn't what
 * this endpoint was built for.
 */
export async function retryTrajectoryGeneration(
  userId: string,
  correlationId?: string,
): Promise<{ publicJobId: string; generationId: string; estimatedSeconds: number }> {
  const db = getDb();

  const [claimed] = await db
    .update(careerTrajectories)
    .set({ status: 'generating', updated_at: new Date() })
    .where(
      and(
        eq(careerTrajectories.user_id, userId),
        eq(careerTrajectories.status, 'failed'),
      ),
    )
    .returning();

  if (!claimed) {
    const [existing] = await db
      .select()
      .from(careerTrajectories)
      .where(eq(careerTrajectories.user_id, userId))
      .limit(1);
    if (!existing) throw new NoTrajectoryToRetryError();
    if (existing.status === 'generating') throw new GenerationInProgressError();
    throw new TrajectoryNotRetryableError();
  }

  const [lastJob] = await db
    .select()
    .from(trajectoryGenerationJobs)
    .where(
      and(
        eq(trajectoryGenerationJobs.trajectory_id, claimed.id),
        sql`${trajectoryGenerationJobs.status} IN ('failed', 'escalated')`,
      ),
    )
    .orderBy(desc(trajectoryGenerationJobs.created_at))
    .limit(1);

  const retryableKind =
    lastJob?.kind === 'generate_paths' || lastJob?.kind === 'generate_milestones';

  if (!lastJob || !retryableKind || !isRetryableErrorCode(lastJob.error_code)) {
    // Refusing, not attempting — roll back the claim above.
    await db
      .update(careerTrajectories)
      .set({ status: 'failed', updated_at: new Date() })
      .where(eq(careerTrajectories.id, claimed.id));
    throw new TrajectoryNotRetryableError();
  }

  const profile = await loadProfileSnapshot(userId);
  const publicJobId = formatJobId();
  const genUuid = claimed.generation_id ?? newGenerationUuid();
  const kind = lastJob.kind as 'generate_paths' | 'generate_milestones';

  await db.insert(trajectoryGenerationJobs).values({
    public_job_id: publicJobId,
    generation_id: genUuid,
    trajectory_id: claimed.id,
    user_id: userId,
    kind,
    status: 'queued',
    path_option_id_for_milestones: lastJob.path_option_id_for_milestones,
    profile_snapshot: profile as unknown as Record<string, unknown>,
    correlation_id: correlationId ?? null,
    last_event_at: new Date(),
  });

  await publishTrajectoryGen(userId, {
    type: 'queued',
    jobId: publicJobId,
    generationId: formatGenerationId(genUuid),
    estimatedSeconds: 60,
  });

  await enqueueTrajectoryJob(
    {
      userId,
      publicJobId,
      generationUuid: genUuid,
      trajectoryId: claimed.id,
      kind,
      correlationId,
      pathOptionId: lastJob.path_option_id_for_milestones ?? undefined,
      profileSnapshot: profile,
    },
    bullMqJobIdFromPublicJobId(publicJobId),
  );

  return {
    publicJobId,
    generationId: formatGenerationId(genUuid),
    estimatedSeconds: 60,
  };
}

/** Forces a fresh path regeneration even when the current generation is
 * already `ready` — unlike `postGenerate`, which treats "ready with paths
 * still present" as a no-op short-circuit. Used when resolving a Reality
 * Check with the "Nearer Goal, Faster" choice, right after the profile's
 * target_role/target_timeline have been updated to the suggested nearer
 * step, so the regeneration actually reflects the new goal.
 *
 * Deliberately does NOT gate on `careerTrajectories.status === 'generating'`
 * the way `postGenerate` does: a `generate_paths` job never transitions that
 * column to 'ready' (only `generate_milestones`/`refine` do — 'ready' there
 * means "full roadmap ready", not "path options ready"), so a user sitting on
 * the path-options screen with a delivered Reality Check — the only way this
 * function is reached — always has status stuck at 'generating' by design.
 * The real "is a job actually in flight" signal is a `trajectoryGenerationJobs`
 * row that hasn't reached a terminal status yet. */
export async function regeneratePathsForRealityCheckResolution(
  userId: string,
): Promise<{ generationId: string; publicJobId: string; estimatedSeconds: number }> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, userId))
    .limit(1);

  const [activeJob] = await db
    .select({ id: trajectoryGenerationJobs.id })
    .from(trajectoryGenerationJobs)
    .where(
      and(
        eq(trajectoryGenerationJobs.user_id, userId),
        sql`${trajectoryGenerationJobs.status} IN ('queued', 'processing')`,
      ),
    )
    .limit(1);
  if (activeJob) {
    throw new GenerationInProgressError();
  }

  // autoSelectBestPath: this regeneration exists ONLY because the user just
  // adopted a Reality Check's "Nearer Goal, Faster" suggestion -- that target
  // was already vetted by the reality check they just resolved, so showing
  // ANOTHER reality check for the very goal they just committed to is the
  // loop the team originally reported. This flag tells the job processor to
  // suppress that redundant reality check.
  //
  // It does NOT skip the path picker or auto-build a roadmap on the Riser's
  // behalf -- an earlier version of this fix did exactly that (see
  // CHANGE_AUDIT.md's "wire up autoSelectBestPath" entry and
  // trajectory-job-processor.ts's docstring on `nearerGoalAlreadyVetted` for
  // the live repro that reversed it: the Riser was shown what looked like a
  // multi-card picker while the backend had already committed one of the
  // cards out from under them, with no "Proceed" ever clicked). The name is
  // kept for now to avoid churn across the queue payload type / this
  // parameter, but by the time the job processor sees it, all it does is
  // suppress the reality check -- the Riser still explicitly proceeds.
  const result = await enqueueGenerationJob(
    userId,
    existing,
    undefined,
    undefined,
    true,
  );
  return {
    generationId: formatGenerationId(result.genUuid),
    publicJobId: result.publicJobId,
    estimatedSeconds: result.estimatedSeconds,
  };
}

/** `POST /api/trajectory/change-goal` — "Change Career Goal" on
 * /edit-roadmap used to be a dead `<Link href="/rise">`; this is what it
 * actually does now: update the profile's target role, archive the current
 * trajectory (recoverable, same mechanism `previous_snapshot` already
 * provides for a normal refine reset — not auto-restorable here since a
 * goal change has no "undo" flow, but not silently discarded either), and
 * kick off a fresh path generation exactly like first-time onboarding does. */
export async function regenerateTrajectoryForNewGoal(
  ctx: TrajectoryAuthContext,
  targetRole: string,
): Promise<{ jobId: string; estimatedSeconds: number }> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, ctx.userId))
    .limit(1);

  // Same "is a job actually in flight" check regeneratePathsForRealityCheckResolution
  // uses, for the same reason documented on it — career_trajectories.status
  // alone can't tell "generating paths" apart from "already ready".
  const [activeJob] = await db
    .select({ id: trajectoryGenerationJobs.id })
    .from(trajectoryGenerationJobs)
    .where(
      and(
        eq(trajectoryGenerationJobs.user_id, ctx.userId),
        sql`${trajectoryGenerationJobs.status} IN ('queued', 'processing')`,
      ),
    )
    .limit(1);

  // Bala row 186: testers who never selected a path still have a leftover
  // generate_paths job from onboarding. That is not a started trajectory —
  // supersede it instead of 409ing Change Career Goal.
  if (activeJob && !isUncommittedTrajectory(existing)) {
    throw new GenerationInProgressError();
  }
  if (activeJob && isUncommittedTrajectory(existing)) {
    await cancelPendingTrajectoryJobsForUser(ctx.userId);
    await db
      .update(trajectoryGenerationJobs)
      .set({ status: 'failed', updated_at: new Date() })
      .where(
        and(
          eq(trajectoryGenerationJobs.user_id, ctx.userId),
          sql`${trajectoryGenerationJobs.status} IN ('queued', 'processing')`,
        ),
      );
  }

  await patchUserProfile(ctx.userId, { targetRole });

  // patchUserProfile has no movement_type field — set it directly.
  // "Change Career Goal" is inherently a pivot (unlike Refine, which
  // adjusts the CURRENT goal) — leaving movement_type at whatever it was
  // before silently keeps path generation retrieving trajectories for the
  // OLD goal's track. Confirmed live: switching target_role to "Data
  // Scientist" without this still returned Engineering Manager paths,
  // because movement_type was still 'grow_in_track' from the prior goal.
  await db
    .update(profiles)
    .set({ movement_type: 'switch_careers' })
    .where(eq(profiles.user_id, ctx.userId));

  if (existing && !isUncommittedTrajectory(existing)) {
    const snapshot = await captureTrajectorySnapshotV1(existing);
    await db
      .update(careerTrajectories)
      .set({
        previous_snapshot: snapshot as unknown as Record<string, unknown>,
        selected_path_id: null,
        path_name: null,
        match_score_pct: null,
        roi_indicator: null,
        salary_lpa: null,
        timeline_label: null,
        updated_at: new Date(),
      })
      .where(eq(careerTrajectories.id, existing.id));
    // Real stage/milestone content is already preserved in previous_snapshot
    // above — safe to clear the live rows, same convention persistMilestonesPayload
    // already uses (delete-then-repopulate) once a new goal's milestones exist.
    await db
      .delete(trajectoryStages)
      .where(eq(trajectoryStages.trajectory_id, existing.id));
  }

  const result = await enqueueGenerationJob(
    ctx.userId,
    existing ? { ...existing, selected_path_id: null } : undefined,
  );
  return { jobId: result.publicJobId, estimatedSeconds: result.estimatedSeconds };
}

export async function getPathsResponse(userId: string) {
  const db = getDb();
  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, userId))
    .limit(1);
  if (!rt) {
    return {
      generationId: null,
      status: 'generating' as const,
      paths: [] as PathOpt[],
    };
  }
  const paths = rt.generation_id
    ? await db
        .select()
        .from(trajectoryPathOptions)
        .where(
          and(
            eq(trajectoryPathOptions.user_id, userId),
            eq(trajectoryPathOptions.generation_id, rt.generation_id),
          ),
        )
    : [];

  if (paths.length === 0) {
    return {
      generationId: null,
      status:
        rt.status === 'failed' ? ('failed' as const) : ('generating' as const),
      paths: [] as PathOpt[],
    };
  }
  const genId = paths[0]!.generation_id;
  const pathDtos: PathOpt[] = paths.map((r) => mapTrajectoryPathOptionRow(r));
  const [realityCheckRow] = await db
    .select()
    .from(trajectoryRealityChecks)
    .where(eq(trajectoryRealityChecks.generation_id, genId))
    .limit(1);
  return {
    generationId: formatGenerationId(genId),
    status: 'ready' as const,
    paths: pathDtos,
    realityCheck: realityCheckRow?.payload
      ? withHydratedNearerGoal(realityCheckRow.payload)
      : null,
    realityCheckAcknowledgedAt:
      realityCheckRow?.acknowledged_at?.toISOString() ?? null,
  };
}

/** Upserts the whole-generation reality check — persisted whenever the AI
 * returns one, regardless of `requiresRealityCheck`; display gates on that
 * flag, storage doesn't. */
export async function upsertRealityCheck(
  userId: string,
  generationId: string,
  payload: RealityCheck,
): Promise<void> {
  const db = getDb();
  await db
    .insert(trajectoryRealityChecks)
    .values({ user_id: userId, generation_id: generationId, payload })
    .onConflictDoUpdate({
      target: trajectoryRealityChecks.generation_id,
      set: { payload },
    });
}

export class RealityCheckNotFoundError extends Error {
  constructor() {
    super('reality_check_not_found');
    this.name = 'RealityCheckNotFoundError';
  }
}

/** "Nearer Goal, Faster" was chosen but the AI response had no suggested
 * near-term target to adopt — shouldn't happen if the frontend only shows
 * that option when a suggestion exists, but the backend can't assume that. */
export class RealityCheckNoSuggestionError extends Error {
  constructor() {
    super('reality_check_no_suggestion');
    this.name = 'RealityCheckNoSuggestionError';
  }
}

export type RealityCheckChoice =
  | 'nearer_goal'
  | 'recommended_path'
  | 'keep_original';

/** Resolves a generation's reality check with the user's chosen proceed
 * option — scoped per generationId (not a single per-user flag) so a later
 * regeneration gets its own fresh reality check rather than staying
 * permanently dismissed. Mirrors dismissTrajectoryUpdate()'s shape below.
 *
 * - keep_original: no profile change, just records the choice.
 * - recommended_path: softens target_timeline to the realistic value, then
 *   forces a fresh path regeneration — the AI service's retarget-to-nearer-
 *   goal step rescores existing path cards unconditionally whenever a
 *   reality check exists, so paths generated before this choice may already
 *   be scored against a nearer goal the Riser did NOT pick. Regenerating
 *   rebuilds them against the untouched target_role.
 * - nearer_goal: adopts the nearest suggested target_role/target_timeline,
 *   then forces a fresh path regeneration reflecting the new goal.
 */
export async function resolveRealityCheck(
  userId: string,
  generationExternalId: string,
  choice: RealityCheckChoice,
): Promise<
  | { regenerating: false }
  | { regenerating: true; generationId: string }
> {
  const generationId = parseGenerationId(generationExternalId);
  if (!generationId) throw new RealityCheckNotFoundError();

  const db = getDb();
  const [row] = await db
    .select()
    .from(trajectoryRealityChecks)
    .where(
      and(
        eq(trajectoryRealityChecks.generation_id, generationId),
        eq(trajectoryRealityChecks.user_id, userId),
      ),
    )
    .limit(1);
  if (!row) throw new RealityCheckNotFoundError();

  if (choice === 'recommended_path') {
    await patchUserProfile(userId, {
      targetTimeline: row.payload.typicalTimelineLabel,
    });
  } else if (choice === 'nearer_goal') {
    const suggestion = nearerGoalSuggestion(row.payload);
    if (!suggestion) throw new RealityCheckNoSuggestionError();
    // Preserve the long-term aspiration this suggestion was adopted FROM,
    // before target_role is overwritten with the nearer-term goal --
    // otherwise it's gone from the profile entirely. Confirmed live: "SDE ->
    // Marine Biologist", downgraded to "Research Assistant", still surfaced
    // an "SDE to Machine Learning Engineer" catalog card as a "similar
    // path" -- the AI service's reflexion domain checks only ever see the
    // CURRENT target_role/industry, and "Research Assistant" alone is
    // genuinely ambiguous (it's just as often a CS/ML role), so the judge
    // had no signal this one was specifically a life-sciences track. Only
    // backfills `career_ambition` when the Riser hasn't already set their
    // own career goal in Settings, so this never overwrites an explicit
    // value with an inferred one.
    const priorSnapshot = await loadProfileSnapshot(userId);
    const patch: Parameters<typeof patchUserProfile>[1] = {
      targetRole: suggestion.title,
      targetTimeline: suggestion.timelineLabel,
    };
    if (!priorSnapshot.career_ambition && priorSnapshot.target_role) {
      patch.careerAmbition = priorSnapshot.target_role;
    }
    await patchUserProfile(userId, patch);
  }

  await db
    .update(trajectoryRealityChecks)
    .set({ acknowledged_at: new Date(), resolution: choice })
    .where(eq(trajectoryRealityChecks.id, row.id));

  if (choice === 'nearer_goal' || choice === 'recommended_path') {
    const regen = await regeneratePathsForRealityCheckResolution(userId);
    return { regenerating: true, generationId: regen.generationId };
  }

  return { regenerating: false };
}

export function mapTrajectoryPathOptionRow(
  r: typeof trajectoryPathOptions.$inferSelect,
): PathOpt {
  const dto: PathOpt = {
    id: formatPathOptionId(r.id),
    generationId: formatGenerationId(r.generation_id),
    pathName: r.path_name,
    matchScorePct: r.match_score_pct,
    isBestMatch: r.is_best_match,
    roiIndicator: r.roi_indicator,
    salaryLpa: r.salary_lpa,
    timelineLabel: r.timeline_label,
    skillGapCount: r.skill_gap_count,
    effortLevel: r.effort_level,
    whyThisPath: r.why_this_path ?? undefined,
    isSelected: r.is_selected,
  };
  const source = r.source === 'ai' || r.source === 'curated' ? r.source : undefined;
  const cid = r.catalog_trajectory_id?.trim();
  return {
    ...dto,
    ...(cid ? { catalogTrajectoryId: cid } : {}),
    ...(source ? { source } : {}),
  };
}

/** Same shape as AI/stub payloads before IDs are assigned (used by worker + SSE). */
export type TrajectoryPathOptionInsertFields = Omit<
  PathOpt,
  'id' | 'generationId'
>;

export function buildPathOptionsForSse(
  inserted: { id: string }[],
  pathPayloads: TrajectoryPathOptionInsertFields[],
  bestIdx: number,
  genIdStr: string,
): PathOpt[] {
  return inserted.map((row, i) => {
    const p = pathPayloads[i]!;
    const dto: PathOpt = {
      id: formatPathOptionId(row.id),
      generationId: genIdStr,
      pathName: p.pathName,
      matchScorePct: p.matchScorePct,
      isBestMatch: i === bestIdx,
      roiIndicator: p.roiIndicator,
      salaryLpa: p.salaryLpa,
      timelineLabel: p.timelineLabel,
      skillGapCount: p.skillGapCount,
      effortLevel: p.effortLevel,
      whyThisPath: p.whyThisPath,
      isSelected: false,
    };
    const cid = p.catalogTrajectoryId?.trim();
    const source = p.source === 'ai' || p.source === 'curated' ? p.source : undefined;
    return {
      ...dto,
      ...(cid ? { catalogTrajectoryId: cid } : {}),
      ...(source ? { source } : {}),
    };
  });
}

export function formatPathOptionId(uuid: string): string {
  return `path_${uuid.replace(/-/g, '')}`;
}

export function parsePathOptionId(id: string): string | null {
  if (!id.startsWith('path_')) return null;
  const hex = id.slice(5);
  if (hex.length !== 32) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function selectPath(userId: string, pathExternalId: string) {
  const db = getDb();
  const pathId = parsePathOptionId(pathExternalId);
  if (!pathId) throw new Error('invalid_path');

  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, userId))
    .limit(1);
  if (!rt) throw new Error('no_trajectory');

  const [opt] = await db
    .select()
    .from(trajectoryPathOptions)
    .where(
      and(
        eq(trajectoryPathOptions.id, pathId),
        eq(trajectoryPathOptions.user_id, userId),
      ),
    )
    .limit(1);
  if (!opt) throw new Error('path_not_found');

  await db
    .update(trajectoryPathOptions)
    .set({ is_selected: false })
    .where(eq(trajectoryPathOptions.user_id, userId));
  await db
    .update(trajectoryPathOptions)
    .set({ is_selected: true })
    .where(eq(trajectoryPathOptions.id, pathId));

  await db
    .update(careerTrajectories)
    .set({
      selected_path_id: pathId,
      status: 'generating',
      path_name: opt.path_name,
      match_score_pct: opt.match_score_pct,
      roi_indicator: opt.roi_indicator,
      salary_lpa: opt.salary_lpa,
      timeline_label: opt.timeline_label,
      weekly_hours_commitment: null,
      updated_at: new Date(),
    })
    .where(eq(careerTrajectories.id, rt.id));

  const genUuid = opt.generation_id;
  const publicJobId = formatJobId();
  await db.insert(trajectoryGenerationJobs).values({
    public_job_id: publicJobId,
    generation_id: genUuid,
    trajectory_id: rt.id,
    user_id: userId,
    kind: 'generate_milestones',
    status: 'queued',
    path_option_id_for_milestones: pathId,
    profile_snapshot: {},
    last_event_at: new Date(),
  });

  await publishTrajectoryGen(userId, {
    type: 'progress',
    jobId: publicJobId,
    generationId: formatGenerationId(genUuid),
    message: 'Generating detailed roadmap…',
    pct: 20,
  });

  const profile = await loadProfileSnapshot(userId);
  await enqueueTrajectoryJob(
    {
      userId,
      publicJobId,
      generationUuid: genUuid,
      trajectoryId: rt.id,
      kind: 'generate_milestones',
      pathOptionId: pathId,
      profileSnapshot: profile,
    },
    bullMqJobIdFromPublicJobId(publicJobId),
  );

  return {
    selectedPathId: formatPathOptionId(pathId),
    trajectoryStatus: 'generating' as const,
  };
}

async function refinementLogDates(userId: string): Promise<Date[]> {
  const db = getDb();
  const rows = await db
    .select({ created_at: trajectoryRefinementLog.created_at })
    .from(trajectoryRefinementLog)
    .where(eq(trajectoryRefinementLog.user_id, userId));
  return rows.map((r) => r.created_at);
}

export async function getRefinementStatusDto(
  ctx: TrajectoryAuthContext,
): Promise<RefinementStatus> {
  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  const db = getDb();
  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, ctx.userId))
    .limit(1);
  const dates = await refinementLogDates(ctx.userId);
  const [refinementLimit, cooldownDays] = await Promise.all([
    getRefinementLimit(plan),
    getRefinementCooldownDays(plan),
  ]);
  return buildRefinementStatus({
    plan,
    isFirstRefinement: !Boolean(rt?.is_first_refinement_used),
    lastRefinedAt: rt?.last_refined_at ?? null,
    refinementLogDates: dates,
    refinementLimit,
    cooldownDays,
  });
}

export async function getFullTrajectory(ctx: TrajectoryAuthContext) {
  const db = getDb();
  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  const refinementStatus = await getRefinementStatusDto(ctx);

  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, ctx.userId))
    .limit(1);

  const pathsRaw = rt
    ? rt.generation_id
      ? await db
          .select()
          .from(trajectoryPathOptions)
          .where(
            and(
              eq(trajectoryPathOptions.user_id, ctx.userId),
              eq(trajectoryPathOptions.generation_id, rt.generation_id),
            ),
          )
      : []
    : [];
  const pathOptions: PathOpt[] = pathsRaw.map((r) =>
    mapTrajectoryPathOptionRow(r),
  );
  const pathOptionsOut = rt?.selected_path_id ? [] : pathOptions;

  if (!rt || (rt.status === 'generating' && !rt.selected_path_id)) {
    return {
      trajectory: null,
      pathOptions: pathOptionsOut,
      refinementStatus,
      userPlan: plan,
    };
  }

  const stages = await db
    .select()
    .from(trajectoryStages)
    .where(eq(trajectoryStages.trajectory_id, rt.id))
    .orderBy(asc(trajectoryStages.stage_number));

  type StageDto = {
    id: string;
    number: number;
    name: string;
    timelineLabel: string;
    milestoneCount: number;
    skills: { name: string; status: string; acquiredPct: number }[];
    milestones: {
      id: string;
      name: string;
      description: string;
      recommendedActions: string[];
      rationale: string;
      careerValueInr: number;
      status: string;
      completionPercent: number;
      activities: {
        id: string;
        action: string;
        skillKey: string;
        status: string;
        activityOrder: number;
        /**
         * Indented, read-only lines naming what the action covers. Additive
         * on the wire and defaulted, so a legacy row serialises as `[]` and
         * an older frontend against a newer backend still works.
         */
        details: string[];
        /** One line stating what the Riser walks away with. Read-only. */
        gain: string | null;
      }[];
    }[];
    _stagePct: number;
  };

  const activityRows = await db
    .select()
    .from(trajectoryActivities)
    .where(eq(trajectoryActivities.trajectory_id, rt.id))
    .orderBy(asc(trajectoryActivities.activity_order));
  const activitiesByMilestoneId = new Map<
    string,
    StageDto['milestones'][number]['activities']
  >();
  for (const a of activityRows) {
    const list = activitiesByMilestoneId.get(a.milestone_id) ?? [];
    list.push({
      id: a.id,
      action: a.action,
      skillKey: a.skill_key,
      status: a.status,
      activityOrder: a.activity_order,
      details: Array.isArray(a.details) ? a.details : [],
      gain: a.gain ?? null,
    });
    activitiesByMilestoneId.set(a.milestone_id, list);
  }

  // Loaded once up front (rather than per-stage) so computeSkillActivityPctMap
  // below never has to re-query the skills catalog for a fuzzy-match fallback.
  const skillCatalogLookup = buildSkillLookupFromCatalog(await loadCatalogFromDb(db));

  const stageDtos: StageDto[] = [];
  const allMilestones: (typeof trajectoryMilestones.$inferSelect)[] = [];
  const allSkills: (typeof trajectorySkills.$inferSelect)[] = [];

  for (const st of stages) {
    const ms = await db
      .select()
      .from(trajectoryMilestones)
      .where(eq(trajectoryMilestones.stage_id, st.id))
      .orderBy(asc(trajectoryMilestones.milestone_order));
    const sk = await db
      .select()
      .from(trajectorySkills)
      .where(eq(trajectorySkills.stage_id, st.id));
    allMilestones.push(...ms);
    allSkills.push(...sk);
    const scp = stageCompletionPct(
      ms.map((m) => ({
        status: m.status,
        completionPercent: m.completion_percent,
      })),
    );
    // Real, incremental progress measured from this stage's own tagged
    // activities (see computeSkillActivityPctMap) — stage-scoped, uncapped,
    // and the sole source of truth for this display (unlike the top-level
    // skillProgress cache below, stage skills have no AI-provided percent to
    // fall back to, so an unresolved/no-data skill defaults to 0%).
    const stageActivities = ms.flatMap((m) => activitiesByMilestoneId.get(m.id) ?? []);
    const stageSkillPct = await computeSkillActivityPctMap(
      db,
      sk,
      stageActivities,
      skillCatalogLookup,
    );
    stageDtos.push({
      id: st.id,
      number: st.stage_number,
      name: st.name,
      timelineLabel: st.timeline_label,
      milestoneCount: ms.length,
      skills: sk.map((s) => ({
        name: s.skill_name,
        status: s.status,
        acquiredPct:
          s.status === 'acquired'
            ? 100
            : stageSkillPct.get(normalizeLookupToken(s.skill_name)) ?? 0,
      })),
      milestones: ms.map((m) => ({
        id: formatMilestoneId(m.id),
        name: m.name,
        description: m.description ?? '',
        recommendedActions: (m.recommended_actions as string[]) ?? [],
        rationale: m.rationale,
        careerValueInr: m.career_value_inr,
        status: m.status,
        completionPercent: m.completion_percent,
        activities: activitiesByMilestoneId.get(m.id) ?? [],
      })),
      _stagePct: scp,
    });
  }

  // Same measured signal as above, but trajectory-wide — used only to
  // reconcile the top-level (frozen AI-cached) skillProgress list, which
  // takes priority over that cache but (unlike the stage display above)
  // falls back to it rather than 0 when there's no measured signal yet.
  const skillProficiencyPct = await computeSkillActivityPctMap(
    db,
    allSkills,
    activityRows.map((a) => ({ skillKey: a.skill_key, status: a.status })),
    skillCatalogLookup,
  );

  const trajProg = trajectoryProgressPct(
    stageDtos.map((s) => ({ milestoneCompletion: s._stagePct })),
  );

  // Same "first incomplete stage, else the last stage" convention as
  // refreshThisWeekActions uses to decide which stage's missions to surface.
  const currentStageNumber: number | null =
    stageDtos.length > 0
      ? stageDtos[
          resolveCurrentStageIndex(
            stageDtos.map((s) => ({ completionPct: s._stagePct })),
          )
        ]!.number
      : null;
  const stats = aggregateTrajectoryStats({
    milestones: allMilestones.map((m) => ({ status: m.status })),
    skills: allSkills.map((s) => ({ status: s.status })),
    estCompletionMonths: parseTimelineLabelToMonths(rt.timeline_label),
  });

  const details = (rt.details_cache as Record<string, unknown> | null) ?? {};
  const skillGaps =
    (details.skillGaps as
      | { name: string; criticality: string }[]
      | undefined) ?? [];
  let yearByYear =
    (details.yearByYear as
      | { label: string; salaryLpa: string; growthPct: number }[]
      | undefined) ?? [];
  if (yearByYear.length === 0 && stageDtos.length > 0) {
    yearByYear = stageDtos.map((stage, index) => ({
      label: stage.name,
      salaryLpa:
        index === stageDtos.length - 1 && rt.salary_lpa
          ? String(rt.salary_lpa)
          : '—',
      growthPct: Math.min(80, 15 * (index + 1)),
    }));
  }
  const skillProgress =
    (details.skillProgress as
      | { skill: string; acquiredPct: number; etaLabel: string }[]
      | undefined) ?? [];
  // Prefer the dedicated column (kept in sync by refreshThisWeekActions).
  // Fall back to details_cache for trajectories that pre-date the column.
  const thisWeekActionsRaw =
    (rt.this_week_actions as
      | { action: string; stageName: string; stageNumber: number }[]
      | null) ??
    (details.thisWeekActions as
      | { action: string; stageName: string; stageNumber: number }[]
      | undefined) ??
    [];
  // Defensive filter at read time, not just at refreshThisWeekActions'
  // write time — a stored value can predate that fix, or the background
  // refresh that's supposed to keep it current can itself be silently
  // failing (e.g. the AI curate-focus call erroring every time), leaving a
  // stale multi-stage blob served indefinitely with no self-correction. If
  // filtering leaves nothing, show none rather than leak another stage's
  // missions — the frontend already has an honest "still building" fallback
  // for an empty list.
  const thisWeekActions =
    currentStageNumber != null
      ? thisWeekActionsRaw.filter((a) => a.stageNumber === currentStageNumber)
      : thisWeekActionsRaw;

  const isGated = !(await hasFeature(plan, 'trajectoryDetail'));
  const trajectoryDto =
    rt.status === 'ready' || rt.status === 'generating'
      ? {
          id: formatTrajectoryId(rt.id),
          userId: ctx.userId,
          selectedPathId: rt.selected_path_id
            ? formatPathOptionId(rt.selected_path_id)
            : '',
          pathName: rt.path_name ?? '',
          matchScorePct: rt.match_score_pct ?? 0,
          roiIndicator: rt.roi_indicator ?? '',
          salaryLpa: rt.salary_lpa ?? '',
          timelineLabel: rt.timeline_label ?? '',
          status: rt.status,
          generatedAt: rt.generated_at?.toISOString() ?? null,
          lastRefinedAt: rt.last_refined_at?.toISOString() ?? null,
          stats: {
            totalSkills: stats.totalSkills,
            skillsAcquired: stats.skillsAcquired,
            totalMilestones: stats.totalMilestones,
            milestonesDone: stats.milestonesDone,
            estCompletionMonths: stats.estCompletionMonths,
            weeklyHoursCommitment: rt.weekly_hours_commitment ?? null,
          },
          // `details_cache` (AI snapshot) is never rewritten when the user
          // marks progress, so reconcile it against the live
          // trajectory_skills table the PATCH endpoints actually update —
          // same reconciliation the dashboard applies to its own copy of
          // this field, so the two never disagree.
          skillProgress: isGated
            ? []
            : reconcileSkillProgress(
                expandSkillProgress(skillProgress, allSkills),
                allSkills,
                skillProficiencyPct,
              ),
          thisWeekActions: isGated ? [] : thisWeekActions.slice(0, 3),
          thisWeekActionsRefreshOn:
            rt.this_week_actions_refresh_on?.toISOString() ??
            new Date().toISOString(),
          // The weekly background refresh failed last time it ran — let the
          // Riser manually retry instead of waiting silently until the next
          // attempt. Never true just because they finished early.
          thisWeekActionsCanRegenerate:
            !isGated && !!rt.this_week_actions_refresh_failed_at,
          // Discover (free) gets stage shells only — name, timeline, milestone
          // count — so W11 renders. Milestone/skill details are the paid
          // "Full Roadmap" unlock; the frontend blur+CTA covers the empty
          // arrays.
          stages: stageDtos.map(({ _stagePct: _a, ...rest }) =>
            isGated ? { ...rest, milestones: [], skills: [] } : rest,
          ),
          detailedInsights:
            isGated || (skillGaps.length === 0 && yearByYear.length === 0)
              ? undefined
              : { skillGaps, yearByYear },
          isGated,
          upgradeCtaText: isGated
            ? 'Upgrade to Rise for full trajectory insights.'
            : null,
          trajectoryProgressPct: trajProg,
          trajectoryUpdated: rt.trajectory_updated,
          trajectoryUpdateChanges: Array.isArray(rt.trajectory_update_changes)
            ? rt.trajectory_update_changes
            : [],
          sessionsCount: rt.sessions_count ?? 0,
        }
      : null;

  return {
    trajectory: trajectoryDto,
    pathOptions: pathOptionsOut,
    refinementStatus,
    userPlan: plan,
  };
}

function formatMilestoneId(uuid: string): string {
  return `ms_${uuid.replace(/-/g, '')}`;
}

function parseMilestoneExternalId(id: string): string | null {
  if (!id.startsWith('ms_')) return null;
  const hex = id.slice(3);
  if (hex.length !== 32) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function captureTrajectorySnapshotV1(
  rt: typeof careerTrajectories.$inferSelect,
): Promise<TrajectorySnapshotV1> {
  const db = getDb();
  const stages = await db
    .select()
    .from(trajectoryStages)
    .where(eq(trajectoryStages.trajectory_id, rt.id))
    .orderBy(asc(trajectoryStages.stage_number));

  const snapStages: TrajectorySnapshotV1['stages'] = [];
  for (const st of stages) {
    const ms = await db
      .select()
      .from(trajectoryMilestones)
      .where(eq(trajectoryMilestones.stage_id, st.id))
      .orderBy(asc(trajectoryMilestones.milestone_order));
    const sk = await db
      .select()
      .from(trajectorySkills)
      .where(eq(trajectorySkills.stage_id, st.id));
    snapStages.push({
      stageNumber: st.stage_number,
      name: st.name,
      timelineLabel: st.timeline_label,
      milestoneCount: ms.length,
      milestones: ms.map((m) => ({
        milestoneOrder: m.milestone_order,
        name: m.name,
        description: m.description,
        recommendedActions: (m.recommended_actions as string[]) ?? [],
        rationale: m.rationale,
        careerValueInr: m.career_value_inr,
        status: m.status,
        completionPercent: m.completion_percent,
      })),
      skills: sk.map((s) => ({
        skillName: s.skill_name,
        status: s.status,
        skillKey: s.skill_key,
      })),
    });
  }

  return {
    version: 1,
    capturedAt: new Date().toISOString(),
    trajectoryRow: {
      status: rt.status,
      generation_id: rt.generation_id ?? null,
      selected_path_id: rt.selected_path_id ?? null,
      path_name: rt.path_name ?? null,
      match_score_pct: rt.match_score_pct ?? null,
      roi_indicator: rt.roi_indicator ?? null,
      salary_lpa: rt.salary_lpa ?? null,
      timeline_label: rt.timeline_label ?? null,
      details_cache:
        (rt.details_cache as Record<string, unknown> | null) ?? null,
      this_week_actions:
        (rt.this_week_actions as Array<{
          action: string;
          stageName: string;
          stageNumber: number;
        }> | null) ?? null,
      this_week_actions_refresh_on:
        rt.this_week_actions_refresh_on?.toISOString() ?? null,
      generated_at: rt.generated_at?.toISOString() ?? null,
      last_refined_at: rt.last_refined_at?.toISOString() ?? null,
      refinement_count: rt.refinement_count,
      is_first_refinement_used: rt.is_first_refinement_used,
      trajectory_updated: rt.trajectory_updated,
      trajectory_update_changes:
        (rt.trajectory_update_changes as string[] | null) ?? null,
      sessions_count: rt.sessions_count ?? 0,
    },
    stages: snapStages,
  };
}

async function restoreTrajectoryFromPreviousSnapshot(
  trajectoryRowId: string,
  snap: TrajectorySnapshotV1,
  // Reset undoes roadmap CONTENT only. The weekly edit-lock must keep its
  // CURRENT (post-edit, pre-reset) values — restoring it from the snapshot
  // would also roll back the lock, letting the user immediately re-edit
  // again right after resetting. Caller passes the current pre-reset values.
  preserveLock: { lastRefinedAt: Date | null; isFirstRefinementUsed: boolean },
): Promise<void> {
  const db = getDb();
  const tr = snap.trajectoryRow;
  await db
    .delete(trajectoryStages)
    .where(eq(trajectoryStages.trajectory_id, trajectoryRowId));

  for (const st of snap.stages) {
    const [stageRow] = await db
      .insert(trajectoryStages)
      .values({
        trajectory_id: trajectoryRowId,
        stage_number: st.stageNumber,
        name: st.name.slice(0, 200),
        timeline_label: st.timelineLabel.slice(0, 120),
        milestone_count: st.milestones.length,
      })
      .returning({ id: trajectoryStages.id });
    const sid = stageRow!.id;
    for (const m of st.milestones) {
      const stParse = milestoneStatusSchema.safeParse(m.status);
      const msStatus = stParse.success ? stParse.data : 'not_started';
      await db.insert(trajectoryMilestones).values({
        stage_id: sid,
        trajectory_id: trajectoryRowId,
        milestone_order: m.milestoneOrder,
        name: m.name.slice(0, 200),
        description: (m.description ?? '').slice(0, 2000),
        rationale: m.rationale.slice(0, 2000),
        recommended_actions: m.recommendedActions.map((s) => s.slice(0, 500)),
        career_value_inr: Math.max(0, Math.floor(m.careerValueInr)),
        status: msStatus,
        completion_percent: Math.max(0, Math.min(100, m.completionPercent)),
      });
    }
    for (const sk of st.skills) {
      const skParse = skillStatusSchema.safeParse(sk.status);
      const skStatus = skParse.success ? skParse.data : 'pending';
      await db.insert(trajectorySkills).values({
        stage_id: sid,
        trajectory_id: trajectoryRowId,
        skill_name: sk.skillName.slice(0, 200),
        skill_key: sk.skillKey ?? null,
        status: skStatus,
      });
    }
  }

  const baseSet = {
    status: tr.status as (typeof careerTrajectories.$inferSelect)['status'],
    generation_id: tr.generation_id,
    selected_path_id: tr.selected_path_id,
    path_name: tr.path_name,
    match_score_pct: tr.match_score_pct,
    roi_indicator: tr.roi_indicator,
    salary_lpa: tr.salary_lpa,
    timeline_label: tr.timeline_label,
    details_cache: tr.details_cache ?? null,
    this_week_actions: tr.this_week_actions,
    this_week_actions_refresh_on: tr.this_week_actions_refresh_on
      ? new Date(tr.this_week_actions_refresh_on)
      : null,
    generated_at: tr.generated_at ? new Date(tr.generated_at) : null,
    // Deliberately NOT restored from the snapshot — keep the lock as it
    // currently stands (see preserveLock doc above), not the pre-edit value.
    last_refined_at: preserveLock.lastRefinedAt,
    refinement_count: tr.refinement_count,
    is_first_refinement_used: preserveLock.isFirstRefinementUsed,
    trajectory_updated: tr.trajectory_updated,
    trajectory_update_changes:
      tr.trajectory_update_changes === undefined
        ? null
        : tr.trajectory_update_changes,
    updated_at: new Date(),
  } satisfies Partial<(typeof careerTrajectories)['$inferInsert']>;

  await db
    .update(careerTrajectories)
    .set(
      typeof tr.sessions_count === 'number'
        ? { ...baseSet, sessions_count: tr.sessions_count }
        : baseSet,
    )
    .where(eq(careerTrajectories.id, trajectoryRowId));
}

export async function refineTrajectory(
  ctx: TrajectoryAuthContext,
  body: {
    freeTextRequest?: string;
    timelineMonths?: number;
    weeklyHours?: number;
    stages?: { id: string; name: string }[];
    skillPriorities?: { skill: string; priority: string }[];
    resetToOriginal?: boolean;
  },
) {
  const db = getDb();
  const refinementStatus = await getRefinementStatusDto(ctx);

  if (body.resetToOriginal) {
    assertCanRefine(refinementStatus);
    const [rt] = await db
      .select()
      .from(careerTrajectories)
      .where(eq(careerTrajectories.user_id, ctx.userId))
      .limit(1);
    if (!rt) throw new Error('no_trajectory');
    const snap = parsePreviousSnapshot(rt.previous_snapshot);
    if (!snap) throw new NoRefinementSnapshotError();
    await restoreTrajectoryFromPreviousSnapshot(rt.id, snap, {
      lastRefinedAt: rt.last_refined_at,
      isFirstRefinementUsed: rt.is_first_refinement_used,
    });
    return { kind: 'reset' as const, trajectoryId: formatTrajectoryId(rt.id) };
  }

  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  if (!(await hasFeature(plan, 'trajectoryRefinement'))) {
    throw new PlanCannotRefineError();
  }

  assertCanRefine(refinementStatus);

  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, ctx.userId))
    .limit(1);
  if (!rt) throw new Error('no_trajectory');
  if (!rt.selected_path_id || rt.status !== 'ready' || !rt.generation_id) {
    throw new TrajectoryNotReadyForRefineError();
  }

  const wasFirstRefinement = !rt.is_first_refinement_used;
  const preRefineSnapshot = await captureTrajectorySnapshotV1(rt);

  await db.insert(trajectoryRefinementLog).values({
    user_id: ctx.userId,
    trajectory_id: rt.id,
  });

  await db
    .update(careerTrajectories)
    .set({
      previous_snapshot: preRefineSnapshot as unknown as Record<
        string,
        unknown
      >,
      last_refined_at: new Date(),
      is_first_refinement_used: true,
      status: 'generating',
      refinement_count: sql`${careerTrajectories.refinement_count} + 1`,
      updated_at: new Date(),
      // Only persist when the caller actually included it — this is the
      // real, durable weekly-hours commitment (see the new column's
      // comment), not something to null out on a save that didn't touch it.
      ...(body.weeklyHours != null
        ? { weekly_hours_commitment: body.weeklyHours }
        : {}),
    })
    .where(eq(careerTrajectories.id, rt.id));

  const publicJobId = formatJobId();
  await db.insert(trajectoryGenerationJobs).values({
    public_job_id: publicJobId,
    generation_id: rt.generation_id,
    trajectory_id: rt.id,
    user_id: ctx.userId,
    kind: 'refine',
    status: 'queued',
    profile_snapshot: body as unknown as Record<string, unknown>,
    last_event_at: new Date(),
  });

  const profile = await loadProfileSnapshot(ctx.userId);
  await publishTrajectoryGen(ctx.userId, {
    type: 'progress',
    jobId: publicJobId,
    generationId: formatGenerationId(rt.generation_id),
    message: 'Refining your roadmap…',
    pct: 15,
  });

  await enqueueTrajectoryJob(
    {
      userId: ctx.userId,
      publicJobId,
      generationUuid: rt.generation_id,
      trajectoryId: rt.id,
      kind: 'refine',
      profileSnapshot: profile,
      preRefineSnapshot,
      refinementRequest: {
        freeTextRequest: body.freeTextRequest,
        timelineMonths: body.timelineMonths,
        weeklyHours: body.weeklyHours,
        stages: body.stages,
        skillPriorities: body.skillPriorities as
          | Array<{ skill: string; priority: 'priority' | 'normal' }>
          | undefined,
      },
    },
    bullMqJobIdFromPublicJobId(publicJobId),
  );

  const newRefinement = await getRefinementStatusDto(ctx);
  return {
    kind: 'accepted' as const,
    jobId: publicJobId,
    estimatedSeconds: 10,
    nextScreen: wasFirstRefinement ? ('dashboard' as const) : ('rise' as const),
    refinementStatus: newRefinement,
  };
}

export async function dismissTrajectoryUpdate(
  ctx: TrajectoryAuthContext,
): Promise<void> {
  const db = getDb();
  await db
    .update(careerTrajectories)
    .set({
      trajectory_updated: false,
      trajectory_update_changes: null,
      updated_at: new Date(),
    })
    .where(eq(careerTrajectories.user_id, ctx.userId));
}

export async function patchMilestone(
  ctx: TrajectoryAuthContext,
  externalMilestoneId: string,
  status: MilestoneStatus,
  evidence?: {
    evidenceLink?: string;
    evidenceNote?: string;
    skillRatings?: { skillKey: string; skillName?: string; rating: number }[];
  },
) {
  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  if (!(await hasFeature(plan, 'milestoneTracking'))) {
    throw new PulseInsightsNotAvailableError();
  }

  const db = getDb();
  const msId = parseMilestoneExternalId(externalMilestoneId);
  if (!msId) throw new Error('invalid_milestone');

  const [row] = await db
    .select()
    .from(trajectoryMilestones)
    .innerJoin(
      trajectoryStages,
      eq(trajectoryMilestones.stage_id, trajectoryStages.id),
    )
    .innerJoin(
      careerTrajectories,
      eq(trajectoryStages.trajectory_id, careerTrajectories.id),
    )
    .where(
      and(
        eq(trajectoryMilestones.id, msId),
        eq(careerTrajectories.user_id, ctx.userId),
      ),
    )
    .limit(1);

  if (!row) throw new Error('not_found');
  const milestoneRow = row.trajectory_milestones;
  const stageRow = row.trajectory_stages;
  const trajectoryTimelineLabel = row.user_trajectories.timeline_label;

  // Review action (status -> 'done') is the authoritative gate: a Riser must
  // finish every sub-task activity under this milestone first. This is the
  // system of record for that rule — the frontend's enabled-condition on the
  // Review button is a courtesy UX gate, not the source of truth.
  if (status === 'done') {
    const activityRows = await db
      .select({ status: trajectoryActivities.status })
      .from(trajectoryActivities)
      .where(eq(trajectoryActivities.milestone_id, msId));
    const allActivitiesDone = activityRows.every((a) => a.status === 'done');
    if (activityRows.length > 0 && !allActivitiesDone) {
      throw new MilestoneActivitiesIncompleteError();
    }
  }

  const COMPLETED_STATUSES = new Set(['done', 'already_known', 'not_relevant']);
  const newPct = COMPLETED_STATUSES.has(status)
    ? 100
    : milestoneRow.completion_percent;
  await db
    .update(trajectoryMilestones)
    .set({
      status,
      updated_at: new Date(),
      completion_percent: newPct,
      ...(evidence?.evidenceLink !== undefined ? { evidence_link: evidence.evidenceLink } : {}),
      ...(evidence?.evidenceNote !== undefined ? { evidence_note: evidence.evidenceNote } : {}),
    })
    .where(eq(trajectoryMilestones.id, msId));

  if (evidence?.skillRatings?.length) {
    await db
      .delete(trajectoryMilestoneSkillRatings)
      .where(eq(trajectoryMilestoneSkillRatings.milestone_id, msId));
    await db.insert(trajectoryMilestoneSkillRatings).values(
      evidence.skillRatings.map((r) => ({
        milestone_id: msId,
        // Free-text display/audit label for this table (see its own schema
        // comment) — fall back to the catalog key when the caller has no
        // separate display name.
        skill_name: r.skillName ?? r.skillKey,
        rating: r.rating,
      })),
    );

    // Feed the Riser's own self-rating into real user_skills proficiency,
    // keyed by the catalog skill_key (trajectory_activities.skill_key), which
    // is a different identifier space from the free-text skill_name above —
    // that's why skillKey is required on the input. 1-4 self-rating scale →
    // 0-3 proficiency scale: rating - 1. Tagged with a distinct source so it
    // stays traceable from the automatic activity-completion rollup, which
    // writes source: 'milestone' (see trajectory-activity-rollup.ts).
    // upsertUserSkillsMax only ever raises proficiency, never lowers it, so a
    // low self-rating can't undo a higher value already earned elsewhere.
    await upsertUserSkillsMax(
      ctx.userId,
      evidence.skillRatings.map((r) => ({
        skillKey: r.skillKey,
        proficiency: r.rating - 1,
        source: 'milestone_self_rating',
      })),
    ).catch((err: unknown) => {
      console.warn(
        '[user-skills] self-rating rollup failed for',
        ctx.userId,
        (err as Error).message,
      );
    });
  }

  // Close readiness loop: activity done → skill proficiency → next readiness.
  if (status === 'done' || status === 'already_known') {
    await completeMilestoneActivitiesAndRollup(ctx.userId, msId).catch(
      (err: unknown) => {
        console.warn(
          '[trajectory-activities] rollup failed for',
          msId,
          (err as Error).message,
        );
      },
    );
  }

  const stageMs = await db
    .select()
    .from(trajectoryMilestones)
    .where(eq(trajectoryMilestones.stage_id, stageRow.id));
  const stagePct = stageCompletionPct(
    stageMs.map((m) => ({
      status: m.status,
      completionPercent: m.completion_percent,
    })),
  );

  const allStagesList = await db
    .select()
    .from(trajectoryStages)
    .innerJoin(
      careerTrajectories,
      eq(trajectoryStages.trajectory_id, careerTrajectories.id),
    )
    .where(eq(careerTrajectories.user_id, ctx.userId));

  const stagePcts: number[] = [];
  for (const { trajectory_stages: s } of allStagesList) {
    const sms = await db
      .select()
      .from(trajectoryMilestones)
      .where(eq(trajectoryMilestones.stage_id, s.id));
    stagePcts.push(
      stageCompletionPct(
        sms.map((m) => ({
          status: m.status,
          completionPercent: m.completion_percent,
        })),
      ),
    );
  }
  const trajPct = trajectoryProgressPct(
    stagePcts.map((milestoneCompletion) => ({ milestoneCompletion })),
  );

  await publishTrajectoryUpd(ctx.userId, {
    type: 'milestone_updated',
    milestoneId: externalMilestoneId,
    stageId: stageRow.id,
    status,
    stageCompletionPct: stagePct,
    trajectoryProgressPct: trajPct,
  });

  const allM = await db
    .select()
    .from(trajectoryMilestones)
    .innerJoin(
      trajectoryStages,
      eq(trajectoryMilestones.stage_id, trajectoryStages.id),
    )
    .innerJoin(
      careerTrajectories,
      eq(trajectoryStages.trajectory_id, careerTrajectories.id),
    )
    .where(eq(careerTrajectories.user_id, ctx.userId));

  const allS = await db
    .select()
    .from(trajectorySkills)
    .innerJoin(
      trajectoryStages,
      eq(trajectorySkills.stage_id, trajectoryStages.id),
    )
    .innerJoin(
      careerTrajectories,
      eq(trajectoryStages.trajectory_id, careerTrajectories.id),
    )
    .where(eq(careerTrajectories.user_id, ctx.userId));

  const agg = aggregateTrajectoryStats({
    milestones: allM.map((r) => ({ status: r.trajectory_milestones.status })),
    skills: allS.map((r) => ({ status: r.trajectory_skills.status })),
    estCompletionMonths: parseTimelineLabelToMonths(trajectoryTimelineLabel),
  });

  await publishTrajectoryUpd(ctx.userId, {
    type: 'stats_updated',
    stats: {
      totalSkills: agg.totalSkills,
      skillsAcquired: agg.skillsAcquired,
      totalMilestones: agg.totalMilestones,
      milestonesDone: agg.milestonesDone,
      estCompletionMonths: agg.estCompletionMonths,
    },
  });

  // Refresh the cached ROI total and (only if it changed) emit roi_updated so
  // the dashboard ROI card updates live. Reuse the milestones already loaded
  // above — no extra query. This must not block the PATCH response: give the
  // recalc a 100ms head start, and if Redis is slow let it finish in the
  // background (well within the 5s freshness budget). A failed refresh is
  // swallowed — a stale cache self-heals on the next status change / TTL.
  const userMilestones = allM.map((r) => r.trajectory_milestones);
  const recalc = recalculateAndCacheRoi(ctx.userId, userMilestones).catch(
    (err: unknown) => {
      console.warn(
        '[roi-cache] recalc failed for',
        ctx.userId,
        (err as Error).message,
      );
    },
  );
  await Promise.race([
    recalc,
    new Promise<void>((resolve) => setTimeout(resolve, 100)),
  ]);

  return {
    id: externalMilestoneId,
    status,
    stageCompletionPct: stagePct,
    trajectoryProgressPct: trajPct,
    // Lets the caller decide which gamification event_type to fire (milestone
    // vs. the stage this milestone belongs to) without a second round trip —
    // true only when this specific update was the one that finished the stage.
    stageCompleted: status === 'done' && stagePct === 100,
    updatedAt: new Date().toISOString(),
  };
}

export async function patchSkill(
  ctx: TrajectoryAuthContext,
  body: { stageId: string; skill: string; status: SkillStatus },
) {
  const db = getDb();
  const [skRow] = await db
    .select()
    .from(trajectorySkills)
    .innerJoin(
      trajectoryStages,
      eq(trajectorySkills.stage_id, trajectoryStages.id),
    )
    .innerJoin(
      careerTrajectories,
      eq(trajectoryStages.trajectory_id, careerTrajectories.id),
    )
    .where(
      and(
        eq(trajectorySkills.stage_id, body.stageId),
        eq(trajectorySkills.skill_name, body.skill),
        eq(careerTrajectories.user_id, ctx.userId),
      ),
    )
    .limit(1);

  if (!skRow) throw new Error('not_found');

  await db
    .update(trajectorySkills)
    .set({ status: body.status, updated_at: new Date() })
    .where(eq(trajectorySkills.id, skRow.trajectory_skills.id));

  await publishTrajectoryUpd(ctx.userId, {
    type: 'skill_updated',
    stageId: body.stageId,
    skill: body.skill,
    status: body.status,
  });

  return {
    stageId: body.stageId,
    skill: body.skill,
    status: body.status,
    updatedAt: new Date().toISOString(),
  };
}

export class LegacyTrajectoryNotFoundError extends Error {
  constructor() { super('legacy_trajectory_not_found'); }
}

/**
 * Updates only the Lifter-owned `impact_goal` free-text field. `stages`/
 * milestones remain AI/Workers-team-generated and read-only from here — this
 * table's own schema comment documents it as "written entirely by AI/Workers
 * team"; impact_goal is the one Lifter-set exception (their personal impact
 * goal, analogous to a Riser's career_ambition), not a change to that boundary.
 */
export async function updateLegacyImpactGoal(
  ctx: TrajectoryAuthContext,
  impactGoal: string,
): Promise<void> {
  const db = getDb();
  const [updated] = await db
    .update(legacyTrajectories)
    .set({ impact_goal: impactGoal })
    .where(eq(legacyTrajectories.lifter_id, ctx.userId))
    .returning({ id: legacyTrajectories.id });
  // No row yet — the AI worker hasn't generated one (created after the Lifter's
  // first completed session). Nothing to attach a goal to until then.
  if (!updated) throw new LegacyTrajectoryNotFoundError();
}

export async function getLegacyTrajectory(ctx: TrajectoryAuthContext) {
  const db = getDb();
  if (!(ctx.userType === 'lifter' || ctx.userType === 'both')) {
    return { trajectory: null, status: 'ready' as const };
  }
  const [row] = await db
    .select()
    .from(legacyTrajectories)
    .where(eq(legacyTrajectories.lifter_id, ctx.userId))
    .limit(1);
  if (!row) return { trajectory: null, status: 'ready' as const };
  return {
    status: row.status,
    trajectory: {
      id: formatTrajectoryId(row.id),
      lifterId: ctx.userId,
      impactGoal: row.impact_goal ?? '',
      stages: (row.stages as unknown[]) ?? [],
      generatedAt: row.generated_at?.toISOString() ?? null,
    },
  };
}

export async function saveTrajectoryPacing(
  ctx: TrajectoryAuthContext,
  body: { weeklyHours: number; learningBudgetBand?: string },
): Promise<{ ok: true }> {
  const db = getDb();
  const [rt] = await db
    .select({
      id: careerTrajectories.id,
      details_cache: careerTrajectories.details_cache,
    })
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, ctx.userId))
    .limit(1);
  if (!rt) {
    throw new Error('no_trajectory');
  }
  const details =
    rt.details_cache && typeof rt.details_cache === 'object'
      ? { ...(rt.details_cache as Record<string, unknown>) }
      : {};
  if (body.learningBudgetBand) {
    details.learningBudgetBand = body.learningBudgetBand;
  }
  await db
    .update(careerTrajectories)
    .set({
      weekly_hours_commitment: body.weeklyHours,
      details_cache: details,
      updated_at: new Date(),
    })
    .where(eq(careerTrajectories.id, rt.id));
  return { ok: true };
}

export async function incrementJobFailures(
  publicJobId: string,
): Promise<number> {
  const db = getDb();
  const [row] = await db
    .update(trajectoryGenerationJobs)
    .set({
      consecutive_failures: sql`${trajectoryGenerationJobs.consecutive_failures} + 1`,
      updated_at: new Date(),
    })
    .where(eq(trajectoryGenerationJobs.public_job_id, publicJobId))
    .returning({ c: trajectoryGenerationJobs.consecutive_failures });
  return row?.c ?? 0;
}

export async function markJobStatus(
  publicJobId: string,
  status: 'processing' | 'completed' | 'failed' | 'escalated',
) {
  const db = getDb();
  await db
    .update(trajectoryGenerationJobs)
    .set({ status, updated_at: new Date(), last_event_at: new Date() })
    .where(eq(trajectoryGenerationJobs.public_job_id, publicJobId));
}
