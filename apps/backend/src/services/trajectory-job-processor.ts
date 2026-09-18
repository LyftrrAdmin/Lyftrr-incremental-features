import { and, asc, eq, sql } from 'drizzle-orm';
import pino from 'pino';
import { config } from '../config';
import { getDb } from '../db';
import { getRedisClient } from '../lib/redis';
import {
  careerTrajectories,
  skills,
  trajectoryGenerationJobs,
  trajectoryMilestones,
  trajectoryPathOptions,
  trajectoryRealityChecks,
  trajectoryRefinementLog,
  trajectoryRefinementPreviews,
  trajectorySkills,
  trajectoryStages,
} from '../db/schema';
import { dispatchNotification } from './notification-dispatch.service';
import {
  buildSkillLookupFromCatalog,
  getCatalogFromRedis,
  normalizeLookupToken,
} from './skills-catalog.service';
import { slugifySkillKey } from './skills-validation.service';
import {
  bullMqJobIdFromPublicJobId,
  formatGenerationId,
  formatJobId,
  formatTrajectoryId,
} from '../lib/trajectory-ids';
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
  captureTrajectorySnapshotV1,
  getRefinementStatusDto,
  loadProfileSnapshot,
  upsertRealityCheck,
  type TrajectoryPathOptionInsertFields,
} from './trajectory.service';
import {
  assertCanRefine,
  PlanCannotRefineError,
  PreviewExpiredError,
  PreviewNotFoundError,
  TrajectoryNotReadyForRefineError,
} from './trajectory-refinement';
import { planSlugSchema, type PlanSlug } from '../contracts/trajectory';
import { hasFeature } from '../lib/plan-features';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { resolveAndPersistProfileRoles } from './role-resolution.service';
import {
  coerceActionDetails,
  coerceActionGain,
  insertActivitiesForMilestone,
  proficiencyTargetToInt,
} from './trajectory-activity-rollup';
import {
  resolveCurrentStageIndex,
  stageCompletionPct,
  trajectoryProgressPct,
} from './trajectory-stats';
import { enqueueTrajectoryJob, type TrajectoryJobPayload } from '../workers/trajectory.queue';
import { withHydratedNearerGoal } from './reality-check-targets';
import { classifyJobError, isRetryableErrorCode } from './trajectory-error-codes';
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
    const rawSource = o['source'];
    const source = rawSource === 'ai' || rawSource === 'curated' ? rawSource : undefined;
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
      source,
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
  return parsed.success ? withHydratedNearerGoal(parsed.data) : null;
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
  model?: string,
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
      body: JSON.stringify(model ? { profile, model } : { profile }),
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
      dbId: st.id,
    });
  }
  return {
    catalogTrajectoryId: catalogId,
    detailsCache: (rt.details_cache as Record<string, unknown>) ?? {},
    stages: outStages,
  };
}

/**
 * Builds what the AI service should see for this refine — real stage
 * identity (by `dbId`) is resolved entirely here, in our own code, so the
 * AI (read-only, apps/AI) never has to understand renames or deletions; it
 * keeps seeing exactly the by-name contract it always has.
 *
 * - An incoming `{id, name}` whose `id` matches a real DB stage is sent to
 *   the AI under its CURRENT db name (never the possibly-renamed one) so the
 *   AI's own by-name matching keeps recognizing it as existing and leaves
 *   its real milestones/skills alone. The desired new name is recorded and
 *   overlaid onto the AI's response afterward — see `renameByDbName` below.
 * - An incoming id with no DB match (the frontend's synthetic
 *   `custom-<timestamp>` ids) is genuinely new — sent as an empty stub, same
 *   as before, so the AI's existing "stage needs content" enrichment fills
 *   it in.
 * - A real DB stage whose id is missing from the incoming list entirely was
 *   deleted by the user — simply excluded from what's sent, so it can never
 *   reappear in the AI's response or the final persisted payload.
 */
