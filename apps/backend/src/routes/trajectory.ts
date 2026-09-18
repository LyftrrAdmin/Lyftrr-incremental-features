import { Router, type Request, type Response } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { sendValidationError } from '../lib/api-errors';
import {
  authenticateTrajectoryRequest,
  requireLifterOrBoth,
  requireRiserOrBoth,
} from '../middleware/trajectory-auth';
import { businessLogger } from '../lib/business-log';
import { config } from '../config';
import {
  createTrajectoryGenSubscriber,
  trajectoryGenChannel,
  trajectoryUpdChannel,
} from '../services/trajectory-redis';
import {
  getFullTrajectory,
  getLegacyTrajectory,
  updateLegacyImpactGoal,
  LegacyTrajectoryNotFoundError,
  getPathsResponse,
  getRefinementStatusDto,
  dismissTrajectoryUpdate,
  resolveRealityCheck,
  RealityCheckNotFoundError,
  RealityCheckNoSuggestionError,
  patchMilestone,
  patchSkill,
  postGenerate,
  refineTrajectory,
  regenerateTrajectoryForNewGoal,
  retryTrajectoryGeneration,
  selectPath,
  GenerationInProgressError,
  MilestoneActivitiesIncompleteError,
  NoTrajectoryToRetryError,
  PulseInsightsNotAvailableError,
  TrajectoryNotRetryableError,
  saveTrajectoryPacing,
} from '../services/trajectory.service';
import {
  refreshThisWeekActions,
  runScopedRecalc,
  maybeStaleFocusRefresh,
  createTrajectoryRefinementPreview,
  getTrajectoryRefinementPreviewStatus,
  commitTrajectoryRefinementPreview,
} from '../services/trajectory-job-processor';
import {
  activityStatusSchema,
  changeCareerGoalRequestSchema,
  patchMilestoneRequestSchema,
  refineTrajectoryRequestSchema,
  skillStatusSchema,
  resolveRealityCheckRequestSchema,
} from '../contracts/trajectory';
import {
  CooldownActiveError,
  NoRefinementSnapshotError,
  PlanCannotRefineError,
  PreviewExpiredError,
  PreviewNotFoundError,
  TrajectoryNotReadyForRefineError,
} from '../services/trajectory-refinement';
import { patchActivityStatus } from '../services/trajectory-activity-rollup';
import { getTrajectorySummaryForPath, PathNotFoundError } from '../services/trajectory-summary.service';
import { formatGenerationId } from '../lib/trajectory-ids';
import { getDb } from '../db';
import { careerTrajectories } from '../db/schema';
import { roadmapRouter } from './roadmap';

export const trajectoryRouter = Router();

trajectoryRouter.use('/roadmap', roadmapRouter);

async function authOr401(req: Request, res: Response) {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

function setupSse(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (
    typeof (res as Response & { flushHeaders?: () => void }).flushHeaders ===
    'function'
  ) {
    (res as Response & { flushHeaders: () => void }).flushHeaders();
  }
}

trajectoryRouter.post('/generate', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx) return;
  if (!requireRiserOrBoth(ctx)) {
    res.status(403).json({ error: 'riser_only' });
    return;
  }
  const correlationId =
    (req.headers['x-correlation-id'] as string | undefined) ?? undefined;
  // Internal model-picker override — see apps/AI/app/llm/model_registry.py for
  // valid keys. Only honored when explicitly sent; omitted for all normal
  // trajectory generation.
  const rawModel = (req.body as { model?: unknown } | undefined)?.model;
  const model = typeof rawModel === 'string' && rawModel.trim() ? rawModel.trim() : undefined;
  let result;
  try {
    result = await postGenerate(ctx.userId, correlationId, model);
  } catch (err) {
    if (err instanceof GenerationInProgressError) {
      res.status(409).json({ error: 'generation_in_progress' });
      return;
    }
    throw err;
  }
  if (result.alreadyReady) {
    res.status(200).json({
      status: 'ready' as const,
      generationId: result.generationId,
    });
    return;
  }
  businessLogger(req)?.info({
    event: 'trajectory.generate_enqueued',
    userId: ctx.userId,
    jobId: result.publicJobId,
  });
  res.status(202).json({
    jobId: result.publicJobId,
    generationId: formatGenerationId(result.genUuid),
    estimatedSeconds: result.estimatedSeconds,
  });
});

