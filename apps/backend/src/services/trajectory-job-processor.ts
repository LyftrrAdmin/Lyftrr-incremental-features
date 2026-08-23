import { and, asc, eq, sql } from 'drizzle-orm';
import pino from 'pino';
import { config } from '../config';
import { getDb } from '../db';
import { getRedisClient } from '../lib/redis';
import {
  careerTrajectories,
  trajectoryGenerationJobs,
  trajectoryMilestones,
  trajectoryPathOptions,
  trajectorySkills,
  trajectoryStages,
} from '../db/schema';
import { dispatchNotification } from './notification-dispatch.service';
import { formatGenerationId, formatTrajectoryId } from '../lib/trajectory-ids';
import {
  effortLevelSchema,
  milestoneStatusSchema,
  skillStatusSchema,
  realityCheckSchema,
  type RealityCheck,
} from '../contracts/trajectory';
import { publishTrajectoryGen, publishTrajectoryUpd } from './trajectory-redis';
import {
  attachProgressFromSnapshotToAiPayload,
  type AiMilestoneRow,
  type AiMilestonesPayload,
  type AiSkillToDevelop,
  type AiStageRow,
  type AiTaggedActivity,
} from './trajectory-snapshot';
import { classifyRefinementAgainstSnapshot } from './trajectory-change';
import {
  buildPathOptionsForSse,
  loadProfileSnapshot,
  upsertRealityCheck,
  type TrajectoryPathOptionInsertFields,
} from './trajectory.service';
import { resolveAndPersistProfileRoles } from './role-resolution.service';
import {
  insertActivitiesForMilestone,
  proficiencyTargetToInt,
} from './trajectory-activity-rollup';
import {
  resolveCurrentStageIndex,
  stageCompletionPct,
  trajectoryProgressPct,
} from './trajectory-stats';
import type { TrajectoryJobPayload } from '../workers/trajectory.queue';
import type { z } from 'zod';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'trajectory-job-processor' },
});

/** Margin so HTTP abort fires before ``assertWithinDeadline`` using ``TRAJECTORY_JOB_DEADLINE_MS``. */
const AI_FETCH_DEADLINE_MARGIN_MS = 5_000;

function aiInternalFetchTimeoutMs(): number {
  return Math.max(
    1_000,
    config.TRAJECTORY_JOB_DEADLINE_MS - AI_FETCH_DEADLINE_MARGIN_MS,
  );
}

// `dataConfidenceScore` is storage-only (persisted for a future signal, no
// contract/frontend consumer yet) so it's kept off the shared `PathOpt`
// contract type and widened on locally instead.
type AiPathInput = TrajectoryPathOptionInsertFields & {
  dataConfidenceScore?: number | null;
};

type CurrentTrajectoryForRefine = {
  catalogTrajectoryId: string | null;
  detailsCache: Record<string, unknown>;
  stages: AiStageRow[];
};

function parseEffort(raw: string): z.infer<typeof effortLevelSchema> {
  const p = effortLevelSchema.safeParse(raw);
  return p.success ? p.data : 'medium';
}

function normalizeAiPaths(
  raw: unknown,
  profile: TrajectoryJobPayload['profileSnapshot'],
): AiPathInput[] {
  const paths = (raw as { paths?: unknown }).paths;
  if (!Array.isArray(paths) || paths.length === 0) return [];
  const out: AiPathInput[] = [];
  for (const row of paths) {
    if (!row || typeof row !== 'object') continue;
    const o = row as Record<string, unknown>;
    const catalogTrajectoryId =
      typeof o['catalogTrajectoryId'] === 'string'
        ? o['catalogTrajectoryId']
        : undefined;
    const pathName = String(o['pathName'] ?? '');
    if (!pathName) continue;
    const rawConfidence = Number(o['dataConfidenceScore']);
    const dataConfidenceScore = Number.isFinite(rawConfidence)
      ? Math.max(0, Math.min(1, rawConfidence))
      : null;
    out.push({
      pathName,
      matchScorePct: Number(o['matchScorePct'] ?? 80),
      isBestMatch: Boolean(o['isBestMatch']),
      roiIndicator: String(o['roiIndicator'] ?? '—'),
      salaryLpa: String(o['salaryLpa'] ?? '—'),
      timelineLabel: String(o['timelineLabel'] ?? ''),
      skillGapCount: Math.max(0, Number(o['skillGapCount'] ?? 0)),
      effortLevel: parseEffort(String(o['effortLevel'] ?? 'medium')),
      whyThisPath:
        typeof o['whyThisPath'] === 'string' ? o['whyThisPath'] : undefined,
      isSelected: Boolean(o['isSelected']),
      catalogTrajectoryId,
      dataConfidenceScore,
    });
  }
  if (out.length === 0) return [];
  let bestIdx = out.findIndex((p) => p.isBestMatch);
  if (bestIdx < 0) bestIdx = 0;
  return out.map((p, i) => ({ ...p, isBestMatch: i === bestIdx }));
}

/**
 * AI PR #120 (apps/AI/, not yet merged) adds `realityCheck` alongside `paths`.
 * Validated via the shared contract rather than hand-picked fields, since this
 * is a rich nested object, not a flat per-item whitelist like normalizeAiPaths.
 * Absent/malformed -> null (no reality check surfaced), never a hard failure —
 * this is a supplementary signal, not required for paths to work.
 */
export function normalizeRealityCheck(raw: unknown): RealityCheck | null {
  const parsed = realityCheckSchema.safeParse(
    (raw as { realityCheck?: unknown } | null)?.realityCheck,
  );
  return parsed.success ? parsed.data : null;
}

interface FetchedPaths {
  paths: AiPathInput[];
  realityCheck: RealityCheck | null;
}