export function buildRefinementAiInput(
  refinement: TrajectoryJobPayload['refinementRequest'],
  current: CurrentTrajectoryForRefine,
): {
  stagesForAi: AiStageRow[];
  stageOrderForAi: string[] | undefined;
  renameByDbName: Map<string, string>;
} {
  const incomingStages = refinement?.stages ?? [];
  if (incomingStages.length === 0) {
    return {
      stagesForAi: current.stages,
      stageOrderForAi: undefined,
      renameByDbName: new Map(),
    };
  }

  const dbIdToStage = new Map(
    current.stages.filter((s) => s.dbId).map((s) => [s.dbId as string, s]),
  );
  const renameByDbName = new Map<string, string>();
  const keptDbIds = new Set<string>();
  const stageOrderForAi: string[] = [];
  const newStubsByName = new Map<string, AiStageRow>();

  for (const incoming of incomingStages) {
    const existing = dbIdToStage.get(incoming.id);
    if (existing) {
      keptDbIds.add(existing.dbId as string);
      const existingNameTrimmed = existing.name.trim();
      stageOrderForAi.push(existingNameTrimmed);
      const desired = incoming.name?.trim();
      if (desired && desired.toLowerCase() !== existingNameTrimmed.toLowerCase()) {
        renameByDbName.set(existingNameTrimmed.toLowerCase(), desired);
      }
    } else {
      const name = incoming.name?.trim();
      if (!name) continue;
      stageOrderForAi.push(name);
      if (!newStubsByName.has(name.toLowerCase())) {
        newStubsByName.set(name.toLowerCase(), {
          number: 0,
          name,
          timelineLabel: '',
          milestones: [],
          skills: [],
        });
      }
    }
  }

  const stagesForAi = current.stages
    .filter((s) => s.dbId && keptDbIds.has(s.dbId))
    .concat([...newStubsByName.values()])
    .map((s, i) => ({ ...s, number: i + 1 }));

  return { stagesForAi, stageOrderForAi, renameByDbName };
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

  const { stagesForAi, stageOrderForAi, renameByDbName } =
    buildRefinementAiInput(refinement, current);

  // `dbId` is backend-internal bookkeeping only — never leaves this process.
  const stagesForAiSanitized = stagesForAi.map(({ dbId: _dbId, ...rest }) => rest);

  const refinementForAi = {
    freeTextRequest: refinement?.freeTextRequest,
    timelineMonths: refinement?.timelineMonths,
    weeklyHours: refinement?.weeklyHours,
    stageOrder: stageOrderForAi,
    skillPriorities: refinement?.skillPriorities,
    resetToOriginal: refinement?.resetToOriginal,
  };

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
        refinementRequest: refinementForAi,
        currentTrajectory: {
          catalogTrajectoryId: current.catalogTrajectoryId,
          detailsCache: current.detailsCache,
          stages: stagesForAiSanitized,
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
    // Apply renames the AI never saw — it only ever operated on stable,
    // DB-original names for anything it should treat as existing.
    const renamedStages =
      renameByDbName.size === 0
        ? json.stages
        : json.stages.map((st) => {
            const desired = renameByDbName.get(st.name.trim().toLowerCase());
            return desired ? { ...st, name: desired } : st;
          });
    return {
      stages: renamedStages,
      detailsCache: json.detailsCache ?? {},
    };
  } catch (e) {
    log.warn({ event: 'trajectory.ai.refine_fetch_error', err: String(e) });
    return null;
  } finally {
    clearTimeout(t);
  }
}

const TERMINAL_MILESTONE_STATUSES = new Set(['done', 'already_known', 'not_relevant']);

/**
 * Whether a stage's milestones were ALREADY fully resolved before this
 * persist pass, judged purely from carried-over prior state (`_prevStatus`/
 * `_prevCompletionPercent`) — never from anything this same pass promotes.
 * Gates the "no tagged activities" auto-review_pending promotion below so a
 * later stage's freshly-generated milestones can't be force-completed before
 * the Riser has actually reached it (D117: a brand-new roadmap showed
 * "Progress 33%" while Stage 1 correctly read 0%, because an untouched
 * Stage 2/3 milestone was unconditionally stamped completion=100 at
 * generation time, regardless of stage order).
 */
export function stageAlreadyResolved(stage: AiMilestonesPayload['stages'][number]): boolean {
  if (stage.milestones.length === 0) return true;
  return stage.milestones.every((m) => {
    const row = m as AiMilestoneRow & {
      _prevStatus?: string;
      _prevCompletionPercent?: number;
    };
    const parsed = milestoneStatusSchema.safeParse(row._prevStatus);
    const prevStatus = parsed.success ? parsed.data : 'not_started';
    if (TERMINAL_MILESTONE_STATUSES.has(prevStatus)) return true;
    return (row._prevCompletionPercent ?? 0) >= 100;
  });
}

/** True when at least one milestone has a real recommendedActions checklist
 * but no taggedActivities to back it — i.e. it would render as a
 * "Preview only" checkbox list the Riser can see but never check off. */
function payloadNeedsEnrichment(payload: AiMilestonesPayload): boolean {
  return payload.stages.some((st) =>
    st.milestones.some((m) => {
      const row = m as AiMilestoneRow & { tagged_activities?: AiTaggedActivity[] };
      const tagged = row.taggedActivities ?? row.tagged_activities ?? [];
      const actions = m.recommendedActions ?? [];
      return actions.length > 0 && tagged.length === 0;
    }),
  );
}