// POST /api/trajectory/change-goal — "Change Career Goal" on /edit-roadmap.
// Updates the target role, archives the current trajectory, and enqueues a
// fresh generate_paths job — the client then follows the exact same
// /trajectory/generating -> /trajectory/matches -> baseline-assessment
// flow a first-time onboarding does.
trajectoryRouter.post('/change-goal', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const parsed = changeCareerGoalRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_body' });
    return;
  }
  try {
    const result = await regenerateTrajectoryForNewGoal(ctx, parsed.data.targetRole);
    businessLogger(req)?.info({
      event: 'trajectory.change_goal_enqueued',
      userId: ctx.userId,
      jobId: result.jobId,
    });
    res.status(202).json(result);
  } catch (err) {
    if (err instanceof GenerationInProgressError) {
      res.status(409).json({ error: 'generation_in_progress' });
      return;
    }
    throw err;
  }
});

// POST /api/trajectory/retry — re-runs whichever phase most recently failed
// instead of the frontend's old "Try again" -> window.location.reload(). See
// retryTrajectoryGeneration's own comment for the retryable/not-retryable
// distinction and the race-safety guard.
trajectoryRouter.post('/retry', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const correlationId =
    (req.headers['x-correlation-id'] as string | undefined) ?? undefined;
  try {
    const result = await retryTrajectoryGeneration(ctx.userId, correlationId);
    businessLogger(req)?.info({
      event: 'trajectory.retry_enqueued',
      userId: ctx.userId,
      jobId: result.publicJobId,
    });
    res.status(202).json({
      jobId: result.publicJobId,
      generationId: result.generationId,
      estimatedSeconds: result.estimatedSeconds,
    });
  } catch (err) {
    if (err instanceof GenerationInProgressError) {
      res.status(409).json({ error: 'generation_in_progress' });
      return;
    }
    if (err instanceof TrajectoryNotRetryableError) {
      res.status(409).json({ error: 'not_retryable' });
      return;
    }
    if (err instanceof NoTrajectoryToRetryError) {
      res.status(404).json({ error: 'no_trajectory' });
      return;
    }
    throw err;
  }
});

/** Compatibility: frontend polls ``GET /api/trajectory/status``. */
trajectoryRouter.get('/status', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const db = getDb();
  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, ctx.userId))
    .limit(1);
  if (!rt) {
    res.json({ status: 'generating' });
    return;
  }
  if (rt.status === 'ready' && rt.selected_path_id) {
    res.json({ status: 'complete' });
    return;
  }
  res.json({ status: rt.status === 'failed' ? 'failed' : 'generating' });
});

trajectoryRouter.get('/events', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  setupSse(res);
  businessLogger(req)?.info({
    event: 'trajectory.sse.gen_connect',
    userId: ctx.userId,
  });
  const sub = createTrajectoryGenSubscriber();
  const channel = trajectoryGenChannel(ctx.userId);
  await sub.subscribe(channel);
  const pingMs = config.TRAJECTORY_SSE_PING_MS;
  const ping = setInterval(() => {
    res.write(': ping\n\n');
  }, pingMs);
  const onMessage = (_ch: string, message: string) => {
    res.write(`data: ${message}\n\n`);
  };
  sub.on('message', onMessage);
  req.on('close', () => {
    clearInterval(ping);
    sub.off('message', onMessage);
    // disconnect() aborts the in-flight unsubscribe, rejecting it with
    // "Connection is closed". Catch that so it isn't an unhandled rejection
    // (which crashes the process on Node >=15).
    sub.unsubscribe(channel).catch(() => { });
    sub.disconnect();
  });
});

trajectoryRouter.get('/updates', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  setupSse(res);
  businessLogger(req)?.info({
    event: 'trajectory.sse.upd_connect',
    userId: ctx.userId,
  });
  const sub = createTrajectoryGenSubscriber();
  const channel = trajectoryUpdChannel(ctx.userId);
  await sub.subscribe(channel);
  const pingMs = config.TRAJECTORY_SSE_PING_MS;
  const ping = setInterval(() => {
    res.write(': ping\n\n');
  }, pingMs);
  const onMessage = (_ch: string, message: string) => {
    res.write(`data: ${message}\n\n`);
  };
  sub.on('message', onMessage);
  req.on('close', () => {
    clearInterval(ping);
    sub.off('message', onMessage);
    // disconnect() aborts the in-flight unsubscribe, rejecting it with
    // "Connection is closed". Catch that so it isn't an unhandled rejection
    // (which crashes the process on Node >=15).
    sub.unsubscribe(channel).catch(() => { });
    sub.disconnect();
  });
});