/**
 * Never fabricates a fallback path — a genuinely unreachable/misconfigured/
 * malformed AI response throws, so it reaches the job's real failure
 * pipeline (retry → escalate → failed SSE event) instead of faking scores.
 */
async function fetchPathsFromAi(
  profile: TrajectoryJobPayload['profileSnapshot'],
  correlationId?: string,
): Promise<FetchedPaths> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) {
    throw new Error('ai_service_unconfigured');
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), aiInternalFetchTimeoutMs());
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Internal-Api-Key': key,
    };
    if (correlationId) headers['X-Correlation-Id'] = correlationId;
    const res = await fetch(`${base}/internal/trajectory/generate-paths`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ profile }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({ event: 'trajectory.ai.paths_http_error', status: res.status });
      throw new Error('ai_service_http_error');
    }
    const json = (await res.json()) as { paths?: unknown; realityCheck?: unknown };
    const normalized = normalizeAiPaths(json, profile);
    if (!normalized.length) {
      log.warn({ event: 'trajectory.ai.paths_empty_response' });
      throw new Error('ai_service_empty_response');
    }
    return { paths: normalized, realityCheck: normalizeRealityCheck(json) };
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('ai_service_')) throw e;
    log.warn({ event: 'trajectory.ai.paths_fetch_error', err: String(e) });
    throw new Error('ai_service_unreachable');
  } finally {
    clearTimeout(t);
  }
}

async function fetchMilestonesFromAi(
  catalogTrajectoryId: string,
  profile: TrajectoryJobPayload['profileSnapshot'],
  correlationId?: string,
): Promise<AiMilestonesPayload | null> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key || !catalogTrajectoryId) return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), aiInternalFetchTimeoutMs());
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Internal-Api-Key': key,
    };
    if (correlationId) headers['X-Correlation-Id'] = correlationId;
    const res = await fetch(`${base}/internal/trajectory/generate-milestones`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ catalogTrajectoryId, profile }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({
        event: 'trajectory.ai.milestones_http_error',
        status: res.status,
      });
      return null;
    }
    const json = (await res.json()) as {
      stages?: AiStageRow[];
      detailsCache?: Record<string, unknown>;
    };
    if (!json.stages?.length) return null;
    return {
      stages: json.stages,
      detailsCache: json.detailsCache ?? {},
    };
  } catch (e) {
    log.warn({ event: 'trajectory.ai.milestones_fetch_error', err: String(e) });
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function loadCurrentTrajectoryForRefine(
  db: ReturnType<typeof getDb>,
  data: TrajectoryJobPayload,
): Promise<CurrentTrajectoryForRefine> {
  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.id, data.trajectoryId))
    .limit(1);
  if (!rt?.selected_path_id) {
    throw new Error('refine_missing_selection');
  }
  const [opt] = await db
    .select()
    .from(trajectoryPathOptions)
    .where(eq(trajectoryPathOptions.id, rt.selected_path_id))
    .limit(1);
  const catalogId = opt?.catalog_trajectory_id?.trim() ?? null;
  const stagesDb = await db
    .select()
    .from(trajectoryStages)
    .where(eq(trajectoryStages.trajectory_id, data.trajectoryId))
    .orderBy(asc(trajectoryStages.stage_number));

  const outStages: AiStageRow[] = [];
  for (const st of stagesDb) {
    const ms = await db
      .select()
      .from(trajectoryMilestones)
      .where(eq(trajectoryMilestones.stage_id, st.id))
      .orderBy(asc(trajectoryMilestones.milestone_order));
    const sk = await db
      .select()
      .from(trajectorySkills)
      .where(eq(trajectorySkills.stage_id, st.id));
    outStages.push({
      number: st.stage_number,
      name: st.name,
      timelineLabel: st.timeline_label,
      milestones: ms.map((m) => ({
        sortOrder: m.milestone_order,
        name: m.name,
        description: m.description ?? '',
        rationale: m.rationale,
        recommendedActions: (m.recommended_actions as string[]) ?? [],
        careerValueInr: m.career_value_inr,
      })),
      skills: sk.map((s) => ({ name: s.skill_name })),
      blockers: st.blockers ?? [],
    });
  }
  return {
    catalogTrajectoryId: catalogId,
    detailsCache: (rt.details_cache as Record<string, unknown>) ?? {},
    stages: outStages,
  };
}