/** Calls the AI service's derivation pipeline (the same one a fresh
 * generate-milestones LLM call already gets) to backfill taggedActivities
 * onto a payload that only has free-text recommendedActions — e.g. one
 * mapped from an existing catalog document, which has no derivation step of
 * its own (bff_trajectory_catalog.py never calls enrich_milestones_payload).
 * Best-effort: on any failure, returns the payload unchanged rather than
 * blocking the generation/refine it's part of — an un-enriched milestone
 * now correctly stays not_started/0% (see the removed auto-review_pending
 * shortcut above), which is an honest, acceptable degraded state. */
async function enrichMilestonesPayloadWithAi(
  payload: AiMilestonesPayload,
  catalogTrajectoryId: string | null,
  correlationId?: string,
): Promise<AiMilestonesPayload> {
  if (!catalogTrajectoryId || !payloadNeedsEnrichment(payload)) return payload;
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) return payload;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), aiInternalFetchTimeoutMs());
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Internal-Api-Key': key,
    };
    if (correlationId) headers['X-Correlation-Id'] = correlationId;
    const res = await fetch(`${base}/internal/trajectory/enrich-derivations`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        catalogTrajectoryId,
        stages: payload.stages,
        detailsCache: payload.detailsCache,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({ event: 'trajectory.ai.enrich_derivations_http_error', status: res.status });
      return payload;
    }
    const json = (await res.json()) as {
      stages?: AiStageRow[];
      detailsCache?: Record<string, unknown>;
    };
    if (!json.stages?.length) return payload;
    return { stages: json.stages, detailsCache: json.detailsCache ?? payload.detailsCache };
  } catch (e) {
    log.warn({ event: 'trajectory.ai.enrich_derivations_fetch_error', err: String(e) });
    return payload;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Fallback for when the AI's own derivation pipeline declines to tag a
 * milestone's actions at all (e.g. it queues them for editorial review
 * instead of guessing — see enrich-derivations' `derivation.editorial_queue`
 * log event). Rather than leave a real, AI-authored recommendedActions
 * checklist permanently un-checkable, tag each action with one of the
 * stage's own already-declared skills, resolved against our own skills
 * catalog (the same one onboarding's skill search uses). If a stage skill
 * genuinely isn't in the catalog under any alias, it's accepted as a new
 * unverified skill (verified=false) — the exact same acceptance pattern as
 * free-text skill entry at onboarding (resolveOrCreateProfileSkills in
 * skills-validation.service.ts): excluded from search/recommendations until
 * an admin promotes it, but real enough to tag and track an activity
 * against. Only truly un-sluggable text (symbols only, empty) still
 * resolves to nothing.
 */
// Below this length an alias is too generic to trust as a substring match
// (e.g. the 2-letter 'ts'/'js'/'ml' aliases in GLOBAL_SKILL_ALIASES would
// false-positive inside unrelated words).
const MIN_ALIAS_SUBSTRING_LEN = 4;

async function resolveSkillKeyForStageSkillName(
  db: ReturnType<typeof getDb>,
  name: string,
  lookup: Map<string, string>,
): Promise<string | null> {
  const normalizedName = normalizeLookupToken(name);
  if (!normalizedName) return null;
  const exact = lookup.get(normalizedName);
  if (exact) return exact;
  // AI-authored stage skill names are often compound/descriptive (e.g.
  // "Figma & Interaction Prototyping"), so an exact alias match rarely
  // hits — check whether a real catalog alias/key/label appears as a
  // substring of it instead (e.g. "figma" inside the compound name above).
  for (const [alias, key] of lookup) {
    if (alias.length >= MIN_ALIAS_SUBSTRING_LEN && normalizedName.includes(alias)) {
      return key;
    }
  }
  const label = name.trim();
  const slug = slugifySkillKey(label);
  if (!slug) return null;
  await db
    .insert(skills)
    .values({ key: slug, label, category: 'other', verified: false })
    .onConflictDoNothing();
  return slug;
}

async function synthesizeTaggedActivitiesFromRecommendedActions(
  db: ReturnType<typeof getDb>,
  stageSkills: { name: string; skillKey?: string }[],
  recommendedActions: string[],
): Promise<AiTaggedActivity[]> {
  if (recommendedActions.length === 0) return [];
  const redis = getRedisClient();
  const loaded = await getCatalogFromRedis(redis).catch(() => null);
  const lookup = loaded ? buildSkillLookupFromCatalog(loaded.catalog) : new Map<string, string>();
  const resolvedSkillKeys: string[] = [];
  for (const s of stageSkills) {
    const key = s.skillKey?.trim() || (await resolveSkillKeyForStageSkillName(db, s.name, lookup));
    if (key) resolvedSkillKeys.push(key);
  }
  if (resolvedSkillKeys.length === 0) return [];
  return recommendedActions.map((action, idx) => ({
    action,
    skillKey: resolvedSkillKeys[idx % resolvedSkillKeys.length]!,
  }));
}

export async function persistMilestonesPayload(
  db: ReturnType<typeof getDb>,
  trajectoryRowId: string,
  payload: AiMilestonesPayload,
  catalogTrajectoryId: string | null = null,
  correlationId?: string,
): Promise<void> {
  const enriched = await enrichMilestonesPayloadWithAi(payload, catalogTrajectoryId, correlationId);
  await db
    .delete(trajectoryStages)
    .where(eq(trajectoryStages.trajectory_id, trajectoryRowId));

  for (let stageIdx = 0; stageIdx < enriched.stages.length; stageIdx++) {
    const st = enriched.stages[stageIdx]!;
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
      let msStatus = stParsed.success ? stParsed.data : 'not_started';
      let completion = mRow._prevCompletionPercent ?? 0;
      if (msStatus === 'done') {
        completion = 100;
      }

      const taggedRaw =
        mRow.taggedActivities ??
        mRow.tagged_activities ??
        (m as AiMilestoneRow).taggedActivities ??
        [];
      let tagged = (Array.isArray(taggedRaw) ? taggedRaw : [])
        .map((t) => {
          const row = t as AiTaggedActivity & {
            skill_key?: string;
            action?: string;
          };
          return {
            action: String(row.action ?? '').trim(),
            skillKey: String(row.skillKey ?? row.skill_key ?? '').trim(),
            // Carried, not dropped. This map used to keep only action and
            // skillKey, so any structure the AI service authored died here.
            details: coerceActionDetails(row.details),
            gain: coerceActionGain(row.gain),
          };
        })
        .filter((t) => t.action && t.skillKey);

      // The AI's own derivation (via enrichMilestonesPayloadWithAi above)
      // can still legitimately decline to tag a milestone at all (its own
      // confidence gate, not a failure) — see
      // synthesizeTaggedActivitiesFromRecommendedActions's docstring. When
      // that happens but there's a real recommendedActions checklist, tag it
      // ourselves against the stage's own declared skills rather than leave
      // it permanently un-checkable.
      if (tagged.length === 0 && (m.recommendedActions ?? []).length > 0) {
        const synthesized = await synthesizeTaggedActivitiesFromRecommendedActions(
          db,
          st.skills,
          m.recommendedActions,
        );
        tagged = synthesized.map((t) => ({
          action: t.action,
          skillKey: t.skillKey,
          details: coerceActionDetails(t.details),
          gain: coerceActionGain(t.gain),
        }));
      }

      // Deliberately no "zero tagged activities -> auto review_pending"
      // shortcut here anymore (removed 2026-09-18). It force-completed any
      // milestone the AI returned with only recommendedActions (free-text
      // preview, no real trackable activities) — e.g. every catalog-sourced
      // milestone, which has never carried tagged activities (catalog
      // mapping has no derivation step) — silently marking it 100%/ready to
      // review despite an unchecked-and-uncheckable action list still
      // showing on screen. A milestone with nothing trackable now honestly
      // stays 'not_started'/0% until it genuinely gets real activities,
      // rather than lying about completion.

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
      const skRow = sk as { name: string; skillKey?: string; _prevSkillStatus?: string };
      const nm = skRow.name.trim().slice(0, 200);
      if (!nm) continue;
      const skParsed = skillStatusSchema.safeParse(skRow._prevSkillStatus);
      const skStatus = skParsed.success ? skParsed.data : 'pending';
      await db.insert(trajectorySkills).values({
        stage_id: sid,
        trajectory_id: trajectoryRowId,
        skill_name: nm,
        skill_key: skRow.skillKey?.trim() || null,
        status: skStatus,
      });
    }
  }

  const twRaw = enriched.detailsCache['thisWeekActions'];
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
    details_cache: enriched.detailsCache as Record<string, unknown>,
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
        data.model,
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

      // `data.autoSelectBestPath` no longer means "silently build the
      // roadmap with no human in the loop" -- it used to (see git history /
      // CHANGE_AUDIT.md's "wire up autoSelectBestPath" entry), but that
      // turned out to be its own bug: the Riser was shown what LOOKED like a
      // multi-card path picker (all options were still generated, stored,
      // and published on the wire) while the backend had already committed
      // one of them out from under them a moment earlier, via `selectPath()`
      // below. Confirmed live: adopting "Nearer Goal, Faster" for
      // "Financial Analyst -> CFO" (suggested nearer goal "FP&A Manager")
      // landed the Riser straight on the Rise dashboard with FP&A Manager
      // already marked as their trajectory, with no "Proceed" ever clicked --
      // the existing "already committed" redirect guards on
      // /trajectory/matches and /trajectory/detail (DRIFT-072/D199) fired
      // before the Riser could ever see or act on the cards.
      //
      // What THIS flag still legitimately does: suppress the fresh Reality
      // Check this new generation could otherwise trigger for the
      // just-adopted target, since that target was already vetted one Reality
      // Check ago -- re-showing another one for it is what caused the
      // original infinite-loop bug this flag was built to fix. It no longer
      // calls `selectPath()` -- the Riser still lands on a real path picker
      // and must explicitly proceed, same as any other generation.
      //
      // The `source === 'ai'` check on the best card is kept even though
      // it's no longer guarding an auto-select: a catalog ("curated") card
      // ending up "best" means the AI-generated card for this exact target
      // was missing, so the reality-check suppression below shouldn't
      // pretend this generation is a clean, fully-vetted result either.
      const bestIsAiRequested = pathPayloads[bestIdx]?.source === 'ai';
      const nearerGoalAlreadyVetted = !!data.autoSelectBestPath && bestIsAiRequested;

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
            source: p.source ?? null,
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

      // nearerGoalAlreadyVetted: this generation's target was JUST adopted
      // from a Reality Check's "Nearer Goal, Faster" suggestion -- it was
      // already vetted then, so this generation's own reality check must
      // never be shown for it. Pre-acknowledge it (in the DB, and by not
      // putting it on the wire at all here) BEFORE publishing "paths_ready",
      // so there's no window where a client could render a reality-check
      // modal for a generation that's about to skip straight past it anyway.
      // This does NOT skip the path picker itself -- see the docstring above
      // `nearerGoalAlreadyVetted` for why that used to happen and no longer
      // does.
      if (nearerGoalAlreadyVetted && realityCheck) {
        await db
          .update(trajectoryRealityChecks)
          .set({ acknowledged_at: new Date(), resolution: 'nearer_goal' })
          .where(eq(trajectoryRealityChecks.generation_id, data.generationUuid));
      }

      await publishTrajectoryGen(data.userId, {
        type: 'paths_ready',
        jobId: data.publicJobId,
        generationId: genIdStr,
        paths: pathsForSse,
        realityCheck: nearerGoalAlreadyVetted ? null : realityCheck,
      });

      await db
        .update(trajectoryGenerationJobs)
        .set({
          status: 'completed',
          updated_at: new Date(),
          last_event_at: new Date(),
        })
        .where(eq(trajectoryGenerationJobs.public_job_id, data.publicJobId));

      // Deliberately no auto-`selectPath()` here any more -- see the
      // docstring above `nearerGoalAlreadyVetted`. The Riser sees the same
      // multi-card path picker as any other generation and must explicitly
      // proceed with one before anything is committed.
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
      await persistMilestonesPayload(
        db,
        data.trajectoryId,
        aiPayload,
        current.catalogTrajectoryId,
        data.correlationId,
      );

      // A refine that changed the stage structure leaves This Week's
      // Missions referencing the old structure — persistMilestonesPayload
      // only bumps this_week_actions_refresh_on (marking it "fresh") when
      // the AI's own response happens to include a thisWeekActions block,
      // which a stage-edit-focused refine often doesn't. Force a real
      // regeneration against the new stages now, rather than leaving stale
      // content that a staleness-timer won't catch since the timestamp was
      // already bumped. Fire-and-forget: same non-blocking convention as
      // every other refreshThisWeekActions call site.
      void refreshThisWeekActions(data.userId).catch(() => undefined);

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
    } else if (data.kind === 'refine_preview') {
      // Generates and stores the proposed result WITHOUT touching the real
      // trajectory (no persistMilestonesPayload, no career_trajectories
      // update) — the whole point is the user reviews this before anything
      // real changes. Committing it later (trajectory.service.ts's
      // commitTrajectoryRefinementPreview) persists this exact stored
      // payload rather than calling the AI a second time, since its output
      // isn't deterministic.
      assertWithinDeadline(jobStarted);
      if (!data.refinementRequest || !data.preRefineSnapshot || !data.previewId) {
        throw new Error('refine_preview_job_invalid_payload');
      }
      await publishTrajectoryGen(data.userId, {
        type: 'progress',
        jobId: data.publicJobId,
        generationId: genIdStr,
        message: 'Preparing your preview…',
        pct: 45,
      });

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
        throw new Error('refine_preview_empty_payload');
      }
      assertWithinDeadline(jobStarted);
      attachProgressFromSnapshotToAiPayload(aiPayload, data.preRefineSnapshot);

      const { significant, changes } = classifyRefinementAgainstSnapshot(
        data.preRefineSnapshot,
        aiPayload,
      );
      const stageSummaries = aiPayload.stages.map((st) => {
        const oldStage = data.preRefineSnapshot!.stages.find(
          (s) => s.name.trim().toLowerCase() === st.name.trim().toLowerCase(),
        );
        return {
          name: st.name,
          milestoneCount: st.milestones.length,
          isNew: !oldStage,
        };
      });

      const PREVIEW_TTL_MS = 30 * 60 * 1000;
      await db.insert(trajectoryRefinementPreviews).values({
        id: data.previewId,
        user_id: data.userId,
        trajectory_id: data.trajectoryId,
        payload: aiPayload as unknown as Record<string, unknown>,
        summary: { significant, changes, stages: stageSummaries } as unknown as Record<
          string,
          unknown
        >,
        request: data.refinementRequest as unknown as Record<string, unknown>,
        expires_at: new Date(Date.now() + PREVIEW_TTL_MS),
      });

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

      if (!aiPayload?.stages?.length) {
        // Previously fell back to persistStubMilestones(), which wrote a
        // fully fabricated trajectory (invented stages/milestones/salary
        // figures) with status: 'ready' — indistinguishable from a real AI
        // success anywhere downstream. Throwing here instead routes through
        // the same retry/escalation machinery every other AI failure in
        // this job already uses (consecutive_failures counter, 'failed'/
        // 'escalated' SSE events, markCareerTrajectoryFailed) — the
        // frontend's existing error/"Try Again" states handle it correctly.
        throw new Error('milestones_ai_unavailable');
      }
      await persistMilestonesPayload(
        db,
        data.trajectoryId,
        aiPayload,
        catalogId,
        data.correlationId,
      );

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
    const errCode = classifyJobError(err);
    if (fails >= 3) {
      log.warn({
        event: 'trajectory.job.escalated',
        jobId: data.publicJobId,
        userId: data.userId,
        message: 'notifications_stub_email_backlog',
      });
      await db2
        .update(trajectoryGenerationJobs)
        .set({ status: 'escalated', error_code: errCode, updated_at: new Date() })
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
      .set({ status: 'failed', error_code: errCode, updated_at: new Date() })
      .where(eq(trajectoryGenerationJobs.public_job_id, data.publicJobId));
    await publishTrajectoryGen(data.userId, {
      type: 'failed',
      jobId: data.publicJobId,
      generationId: genIdStr,
      errorCode: errCode,
      retryable: isRetryableErrorCode(errCode),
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

/**
 * Called from the BullMQ Worker's own 'failed' event (trajectory.worker.ts) —
 * distinct from the try/catch above, which only runs when `processTrajectoryJob`
 * itself throws. This instead covers the worker PROCESS dying mid-job (crash,
 * OOM, redeploy) before that catch block ever gets a chance to run. Without
 * this, such a job's row stays at 'processing' and the user's trajectory stays
 * at 'generating' forever — no failure ever recorded, so nothing (not even a
 * retry) can ever get them unstuck. Guarded on the row still being
 * 'processing' so it's a no-op for the normal case, where the in-process catch
 * already moved it to 'failed'/'escalated'.
 */
export async function recoverStalledTrajectoryJob(
  data: TrajectoryJobPayload,
  err: unknown,
): Promise<void> {
  const db = getDb();
  const [row] = await db
    .update(trajectoryGenerationJobs)
    .set({
      status: 'failed',
      error_code: 'WORKER_CRASHED',
      consecutive_failures: sql`${trajectoryGenerationJobs.consecutive_failures} + 1`,
      updated_at: new Date(),
    })
    .where(
      and(
        eq(trajectoryGenerationJobs.public_job_id, data.publicJobId),
        eq(trajectoryGenerationJobs.status, 'processing'),
      ),
    )
    .returning({ id: trajectoryGenerationJobs.id });

  if (!row) return;

  log.error({
    event: 'trajectory.job.recovered_after_crash',
    jobId: data.publicJobId,
    userId: data.userId,
    err: String(err),
  });
  await markCareerTrajectoryFailed(data.trajectoryId);
  await publishTrajectoryGen(data.userId, {
    type: 'failed',
    jobId: data.publicJobId,
    generationId: formatGenerationId(data.generationUuid),
    errorCode: 'WORKER_CRASHED',
    retryable: true,
  });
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
  // Same deadline-aware budget as generate-milestones/generate-paths/refine
  // (previously a hardcoded 10s here) — the AI's schema-reflect retry loop
  // can legitimately take well over a minute before falling back internally,
  // and a too-short client timeout meant every real call aborted before the
  // AI could ever respond (confirmed live: 17/17 failures over 7 days, one
  // direct test returned 200 after 75.3s).
  const timer = setTimeout(() => ctrl.abort(), aiInternalFetchTimeoutMs());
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

/**
 * Returns whether the refresh actually produced fresh thisWeekActions.
 * `false` covers both "nothing to do yet" (no trajectory/stages) and a real
 * AI failure — callers that need to distinguish the two (the manual
 * regenerate endpoint) check `this_week_actions_refresh_failed_at` directly
 * rather than relying on this return value alone.
 */
export async function refreshThisWeekActions(userId: string): Promise<boolean> {
  const db = getDb();
  try {
    const [rt] = await db
      .select()
      .from(careerTrajectories)
      .where(eq(careerTrajectories.user_id, userId))
      .limit(1);

    if (!rt || rt.status !== 'ready') return false;

    const stageRows = await db
      .select()
      .from(trajectoryStages)
      .where(eq(trajectoryStages.trajectory_id, rt.id))
      .orderBy(asc(trajectoryStages.stage_number));

    if (stageRows.length === 0) return false;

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
    // across the dashboard/roadmap/trajectory/detail reads.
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

    // Only surface missions for the Riser's currently active stage — the AI
    // curation step can return items scoped to other (e.g. upcoming) stages,
    // which must not leak into "This Week's Missions".
    const currentStageActions = (actions ?? []).filter(
      (a) => a.stageNumber === currentStageNumber,
    );

    if (currentStageActions.length === 0) {
      // AI was reachable but returned nothing usable for the current stage —
      // a real failure worth letting the Riser retry manually rather than
      // silently leaving stale/empty missions until the next weekly attempt.
      await db
        .update(careerTrajectories)
        .set({ this_week_actions_refresh_failed_at: new Date() })
        .where(eq(careerTrajectories.id, rt.id));
      return false;
    }

    await db
      .update(careerTrajectories)
      .set({
        this_week_actions: currentStageActions,
        details_cache: {
          ...detailsCache,
          thisWeekActions: currentStageActions,
        },
        this_week_actions_refresh_on: new Date(),
        this_week_actions_refresh_failed_at: null,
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
    return true;
  } catch (err) {
    log.warn({
      event: 'trajectory.focus.refresh_error',
      userId,
      err: String(err),
    });
    try {
      await db
        .update(careerTrajectories)
        .set({ this_week_actions_refresh_failed_at: new Date() })
        .where(eq(careerTrajectories.user_id, userId));
    } catch {
      // Best-effort — the refresh already failed; don't let a secondary DB
      // error here mask the real one or throw out of a fire-and-forget call.
    }
    return false;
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

// ─── Refine preview / commit ────────────────────────────────────────────────
// Any refine request that would actually regenerate content (a new/renamed
// stage, or a free-text request) goes through a preview first: generated
// once by the AI here (kind: 'refine_preview' above), reviewed by the Riser,
// then committed byte-for-byte below — never re-calling the AI, since its
// output isn't deterministic and the Riser must get exactly what they saw.

export async function createTrajectoryRefinementPreview(
  ctx: TrajectoryAuthContext,
  body: {
    freeTextRequest?: string;
    timelineMonths?: number;
    weeklyHours?: number;
    stages?: { id: string; name: string }[];
    skillPriorities?: { skill: string; priority: string }[];
  },
): Promise<{ previewId: string; estimatedSeconds: number }> {
  const db = getDb();
  const refinementStatus = await getRefinementStatusDto(ctx);

  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  if (!(await hasFeature(plan, 'trajectoryRefinement'))) throw new PlanCannotRefineError();
  // Gate at preview time too — no point spending an AI call on a preview
  // the caller won't be allowed to commit anyway. Generating a preview
  // does NOT itself consume a refinement/cooldown slot; only commit does,
  // exactly like today's direct refine.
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
  const generationId = rt.generation_id;

  const preRefineSnapshot = await captureTrajectorySnapshotV1(rt);
  const previewId = formatJobId();
  const profile = await loadProfileSnapshot(ctx.userId);

  // Status polling looks up this row when the preview result is not ready
  // yet. Without it, GET /refine/preview/:id 404s for the whole job and the
  // UI stays on "Generating your preview…".
  await db.insert(trajectoryGenerationJobs).values({
    public_job_id: previewId,
    generation_id: generationId,
    trajectory_id: rt.id,
    user_id: ctx.userId,
    kind: 'refine_preview',
    status: 'queued',
    profile_snapshot: body as unknown as Record<string, unknown>,
    last_event_at: new Date(),
  });

  await publishTrajectoryGen(ctx.userId, {
    type: 'progress',
    jobId: previewId,
    generationId: formatGenerationId(generationId),
    message: 'Preparing your preview…',
    pct: 10,
  });

  await enqueueTrajectoryJob(
    {
      userId: ctx.userId,
      publicJobId: previewId,
      generationUuid: rt.generation_id,
      trajectoryId: rt.id,
      kind: 'refine_preview',
      previewId,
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
    bullMqJobIdFromPublicJobId(previewId),
  );

  return { previewId, estimatedSeconds: 10 };
}

export type RefinementPreviewStatus =
  | { status: 'pending' }
  | {
      status: 'ready';
      previewId: string;
      summary: Record<string, unknown>;
      expiresAt: string;
    }
  | { status: 'expired' }
  | { status: 'failed' };

export async function getTrajectoryRefinementPreviewStatus(
  ctx: TrajectoryAuthContext,
  previewId: string,
): Promise<RefinementPreviewStatus> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(trajectoryRefinementPreviews)
    .where(
      and(
        eq(trajectoryRefinementPreviews.id, previewId),
        eq(trajectoryRefinementPreviews.user_id, ctx.userId),
      ),
    )
    .limit(1);
  if (row) {
    if (row.expires_at.getTime() < Date.now()) return { status: 'expired' };
    return {
      status: 'ready',
      previewId: row.id,
      summary: row.summary,
      expiresAt: row.expires_at.toISOString(),
    };
  }

  const [job] = await db
    .select()
    .from(trajectoryGenerationJobs)
    .where(eq(trajectoryGenerationJobs.public_job_id, previewId))
    .limit(1);
  if (!job || job.user_id !== ctx.userId) throw new PreviewNotFoundError();
  if (job.status === 'failed' || job.status === 'escalated' || job.status === 'completed') {
    // Completed without a preview row means the worker finished but did not
    // persist a reviewable result — treat as failed so the UI can stop polling.
    return { status: 'failed' };
  }
  return { status: 'pending' };
}

export async function commitTrajectoryRefinementPreview(
  ctx: TrajectoryAuthContext,
  previewId: string,
): Promise<{ trajectoryId: string }> {
  const db = getDb();
  const refinementStatus = await getRefinementStatusDto(ctx);
  // Re-checked here, not just at preview time — time has passed since the
  // preview was generated, and the caller's refine allowance could have
  // changed (e.g. the monthly cap or cooldown window) in the meantime.
  assertCanRefine(refinementStatus);

  const [row] = await db
    .select()
    .from(trajectoryRefinementPreviews)
    .where(
      and(
        eq(trajectoryRefinementPreviews.id, previewId),
        eq(trajectoryRefinementPreviews.user_id, ctx.userId),
      ),
    )
    .limit(1);
  if (!row) throw new PreviewNotFoundError();
  if (row.expires_at.getTime() < Date.now()) {
    await db
      .delete(trajectoryRefinementPreviews)
      .where(eq(trajectoryRefinementPreviews.id, previewId));
    throw new PreviewExpiredError();
  }

  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.id, row.trajectory_id))
    .limit(1);
  if (!rt) throw new Error('no_trajectory');

  const preRefineSnapshot = await captureTrajectorySnapshotV1(rt);
  const aiPayload = row.payload as unknown as AiMilestonesPayload;
  const request = row.request as { weeklyHours?: number };

  let catalogTrajectoryId: string | null = null;
  if (rt.selected_path_id) {
    const [opt] = await db
      .select({ catalog_trajectory_id: trajectoryPathOptions.catalog_trajectory_id })
      .from(trajectoryPathOptions)
      .where(eq(trajectoryPathOptions.id, rt.selected_path_id))
      .limit(1);
    catalogTrajectoryId = opt?.catalog_trajectory_id?.trim() || null;
  }

  await db.insert(trajectoryRefinementLog).values({
    user_id: ctx.userId,
    trajectory_id: rt.id,
  });

  await db
    .update(careerTrajectories)
    .set({
      previous_snapshot: preRefineSnapshot as unknown as Record<string, unknown>,
      last_refined_at: new Date(),
      is_first_refinement_used: true,
      refinement_count: sql`${careerTrajectories.refinement_count} + 1`,
      updated_at: new Date(),
      ...(request.weeklyHours != null
        ? { weekly_hours_commitment: request.weeklyHours }
        : {}),
    })
    .where(eq(careerTrajectories.id, rt.id));

  await persistMilestonesPayload(db, rt.id, aiPayload, catalogTrajectoryId);
  void refreshThisWeekActions(ctx.userId).catch(() => undefined);

  const { significant, changes } = classifyRefinementAgainstSnapshot(
    preRefineSnapshot,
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
      .where(eq(careerTrajectories.id, rt.id));
    await dispatchNotification({
      userId: ctx.userId,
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
      .where(eq(careerTrajectories.id, rt.id));
  }

  await db
    .delete(trajectoryRefinementPreviews)
    .where(eq(trajectoryRefinementPreviews.id, previewId));

  return { trajectoryId: formatTrajectoryId(rt.id) };
}