trajectoryRouter.get('/paths', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const body = await getPathsResponse(ctx.userId);
  res.json(body);
});

trajectoryRouter.post('/paths/:pathId/select', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  try {
    const out = await selectPath(ctx.userId, req.params['pathId'] ?? '');
    businessLogger(req)?.info({
      event: 'trajectory.path_selected',
      userId: ctx.userId,
    });
    res.json(out);
  } catch (e) {
    if (
      (e as Error).message === 'invalid_path' ||
      (e as Error).message === 'path_not_found'
    ) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if ((e as Error).message === 'no_trajectory') {
      res.status(404).json({ error: 'no_trajectory' });
      return;
    }
    throw e;
  }
});

// ── GET /paths/:pathId/summary ────────────────────────────────────────────
// Deterministic (no-LLM), AI-service-backed detail panel for one path —
// career outlook, commitment, skills to build, things to know, decision
// points. `summary: null` (with a `reason`) for a generated/stub path with no
// catalog document, or if the AI service is unreachable — never fabricated.
trajectoryRouter.get('/paths/:pathId/summary', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  try {
    const result = await getTrajectorySummaryForPath(ctx.userId, req.params['pathId'] ?? '');
    res.json(result);
  } catch (e) {
    if (e instanceof PathNotFoundError) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    throw e;
  }
});

trajectoryRouter.get('/', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const body = await getFullTrajectory(ctx);
  res.json(body);
  // Fire-and-forget refresh if thisWeekActions are stale.
  if (body.trajectory) {
    const refreshOn = body.trajectory.thisWeekActionsRefreshOn
      ? new Date(body.trajectory.thisWeekActionsRefreshOn)
      : null;
    maybeStaleFocusRefresh(ctx.userId, refreshOn);
  }
});

// POST /api/trajectory/this-week-actions/regenerate — manual retry, only
// when the last automatic weekly refresh actually failed. Backend is the
// authority on eligibility — never trusts a client-side flag alone.
trajectoryRouter.post('/this-week-actions/regenerate', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const db = getDb();
  const [rt] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, ctx.userId))
    .limit(1);
  if (!rt || !rt.this_week_actions_refresh_failed_at) {
    res.status(400).json({
      error: 'not_eligible',
      message: "This Week's Missions are already up to date.",
    });
    return;
  }
  const ok = await refreshThisWeekActions(ctx.userId);
  if (!ok) {
    res.status(502).json({
      error: 'ai_unavailable',
      message: 'Could not generate your missions right now — please try again shortly.',
    });
    return;
  }
  const [fresh] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, ctx.userId))
    .limit(1);
  res.json({ thisWeekActions: fresh?.this_week_actions ?? [] });
});

const pacingSchema = z.object({
  weeklyHours: z.number().int().min(1).max(40),
  learningBudgetBand: z.enum(['2-5K', '5-10K', '10-20K', 'flexible']).optional(),
});

trajectoryRouter.post('/pacing', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const parsed = pacingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_body' });
    return;
  }
  try {
    const out = await saveTrajectoryPacing(ctx, parsed.data);
    void refreshThisWeekActions(ctx.userId).catch(() => { });
    res.json(out);
  } catch (e) {
    if ((e as Error).message === 'no_trajectory') {
      res.status(404).json({ error: 'no_trajectory' });
      return;
    }
    throw e;
  }
});

trajectoryRouter.get('/refinement-status', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const body = await getRefinementStatusDto(ctx);
  res.json(body);
});

trajectoryRouter.patch('/dismiss-update', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  await dismissTrajectoryUpdate(ctx);
  res.status(204).send();
});

trajectoryRouter.patch('/reality-check/resolve', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const parsed = resolveRealityCheckRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }
  try {
    const result = await resolveRealityCheck(
      ctx.userId,
      parsed.data.generationId,
      parsed.data.choice,
    );
    if (result.regenerating) {
      res.status(200).json({ generationId: result.generationId, regenerating: true });
      return;
    }
    res.status(204).send();
  } catch (e) {
    if (e instanceof RealityCheckNotFoundError) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if (e instanceof RealityCheckNoSuggestionError) {
      res.status(422).json({ error: 'no_suggestion_available' });
      return;
    }
    if (e instanceof GenerationInProgressError) {
      res.status(409).json({ error: 'generation_in_progress' });
      return;
    }
    throw e;
  }
});