async function fetchRefinedTrajectoryFromAi(
  profile: TrajectoryJobPayload['profileSnapshot'],
  refinement: TrajectoryJobPayload['refinementRequest'],
  current: CurrentTrajectoryForRefine,
  correlationId?: string,
): Promise<AiMilestonesPayload | null> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) return null;

  // Inject custom stage names (present in stageOrder but not in DB) as stub stages
  // so the AI's title_to_stage lookup finds them without requiring AI-layer changes.
  const existingNames = new Set(
    current.stages.map((s) => s.name.trim().toLowerCase()),
  );
  const augmentedStages: AiStageRow[] = [...current.stages];
  for (const stageName of refinement?.stageOrder ?? []) {
    if (stageName && !existingNames.has(stageName.trim().toLowerCase())) {
      augmentedStages.push({
        number: augmentedStages.length + 1,
        name: stageName.trim(),
        timelineLabel: '',
        milestones: [],
        skills: [],
      });
    }
  }

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), aiInternalFetchTimeoutMs());
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Internal-Api-Key': key,
    };
    if (correlationId) headers['X-Correlation-Id'] = correlationId;
    const res = await fetch(`${base}/internal/trajectory/refine`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        profile,
        refinementRequest: refinement,
        currentTrajectory: {
          catalogTrajectoryId: current.catalogTrajectoryId,
          detailsCache: current.detailsCache,
          stages: augmentedStages,
        },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({
        event: 'trajectory.ai.refine_http_error',
        status: res.status,
      });
      return null;
    }
    const json = (await res.json()) as {
      stages?: AiStageRow[];
      detailsCache?: Record<string, unknown>;
    };
    if (!json.stages?.length) return null;
    return {
      stages: json.stages,
      detailsCache: json.detailsCache ?? {},
    };
  } catch (e) {
    log.warn({ event: 'trajectory.ai.refine_fetch_error', err: String(e) });
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function persistMilestonesPayload(
  db: ReturnType<typeof getDb>,
  trajectoryRowId: string,
  payload: AiMilestonesPayload,
): Promise<void> {
  await db
    .delete(trajectoryStages)
    .where(eq(trajectoryStages.trajectory_id, trajectoryRowId));

  for (let stageIdx = 0; stageIdx < payload.stages.length; stageIdx++) {
    const st = payload.stages[stageIdx]!;
    const milestoneCount = st.milestones.length;
    const [stageRow] = await db
      .insert(trajectoryStages)
      .values({
        trajectory_id: trajectoryRowId,
        stage_number: stageIdx + 1,
        name: st.name.slice(0, 200),
        timeline_label: st.timelineLabel.slice(0, 120),
        milestone_count: milestoneCount,
        blockers: st.blockers ?? [],
      })
      .returning({ id: trajectoryStages.id });
    const sid = stageRow!.id;

    let sortOrder = 0;
    for (const m of st.milestones) {
      sortOrder += 1;
      const mRow = m as AiMilestoneRow & {
        _prevStatus?: string;
        _prevCompletionPercent?: number;
        taggedActivities?: AiTaggedActivity[];
        skillsToDevelop?: AiSkillToDevelop[];
        tagged_activities?: AiTaggedActivity[];
        skills_to_develop?: AiSkillToDevelop[];
      };
      const stParsed = milestoneStatusSchema.safeParse(mRow._prevStatus);
      const msStatus = stParsed.success ? stParsed.data : 'not_started';
      let completion = mRow._prevCompletionPercent ?? 0;
      if (msStatus === 'done') {
        completion = 100;
      }
      const [msInserted] = await db
        .insert(trajectoryMilestones)
        .values({
          stage_id: sid,
          trajectory_id: trajectoryRowId,
          milestone_order: m.sortOrder ?? sortOrder,
          name: m.name.slice(0, 200),
          description: m.description.slice(0, 2000),
          rationale: m.rationale.slice(0, 2000),
          recommended_actions: (m.recommendedActions ?? []).map((s) =>
            s.slice(0, 500),
          ),
          career_value_inr: Math.max(0, Math.floor(m.careerValueInr)),
          status: msStatus,
          completion_percent: Math.max(0, Math.min(100, completion)),
        })
        .returning({ id: trajectoryMilestones.id });

      const taggedRaw =
        mRow.taggedActivities ??
        mRow.tagged_activities ??
        (m as AiMilestoneRow).taggedActivities ??
        [];
      const developRaw =
        mRow.skillsToDevelop ??
        mRow.skills_to_develop ??
        (m as AiMilestoneRow).skillsToDevelop ??
        [];
      const skillTargets = new Map<string, number>();
      for (const sk of developRaw) {
        const key = String(
          (sk as AiSkillToDevelop).skillKey ??
            (sk as { skill_key?: string }).skill_key ??
            '',
        ).trim();
        if (!key) continue;
        skillTargets.set(
          key,
          proficiencyTargetToInt(
            (sk as AiSkillToDevelop).proficiencyTarget ??
              (sk as { proficiency_target?: string }).proficiency_target,
          ),
        );
      }
      const tagged = (Array.isArray(taggedRaw) ? taggedRaw : [])
        .map((t) => {
          const row = t as AiTaggedActivity & {
            skill_key?: string;
            action?: string;
          };
          return {
            action: String(row.action ?? '').trim(),
            skillKey: String(row.skillKey ?? row.skill_key ?? '').trim(),
          };
        })
        .filter((t) => t.action && t.skillKey);
      if (msInserted && tagged.length > 0) {
        await insertActivitiesForMilestone(
          trajectoryRowId,
          msInserted.id,
          tagged,
          skillTargets,
        );
      }
    }
    for (const sk of st.skills) {
      const skRow = sk as { name: string; _prevSkillStatus?: string };
      const nm = skRow.name.trim().slice(0, 200);
      if (!nm) continue;
      const skParsed = skillStatusSchema.safeParse(skRow._prevSkillStatus);
      const skStatus = skParsed.success ? skParsed.data : 'pending';
      await db.insert(trajectorySkills).values({
        stage_id: sid,
        trajectory_id: trajectoryRowId,
        skill_name: nm,
        status: skStatus,
      });
    }
  }

  const twRaw = payload.detailsCache['thisWeekActions'];
  const trajectoryUpdate: {
    status: 'ready';
    generated_at: Date;
    details_cache: Record<string, unknown>;
    this_week_actions_refresh_on: Date;
    updated_at: Date;
    this_week_actions?: Array<{
      action: string;
      stageName: string;
      stageNumber: number;
    }>;
  } = {
    status: 'ready',
    generated_at: new Date(),
    details_cache: payload.detailsCache as Record<string, unknown>,
    this_week_actions_refresh_on: new Date(),
    updated_at: new Date(),
  };
  if (Array.isArray(twRaw)) {
    trajectoryUpdate.this_week_actions = twRaw as Array<{
      action: string;
      stageName: string;
      stageNumber: number;
    }>;
  }

  await db
    .update(careerTrajectories)
    .set(trajectoryUpdate)
    .where(eq(careerTrajectories.id, trajectoryRowId));
}

async function persistStubMilestones(
  db: ReturnType<typeof getDb>,
  data: TrajectoryJobPayload,
): Promise<void> {
  await db
    .delete(trajectoryStages)
    .where(eq(trajectoryStages.trajectory_id, data.trajectoryId));

  const [stage] = await db
    .insert(trajectoryStages)
    .values({
      trajectory_id: data.trajectoryId,
      stage_number: 1,
      name: 'Foundation',
      timeline_label: '0-6 months',
      milestone_count: 2,
    })
    .returning({ id: trajectoryStages.id });

  const sid = stage!.id;
  await db.insert(trajectoryMilestones).values([
    {
      stage_id: sid,
      trajectory_id: data.trajectoryId,
      milestone_order: 1,
      name: 'Volunteer for tech lead on next project',
      description: 'Step up as tech lead on an upcoming project.',
      rationale: 'Builds leadership credibility.',
      recommended_actions: ['Talk to your manager', 'Pick a pilot project'],
      career_value_inr: 500_000,
      status: 'not_started',
      completion_percent: 0,
    },
    {
      stage_id: sid,
      trajectory_id: data.trajectoryId,
      milestone_order: 2,
      name: 'Weekly 1:1s with two team members',
      description: 'Structured 1:1 habit for people management.',
      rationale: 'Predicts team health and EM readiness.',
      career_value_inr: 300_000,
      status: 'not_started',
      completion_percent: 0,
    },
  ]);

  await db.insert(trajectorySkills).values([
    {
      stage_id: sid,
      trajectory_id: data.trajectoryId,
      skill_name: 'People Management',
      status: 'pending',
    },
    {
      stage_id: sid,
      trajectory_id: data.trajectoryId,
      skill_name: 'Stakeholder Communication',
      status: 'pending',
    },
  ]);

  const detailsCache = {
    skillGaps: [
      { name: 'People Management', criticality: 'critical' },
      { name: 'Product Thinking', criticality: 'important' },
    ],
    yearByYear: [
      { label: 'Year 1', salaryLpa: '22-28', growthPct: 15 },
      { label: 'Year 2', salaryLpa: '30-40', growthPct: 40 },
    ],
    skillProgress: [
      { skill: 'People Management', acquiredPct: 40, etaLabel: '~3 months' },
      { skill: 'Product Thinking', acquiredPct: 70, etaLabel: '~1 month' },
    ],
    thisWeekActions: [
      {
        action: 'Take on tech lead role',
        stageName: 'Foundation',
        stageNumber: 1,
      },
      {
        action: 'Start 1-on-1s with 2 juniors',
        stageName: 'Foundation',
        stageNumber: 1,
      },
    ],
  };

  await db
    .update(careerTrajectories)
    .set({
      status: 'ready',
      generated_at: new Date(),
      details_cache: detailsCache as unknown as Record<string, unknown>,
      this_week_actions: detailsCache.thisWeekActions,
      this_week_actions_refresh_on: new Date(),
      updated_at: new Date(),
    })
    .where(eq(careerTrajectories.id, data.trajectoryId));
}

function assertWithinDeadline(startedAt: number): void {
  if (Date.now() - startedAt > config.TRAJECTORY_JOB_DEADLINE_MS) {
    throw new Error('trajectory_job_deadline_exceeded');
  }
}

export async function processTrajectoryJob(
  data: TrajectoryJobPayload,
): Promise<void> {
  const jobStarted = Date.now();
  const db = getDb();
  await db
    .update(trajectoryGenerationJobs)
    .set({
      status: 'processing',
      started_at: new Date(),
      updated_at: new Date(),
    })
    .where(eq(trajectoryGenerationJobs.public_job_id, data.publicJobId));

  const retryingTimer = setTimeout(() => {
    void publishTrajectoryGen(data.userId, {
      type: 'retrying',
      jobId: data.publicJobId,
      generationId: formatGenerationId(data.generationUuid),
      message: "This is taking longer than expected — we're still trying",
    });
  }, 30_000);

  const genIdStr = formatGenerationId(data.generationUuid);

  try {
    if (data.kind === 'generate_paths') {
      assertWithinDeadline(jobStarted);
      await publishTrajectoryGen(data.userId, {
        type: 'progress',
        jobId: data.publicJobId,
        generationId: genIdStr,
        message: 'Analyzing your career data…',
        pct: 15,
      });
      await new Promise((r) => setTimeout(r, 300));
      assertWithinDeadline(jobStarted);
      await publishTrajectoryGen(data.userId, {
        type: 'progress',
        jobId: data.publicJobId,
        generationId: genIdStr,
        message: 'Mapping skill gaps…',
        pct: 40,
      });

      await resolveAndPersistProfileRoles(data.userId);
      const freshSnapshot = await loadProfileSnapshot(data.userId);
      data.profileSnapshot = { ...data.profileSnapshot, ...freshSnapshot };

      const { paths: pathPayloads, realityCheck } = await fetchPathsFromAi(
        data.profileSnapshot,
        data.correlationId,
      );
      assertWithinDeadline(jobStarted);
      await db
        .delete(trajectoryPathOptions)
        .where(
          and(
            eq(trajectoryPathOptions.user_id, data.userId),
            eq(trajectoryPathOptions.generation_id, data.generationUuid),
          ),
        );

      let bestIdx = pathPayloads.findIndex((p) => p.isBestMatch);
      if (bestIdx < 0) bestIdx = 0;

      const inserted: { id: string }[] = [];
      for (let i = 0; i < pathPayloads.length; i++) {
        const p = pathPayloads[i]!;
        const [row] = await db
          .insert(trajectoryPathOptions)
          .values({
            user_id: data.userId,
            generation_id: data.generationUuid,
            path_name: p.pathName,
            match_score_pct: p.matchScorePct,
            is_best_match: i === bestIdx,
            roi_indicator: p.roiIndicator,
            salary_lpa: p.salaryLpa,
            timeline_label: p.timelineLabel,
            skill_gap_count: p.skillGapCount,
            effort_level: p.effortLevel,
            why_this_path: p.whyThisPath ?? '',
            is_selected: false,
            catalog_trajectory_id: p.catalogTrajectoryId ?? null,
            data_confidence_score: p.dataConfidenceScore ?? null,
            start_level_id: freshSnapshot.resolved_current_level_id ?? null,
            target_level_id: freshSnapshot.resolved_target_level_id ?? null,
          })
          .returning({ id: trajectoryPathOptions.id });
        inserted.push({ id: row!.id });
      }

      const pathsForSse = buildPathOptionsForSse(
        inserted,
        pathPayloads,
        bestIdx,
        genIdStr,
      );

      if (realityCheck) {
        await upsertRealityCheck(data.userId, data.generationUuid, realityCheck);
      }

      await publishTrajectoryGen(data.userId, {
        type: 'paths_ready',
        jobId: data.publicJobId,
        generationId: genIdStr,
        paths: pathsForSse,
        realityCheck,
      });

      await db
        .update(trajectoryGenerationJobs)
        .set({
          status: 'completed',
          updated_at: new Date(),
          last_event_at: new Date(),
        })
        .where(eq(trajectoryGenerationJobs.public_job_id, data.publicJobId));
    } else if (data.kind === 'refine') {
      assertWithinDeadline(jobStarted);
      if (!data.refinementRequest || !data.preRefineSnapshot) {
        throw new Error('refine_job_invalid_payload');
      }
      await publishTrajectoryGen(data.userId, {
        type: 'progress',
        jobId: data.publicJobId,
        generationId: genIdStr,
        message: 'Adjusting your roadmap…',
        pct: 45,
      });
      await new Promise((r) => setTimeout(r, 200));

      const current = await loadCurrentTrajectoryForRefine(db, data);
      let aiPayload = await fetchRefinedTrajectoryFromAi(
        data.profileSnapshot,
        data.refinementRequest,
        current,
        data.correlationId,
      );
      if (!aiPayload?.stages?.length && current.stages.length) {
        aiPayload = {
          stages: current.stages,
          detailsCache: { ...current.detailsCache },
        };
      }
      if (!aiPayload?.stages?.length) {
        throw new Error('refine_empty_payload');
      }
      assertWithinDeadline(jobStarted);
      attachProgressFromSnapshotToAiPayload(aiPayload, data.preRefineSnapshot);
      await persistMilestonesPayload(db, data.trajectoryId, aiPayload);

      const { significant, changes } = classifyRefinementAgainstSnapshot(
        data.preRefineSnapshot,
        aiPayload,
      );
      if (significant && changes.length > 0) {
        await db
          .update(careerTrajectories)
          .set({
            trajectory_updated: true,
            trajectory_update_changes: changes,
            updated_at: new Date(),
          })
          .where(eq(careerTrajectories.id, data.trajectoryId));
        await dispatchNotification({
          userId: data.userId,
          type: 'trajectory_updated',
          payload: { message: 'Your career trajectory was updated.', changes },
        });
      } else {
        await db
          .update(careerTrajectories)
          .set({
            trajectory_updated: false,
            trajectory_update_changes: null,
            updated_at: new Date(),
          })
          .where(eq(careerTrajectories.id, data.trajectoryId));
      }

      await publishTrajectoryGen(data.userId, {
        type: 'complete',
        jobId: data.publicJobId,
        generationId: genIdStr,
        trajectoryId: formatTrajectoryId(data.trajectoryId),
      });

      await db
        .update(trajectoryGenerationJobs)
        .set({
          status: 'completed',
          updated_at: new Date(),
          last_event_at: new Date(),
        })
        .where(eq(trajectoryGenerationJobs.public_job_id, data.publicJobId));
    } else if (data.kind === 'generate_milestones') {
      assertWithinDeadline(jobStarted);
      await publishTrajectoryGen(data.userId, {
        type: 'progress',
        jobId: data.publicJobId,
        generationId: genIdStr,
        message: 'Generating detailed roadmap from catalog…',
        pct: 55,
      });
      await new Promise((r) => setTimeout(r, 200));

      let catalogId: string | null = null;
      if (data.pathOptionId) {
        const [optRow] = await db
          .select()
          .from(trajectoryPathOptions)
          .where(eq(trajectoryPathOptions.id, data.pathOptionId))
          .limit(1);
        catalogId = optRow?.catalog_trajectory_id ?? null;
      }

      const aiPayload =
        catalogId != null
          ? await fetchMilestonesFromAi(
              catalogId,
              data.profileSnapshot,
              data.correlationId,
            )
          : null;
      assertWithinDeadline(jobStarted);

      if (aiPayload?.stages?.length) {
        await persistMilestonesPayload(db, data.trajectoryId, aiPayload);
      } else {
        await persistStubMilestones(db, data);
      }

      await publishTrajectoryGen(data.userId, {
        type: 'complete',
        jobId: data.publicJobId,
        generationId: genIdStr,
        trajectoryId: formatTrajectoryId(data.trajectoryId),
      });

      await db
        .update(trajectoryGenerationJobs)
        .set({
          status: 'completed',
          updated_at: new Date(),
          last_event_at: new Date(),
        })
        .where(eq(trajectoryGenerationJobs.public_job_id, data.publicJobId));
    }

    clearTimeout(retryingTimer);
  } catch (err) {
    clearTimeout(retryingTimer);
    log.error({
      event: 'trajectory.job.error',
      err: String(err),
      jobId: data.publicJobId,
    });
    const db2 = getDb();
    const [row] = await db2
      .update(trajectoryGenerationJobs)
      .set({
        consecutive_failures: sql`${trajectoryGenerationJobs.consecutive_failures} + 1`,
        updated_at: new Date(),
        last_event_at: new Date(),
      })
      .where(eq(trajectoryGenerationJobs.public_job_id, data.publicJobId))
      .returning({ c: trajectoryGenerationJobs.consecutive_failures });

    const fails = row?.c ?? 1;
    const errCode =
      String(err).includes('trajectory_job_deadline_exceeded') ||
      String(err).includes('abort')
        ? 'GEMINI_TIMEOUT'
        : 'PROCESSING_ERROR';
    if (fails >= 3) {
      log.warn({
        event: 'trajectory.job.escalated',
        jobId: data.publicJobId,
        userId: data.userId,
        message: 'notifications_stub_email_backlog',
      });
      await db2
        .update(trajectoryGenerationJobs)
        .set({ status: 'escalated', updated_at: new Date() })
        .where(eq(trajectoryGenerationJobs.public_job_id, data.publicJobId));
      await publishTrajectoryGen(data.userId, {
        type: 'escalated',
        jobId: data.publicJobId,
        generationId: genIdStr,
        message:
          "We've saved your profile and will email you when your trajectory is ready.",
      });
      return;
    }
    await db2
      .update(trajectoryGenerationJobs)
      .set({ status: 'failed', updated_at: new Date() })
      .where(eq(trajectoryGenerationJobs.public_job_id, data.publicJobId));
    await publishTrajectoryGen(data.userId, {
      type: 'failed',
      jobId: data.publicJobId,
      generationId: genIdStr,
      errorCode: errCode,
      retryable: true,
    });
    await markCareerTrajectoryFailed(data.trajectoryId);
    throw err;
  }
}

async function markCareerTrajectoryFailed(
  trajectoryRowId: string,
): Promise<void> {
  const db = getDb();
  await db
    .update(careerTrajectories)
    .set({ status: 'failed', updated_at: new Date() })
    .where(eq(careerTrajectories.id, trajectoryRowId));
}

type ThisWeekAction = {
  action: string;
  stageName: string;
  stageNumber: number;
};

/** Milestone statuses the user has dismissed — treated as resolved/closed throughout. */
const DISMISSED_STATUSES = new Set(['already_known', 'not_relevant']);

/** How old thisWeekActions can be before a background refresh is triggered on page load. */
const FOCUS_STALE_DAYS = 7;

/**
 * Call this on any API read that returns thisWeekActions.
 * If the actions are missing or older than FOCUS_STALE_DAYS, kicks off a
 * background refresh so the SSE focus_updated event updates the page live.
 * Returns immediately — never blocks the HTTP response.
 */
export function maybeStaleFocusRefresh(
  userId: string,
  refreshOn: Date | null | undefined,
): void {
  const isStale =
    !refreshOn ||
    Date.now() - refreshOn.getTime() > FOCUS_STALE_DAYS * 24 * 60 * 60 * 1000;
  if (isStale) {
    void refreshThisWeekActions(userId).catch(() => {});
  }
}

async function fetchCurateFocusFromAi(payload: {
  profile: Record<string, unknown>;
  stages: unknown[];
  detailsCache: Record<string, unknown>;
  pace: {
    currentStageNumber: number;
    trajectoryProgressPct: number;
    sessionsCount: number;
  };
}): Promise<ThisWeekAction[] | null> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(`${base}/internal/trajectory/curate-focus`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Api-Key': key,
      },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({ event: 'trajectory.focus.ai_http_error', status: res.status });
      return null;
    }
    const json = (await res.json()) as { thisWeekActions?: unknown };
    if (
      !Array.isArray(json.thisWeekActions) ||
      json.thisWeekActions.length === 0
    ) {
      return null;
    }
    return json.thisWeekActions as ThisWeekAction[];
  } catch (e) {
    log.warn({ event: 'trajectory.focus.ai_fetch_error', err: String(e) });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function refreshThisWeekActions(userId: string): Promise<void> {
  try {
    const db = getDb();

    const [rt] = await db
      .select()
      .from(careerTrajectories)
      .where(eq(careerTrajectories.user_id, userId))
      .limit(1);

    if (!rt || rt.status !== 'ready') return;

    const stageRows = await db
      .select()
      .from(trajectoryStages)
      .where(eq(trajectoryStages.trajectory_id, rt.id))
      .orderBy(asc(trajectoryStages.stage_number));

    if (stageRows.length === 0) return;

    const aiStages: unknown[] = [];
    const stagePcts: number[] = [];

    for (const st of stageRows) {
      const milestones = await db
        .select()
        .from(trajectoryMilestones)
        .where(eq(trajectoryMilestones.stage_id, st.id))
        .orderBy(asc(trajectoryMilestones.milestone_order));

      const skills = await db
        .select()
        .from(trajectorySkills)
        .where(eq(trajectorySkills.stage_id, st.id));

      const pct = stageCompletionPct(
        milestones.map((m) => ({
          status: m.status,
          completionPercent: m.completion_percent,
        })),
      );
      stagePcts.push(pct);

      aiStages.push({
        number: st.stage_number,
        name: st.name,
        timelineLabel: st.timeline_label,
        milestones: milestones.map((m) => ({
          name: m.name,
          status: DISMISSED_STATUSES.has(m.status) ? 'done' : m.status,
          recommendedActions: (m.recommended_actions as string[]) ?? [],
        })),
        skills: skills.map((s) => ({ name: s.skill_name })),
      });
    }

    // Same "first incomplete stage, else the last stage" convention used
    // across the dashboard/roadmap/trajectory-detail reads.
    const currentStageNumber =
      stageRows[
        resolveCurrentStageIndex(
          stagePcts.map((pct) => ({ completionPct: pct })),
        )
      ]!.stage_number;

    const trajPct = trajectoryProgressPct(
      stagePcts.map((milestoneCompletion) => ({ milestoneCompletion })),
    );

    const profile = await loadProfileSnapshot(userId);
    const detailsCache = (rt.details_cache as Record<string, unknown>) ?? {};

    const { thisWeekActions: _stale, ...detailsCacheForAi } = detailsCache;

    const actions = await fetchCurateFocusFromAi({
      profile: profile as unknown as Record<string, unknown>,
      stages: aiStages,
      detailsCache: detailsCacheForAi,
      pace: {
        currentStageNumber,
        trajectoryProgressPct: trajPct,
        sessionsCount: rt.sessions_count ?? 0,
      },
    });

    if (!actions || actions.length === 0) return;

    // Only surface missions for the Riser's currently active stage — the AI
    // curation step can return items scoped to other (e.g. upcoming) stages,
    // which must not leak into "This Week's Missions".
    const currentStageActions = actions.filter(
      (a) => a.stageNumber === currentStageNumber,
    );

    if (currentStageActions.length === 0) return;

    await db
      .update(careerTrajectories)
      .set({
        this_week_actions: currentStageActions,
        details_cache: {
          ...detailsCache,
          thisWeekActions: currentStageActions,
        },
        this_week_actions_refresh_on: new Date(),
        updated_at: new Date(),
      })
      .where(eq(careerTrajectories.id, rt.id));

    await publishTrajectoryUpd(userId, {
      type: 'focus_updated',
      thisWeekActions: currentStageActions,
    });

    log.info({
      event: 'trajectory.focus.refreshed',
      userId,
      actionCount: currentStageActions.length,
    });
  } catch (err) {
    log.warn({
      event: 'trajectory.focus.refresh_error',
      userId,
      err: String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// scoped-recalc — recalculate one stage after milestone done / already_known / not_relevant
// ---------------------------------------------------------------------------

type ScopedRecalcTrigger =
  | 'milestone_done'
  | 'skill_acquired'
  | 'session_completed'
  | 'manual';

async function fetchScopedRecalcFromAi(payload: {
  profile: Record<string, unknown>;
  scope: { stageNumber: number; stageName: string };
  trigger: ScopedRecalcTrigger;
  currentTrajectory: Record<string, unknown>;
  eventContext?: { milestoneName?: string };
}): Promise<{
  stage: Record<string, unknown>;
  detailsCachePatch: Record<string, unknown>;
} | null> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60_000);
  try {
    const res = await fetch(`${base}/internal/trajectory/scoped-recalc`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Api-Key': key,
      },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({
        event: 'trajectory.scoped_recalc.ai_http_error',
        status: res.status,
      });
      return null;
    }
    const json = (await res.json()) as {
      stage?: unknown;
      detailsCachePatch?: unknown;
    };
    if (!json.stage || typeof json.stage !== 'object') return null;
    return {
      stage: json.stage as Record<string, unknown>,
      detailsCachePatch:
        (json.detailsCachePatch as Record<string, unknown>) ?? {},
    };
  } catch (e) {
    log.warn({
      event: 'trajectory.scoped_recalc.ai_fetch_error',
      err: String(e),
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseMilestoneUuid(externalId: string): string | null {
  if (!externalId.startsWith('ms_')) return null;
  const hex = externalId.slice(3);
  if (hex.length !== 32) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Recalculate one stage after a milestone is marked already_known / not_relevant.
 * Calls POST /internal/trajectory/scoped-recalc, then updates milestone
 * recommended_actions, stage timeline_label, and details_cache in the DB.
 * curate-focus (not this function) is the sole owner of this_week_actions updates.
 */
/**
 * Shared core of scoped-recalc, given a stage already decided by the caller —
 * `runScopedRecalc` (milestone dismissal) and `triggerScopedRecalcForSessionFeedback`
 * (session feedback) both resolve their own "which stage" logic, then hand off here.
 */
async function applyScopedRecalc(
  userId: string,
  rt: typeof careerTrajectories.$inferSelect,
  stageRow: typeof trajectoryStages.$inferSelect,
  trigger: ScopedRecalcTrigger,
  eventContext: { milestoneName?: string } = {},
): Promise<void> {
  const db = getDb();

  // Build full currentTrajectory with live milestone statuses
  const stageRows = await db
    .select()
    .from(trajectoryStages)
    .where(eq(trajectoryStages.trajectory_id, rt.id))
    .orderBy(asc(trajectoryStages.stage_number));

  const currentStages: unknown[] = [];
  for (const st of stageRows) {
    const ms = await db
      .select()
      .from(trajectoryMilestones)
      .where(eq(trajectoryMilestones.stage_id, st.id))
      .orderBy(asc(trajectoryMilestones.milestone_order));
    const sk = await db
      .select()
      .from(trajectorySkills)
      .where(eq(trajectorySkills.stage_id, st.id));

    currentStages.push({
      number: st.stage_number,
      name: st.name,
      timelineLabel: st.timeline_label,
      milestones: ms.map((m) => ({
        sortOrder: m.milestone_order,
        name: m.name,
        status: DISMISSED_STATUSES.has(m.status) ? 'done' : m.status,
        description: m.description ?? '',
        rationale: m.rationale,
        recommendedActions: (m.recommended_actions as string[]) ?? [],
        careerValueInr: m.career_value_inr,
      })),
      skills: sk.map((s) => ({ name: s.skill_name })),
    });
  }

  const profile = await loadProfileSnapshot(userId);
  const detailsCache = (rt.details_cache as Record<string, unknown>) ?? {};

  const result = await fetchScopedRecalcFromAi({
    profile: profile as unknown as Record<string, unknown>,
    scope: { stageNumber: stageRow.stage_number, stageName: stageRow.name },
    trigger,
    currentTrajectory: { stages: currentStages, detailsCache },
    eventContext,
  });

  if (!result) return;

  const { stage: updatedStage, detailsCachePatch } = result;

  // Update milestone recommended_actions by name-matching
  const aiMilestones =
    (updatedStage['milestones'] as
      | Array<Record<string, unknown>>
      | undefined) ?? [];
  const norm = (s: string) => s.trim().toLowerCase();

  const stageMilestones = await db
    .select()
    .from(trajectoryMilestones)
    .where(eq(trajectoryMilestones.stage_id, stageRow.id));

  for (const dbMs of stageMilestones) {
    const aiMs = aiMilestones.find(
      (m) => norm(String(m['name'] ?? '')) === norm(dbMs.name),
    );
    if (!aiMs) continue;
    const newActions = Array.isArray(aiMs['recommendedActions'])
      ? (aiMs['recommendedActions'] as string[])
      : Array.isArray(aiMs['recommended_actions'])
        ? (aiMs['recommended_actions'] as string[])
        : null;
    if (newActions) {
      await db
        .update(trajectoryMilestones)
        .set({ recommended_actions: newActions, updated_at: new Date() })
        .where(eq(trajectoryMilestones.id, dbMs.id));
    }
  }

  // Update stage timeline_label if AI returned one
  const newTimelineLabel =
    typeof updatedStage['timelineLabel'] === 'string'
      ? updatedStage['timelineLabel']
      : typeof updatedStage['timeline_label'] === 'string'
        ? updatedStage['timeline_label']
        : null;
  if (newTimelineLabel) {
    await db
      .update(trajectoryStages)
      .set({ timeline_label: newTimelineLabel })
      .where(eq(trajectoryStages.id, stageRow.id));
  }

  // Merge detailsCachePatch into career_trajectories.details_cache.
  // curate-focus is the sole owner of this_week_actions and focus_updated SSE;
  // scoped-recalc only stores its patch in the cache so curate-focus can read it
  // on the next run.
  if (Object.keys(detailsCachePatch).length > 0) {
    await db
      .update(careerTrajectories)
      .set({
        details_cache: { ...detailsCache, ...detailsCachePatch },
        updated_at: new Date(),
      })
      .where(eq(careerTrajectories.id, rt.id));
  }

  log.info({
    event: 'trajectory.scoped_recalc.done',
    userId,
    stageNumber: stageRow.stage_number,
    trigger,
  });
}

export async function runScopedRecalc(
  userId: string,
  externalMilestoneId: string,
  status: string,
): Promise<void> {
  if (!DISMISSED_STATUSES.has(status)) return;

  try {
    const db = getDb();
    const msUuid = parseMilestoneUuid(externalMilestoneId);
    if (!msUuid) return;

    // Load milestone → stage → trajectory row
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
          eq(trajectoryMilestones.id, msUuid),
          eq(careerTrajectories.user_id, userId),
        ),
      )
      .limit(1);

    if (!row || row.user_trajectories.status !== 'ready') return;

    await applyScopedRecalc(
      userId,
      row.user_trajectories,
      row.trajectory_stages,
      'manual',
      { milestoneName: row.trajectory_milestones.name },
    );
  } catch (err) {
    log.warn({
      event: 'trajectory.scoped_recalc.error',
      userId,
      err: String(err),
    });
  }
}

// 1 hour, per P3-SYS-01.1's AC — collapses multiple feedback submissions in quick
// succession into a single recalculation rather than one per submission.
const SCOPED_RECALC_SESSION_COOLDOWN_SECONDS = 60 * 60;

/**
 * Type-2 trigger for P3-SYS-01.1: recalculates the Riser's current active stage
 * after session feedback signals something actually changed — see
 * feedback.service.ts's submitFeedback, which only calls this when result_tags
 * indicates real movement (improved_skills/got_unstuck/gained_clarity), not on
 * every feedback submission. There's no schema link from a session to a specific
 * milestone/stage (sessions only FK to service_offerings, which only carry a
 * broad category enum) — recalculating "the current stage" is the same
 * fallback-to-broad-scope this function already uses when a milestone doesn't
 * pin down anything more specific, using the same "first stage below 100%
 * completion, else the last stage" convention as refreshThisWeekActions above.
 */
export async function triggerScopedRecalcForSessionFeedback(
  userId: string,
): Promise<void> {
  try {
    const redis = getRedisClient();
    const cooldownKey = `scoped_recalc_session_cooldown:${userId}`;
    const acquired = await redis.set(
      cooldownKey,
      '1',
      'EX',
      SCOPED_RECALC_SESSION_COOLDOWN_SECONDS,
      'NX',
    );
    if (!acquired) return;

    const db = getDb();
    const [rt] = await db
      .select()
      .from(careerTrajectories)
      .where(eq(careerTrajectories.user_id, userId))
      .limit(1);
    if (!rt || rt.status !== 'ready') return;

    const stageRows = await db
      .select()
      .from(trajectoryStages)
      .where(eq(trajectoryStages.trajectory_id, rt.id))
      .orderBy(asc(trajectoryStages.stage_number));
    if (stageRows.length === 0) return;

    const stagePcts: { stage: (typeof stageRows)[number]; completionPct: number }[] =
      [];
    for (const st of stageRows) {
      const milestones = await db
        .select()
        .from(trajectoryMilestones)
        .where(eq(trajectoryMilestones.stage_id, st.id));
      const pct = stageCompletionPct(
        milestones.map((m) => ({
          status: m.status,
          completionPercent: m.completion_percent,
        })),
      );
      stagePcts.push({ stage: st, completionPct: pct });
    }
    const currentStage = stagePcts[resolveCurrentStageIndex(stagePcts)]!.stage;

    await applyScopedRecalc(userId, rt, currentStage, 'session_completed');
  } catch (err) {
    log.warn({
      event: 'trajectory.scoped_recalc.session_trigger_error',
      userId,
      err: String(err),
    });
  }
}