trajectoryRouter.post('/refine', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const parsed = refineTrajectoryRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_body' });
    return;
  }
  try {
    const out = await refineTrajectory(ctx, parsed.data);
    if (out.kind === 'reset') {
      businessLogger(req)?.info({
        event: 'trajectory.refine_reset',
        userId: ctx.userId,
      });
      res.status(200).json({ reset: true, trajectoryId: out.trajectoryId });
      return;
    }
    businessLogger(req)?.info({
      event: 'trajectory.refine_enqueued',
      userId: ctx.userId,
      jobId: out.jobId,
    });
    res.status(202).json({
      jobId: out.jobId,
      estimatedSeconds: out.estimatedSeconds,
      nextScreen: out.nextScreen,
      refinementStatus: out.refinementStatus,
    });
  } catch (e) {
    if (e instanceof PlanCannotRefineError) {
      res.status(403).json({ error: 'PLAN_CANNOT_REFINE' });
      return;
    }
    if (e instanceof NoRefinementSnapshotError) {
      res.status(409).json({ error: 'NO_REFINEMENT_SNAPSHOT' });
      return;
    }
    if (e instanceof TrajectoryNotReadyForRefineError) {
      res.status(409).json({ error: 'TRAJECTORY_NOT_READY_FOR_REFINE' });
      return;
    }
    if (e instanceof CooldownActiveError) {
      res
        .status(429)
        .json({ error: 'COOLDOWN_ACTIVE', nextRefineAt: e.nextRefineAt });
      return;
    }
    throw e;
  }
});

// POST /api/trajectory/refine/preview — generates (via AI, async job) and
// stores a proposed refinement without touching the real trajectory. The
// frontend polls GET /refine/preview/:jobId until it's ready, then either
// commits it (POST /refine/commit) or discards it and keeps editing.
trajectoryRouter.post('/refine/preview', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const parsed = refineTrajectoryRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_body' });
    return;
  }
  try {
    const out = await createTrajectoryRefinementPreview(ctx, parsed.data);
    businessLogger(req)?.info({
      event: 'trajectory.refine_preview_enqueued',
      userId: ctx.userId,
      jobId: out.previewId,
    });
    res.status(202).json(out);
  } catch (e) {
    if (e instanceof PlanCannotRefineError) {
      res.status(403).json({ error: 'PLAN_CANNOT_REFINE' });
      return;
    }
    if (e instanceof TrajectoryNotReadyForRefineError) {
      res.status(409).json({ error: 'TRAJECTORY_NOT_READY_FOR_REFINE' });
      return;
    }
    if (e instanceof CooldownActiveError) {
      res
        .status(429)
        .json({ error: 'COOLDOWN_ACTIVE', nextRefineAt: e.nextRefineAt });
      return;
    }
    throw e;
  }
});

trajectoryRouter.get('/refine/preview/:jobId', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  try {
    const out = await getTrajectoryRefinementPreviewStatus(ctx, req.params.jobId!);
    res.status(200).json(out);
  } catch (e) {
    if (e instanceof PreviewNotFoundError) {
      res.status(404).json({ error: 'preview_not_found' });
      return;
    }
    throw e;
  }
});

// POST /api/trajectory/refine/commit — persists a previously-generated
// preview exactly as shown (no second AI call — see the module comment on
// createTrajectoryRefinementPreview for why).
trajectoryRouter.post('/refine/commit', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const bodySchema = z.object({ previewId: z.string() });
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_body' });
    return;
  }
  try {
    const out = await commitTrajectoryRefinementPreview(ctx, parsed.data.previewId);
    businessLogger(req)?.info({
      event: 'trajectory.refine_preview_committed',
      userId: ctx.userId,
      trajectoryId: out.trajectoryId,
    });
    res.status(200).json(out);
  } catch (e) {
    if (e instanceof PreviewNotFoundError) {
      res.status(404).json({ error: 'preview_not_found' });
      return;
    }
    if (e instanceof PreviewExpiredError) {
      res.status(410).json({ error: 'preview_expired' });
      return;
    }
    if (e instanceof CooldownActiveError) {
      res
        .status(429)
        .json({ error: 'COOLDOWN_ACTIVE', nextRefineAt: e.nextRefineAt });
      return;
    }
    throw e;
  }
});

trajectoryRouter.patch('/milestones/:id', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const parsed = patchMilestoneRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'invalid_status' });
    return;
  }
  try {
    const out = await patchMilestone(ctx, req.params['id'] ?? '', parsed.data.status, {
      evidenceLink: parsed.data.evidenceLink,
      evidenceNote: parsed.data.evidenceNote,
      skillRatings: parsed.data.skillRatings,
    });
    businessLogger(req)?.info({
      event: 'trajectory.milestone_patched',
      userId: ctx.userId,
    });
    res.json(out);
    void refreshThisWeekActions(ctx.userId).catch(() => { });
    void runScopedRecalc(ctx.userId, req.params['id'] ?? '', parsed.data.status).catch(
      () => { },
    );
  } catch (e) {
    if (
      (e as Error).message === 'invalid_milestone' ||
      (e as Error).message === 'not_found'
    ) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if (e instanceof MilestoneActivitiesIncompleteError) {
      res.status(400).json({
        error: 'activities_incomplete',
        message: 'Complete all activities before marking this milestone as reviewed.',
      });
      return;
    }
    if (e instanceof PulseInsightsNotAvailableError) {
      res.status(403).json({
        error: 'pulse_insights_not_available',
        message: 'Pulse Insights is not available on your current plan.',
      });
      return;
    }
    throw e;
  }
});

trajectoryRouter.patch('/activities/:id', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const st = activityStatusSchema.safeParse(
    (req.body as { status?: unknown })?.status,
  );
  if (!st.success) {
    res.status(400).json({ error: 'invalid_status' });
    return;
  }
  try {
    const out = await patchActivityStatus(
      ctx.userId,
      req.params['id'] ?? '',
      st.data,
    );
    businessLogger(req)?.info({
      event: 'trajectory.activity_patched',
      userId: ctx.userId,
    });
    res.json(out);
    void refreshThisWeekActions(ctx.userId).catch(() => { });
  } catch (e) {
    if ((e as Error).message === 'not_found') {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    throw e;
  }
});

trajectoryRouter.patch('/skills', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireRiserOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'riser_only' });
    return;
  }
  const body = req.body as {
    stageId?: string;
    skill?: string;
    status?: unknown;
  };
  const st = skillStatusSchema.safeParse(body.status);
  if (!body.stageId || !body.skill || !st.success) {
    res.status(400).json({ error: 'invalid_body' });
    return;
  }
  try {
    const out = await patchSkill(ctx, {
      stageId: body.stageId,
      skill: body.skill,
      status: st.data,
    });
    businessLogger(req)?.info({
      event: 'trajectory.skill_patched',
      userId: ctx.userId,
    });
    res.json(out);
    void refreshThisWeekActions(ctx.userId).catch(() => { });
  } catch (e) {
    if ((e as Error).message === 'not_found') {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    throw e;
  }
});

trajectoryRouter.get('/legacy', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireLifterOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'lifter_only' });
    return;
  }
  const body = await getLegacyTrajectory(ctx);
  res.json(body);
});

const patchLegacyTrajectoryRequestSchema = z.object({
  impact_goal: z.string().trim().min(1).max(500),
}).strict();

// PATCH /api/trajectory/legacy — Lifter-only. Updates only the Lifter-owned
// impact_goal free-text field; stages/milestones remain AI/Workers-team-
// generated and read-only (see legacy_trajectories' own schema comment).
trajectoryRouter.patch('/legacy', async (req, res) => {
  const ctx = await authOr401(req, res);
  if (!ctx || !requireLifterOrBoth(ctx)) {
    if (ctx) res.status(403).json({ error: 'lifter_only' });
    return;
  }

  const parsed = patchLegacyTrajectoryRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendValidationError(res, 'invalid_body', parsed.error.flatten());
    return;
  }

  try {
    await updateLegacyImpactGoal(ctx, parsed.data.impact_goal);
  } catch (err) {
    if (err instanceof LegacyTrajectoryNotFoundError) {
      res.status(404).json({ error: 'legacy_trajectory_not_found' });
      return;
    }
    throw err;
  }

  const body = await getLegacyTrajectory(ctx);
  res.json(body);
});
