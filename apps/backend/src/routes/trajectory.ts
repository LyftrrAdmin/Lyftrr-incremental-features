import { Router } from 'express';
import { randomUUID } from 'crypto';
import { eq, and, sql } from 'drizzle-orm';
import { getDb } from '../db';
import {
  profiles,
  users,
  careerTrajectories,
  trajectoryPathOptions,
  trajectoryStages,
  trajectoryMilestones,
  trajectorySkills,
  legacyTrajectories,
} from '../db/schema';
import { enqueueTrajectoryJob } from '../workers/trajectory.worker';
import type { TrajectoryJobPayload } from '../workers/trajectory.types';
import { initSSE, subscribeSSE, publishSSEEvent } from '../lib/sse';
import { getRedisClient } from '../lib/redis';

export const trajectoryRouter = Router();

const TRAJECTORY_CACHE_TTL = 60 * 60 * 24 * 7; // 7 days

// Resolves a Clerk ID to the internal DB UUID. Returns null if not found.
async function resolveDbUserId(clerkId: string): Promise<string | null> {
  const db = getDb();
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.clerk_id, clerkId)).limit(1);
  return row?.id ?? null;
}

// Extracts and verifies the Clerk user ID from the Authorization: Bearer header.
// Returns the Clerk ID (payload.sub) or null if missing/invalid.
async function extractClerkId(req: import('express').Request): Promise<string | null> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const { verifyToken } = await import('@clerk/backend');
    const payload = await verifyToken(token, { secretKey: process.env['CLERK_SECRET_KEY'] });
    return payload?.sub ?? null;
  } catch {
    return null;
  }
}
const COOLDOWN_DAYS = 7;
const COOLDOWN_MS = COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
const RISE_MAX_REFINEMENTS = 5;

// ─── POST /api/trajectory/generate ───────────────────────────────────────────
trajectoryRouter.post('/generate', async (req, res) => {
  const clerkId = await extractClerkId(req);
  if (!clerkId) { res.status(401).json({ error: 'unauthorized' }); return; }

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  const db = getDb();
  const [profile] = await db.select().from(profiles).where(eq(profiles.user_id, dbUserId));
  if (!profile) {
    res.status(422).json({ error: 'profile_required', message: 'Complete your profile before generating a trajectory' });
    return;
  }
  if (!profile.current_role || !profile.target_role) {
    res.status(422).json({ error: 'profile_incomplete', message: 'current_role and target_role are required' });
    return;
  }

  const [existing] = await db.select().from(careerTrajectories).where(eq(careerTrajectories.user_id, dbUserId));
  if (existing?.status === 'generating') {
    res.status(409).json({ error: 'generation_in_progress', generationId: existing.generation_id });
    return;
  }

  const generationId = randomUUID();

  await db
    .insert(careerTrajectories)
    .values({ user_id: dbUserId, generation_id: generationId, status: 'generating' })
    .onConflictDoUpdate({
      target: careerTrajectories.user_id,
      set: { generation_id: generationId, status: 'generating', updated_at: sql`now()` },
    });

  const payload: TrajectoryJobPayload = {
    userId: dbUserId,
    generationId,
    jobType: 'generate',
    profileSnapshot: {
      currentRole: profile.current_role,
      targetRole: profile.target_role,
      yearsExperience: profile.years_experience ?? 0,
      skills: (profile.skills as string[]) ?? [],
      industry: profile.industry ?? '',
      careerAmbition: profile.career_ambition ?? undefined,
      targetTimeline: profile.target_timeline ?? undefined,
    },
  };

  const jobId = await enqueueTrajectoryJob(payload);
  res.status(202).json({ jobId, generationId, estimatedSeconds: 35 });
});

// ─── GET /api/trajectory/events (SSE) ────────────────────────────────────────
trajectoryRouter.get('/events', async (req, res) => {
  const clerkId = req.query['userId'] as string;
  if (!clerkId) { res.status(400).json({ error: 'userId is required' }); return; }

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  initSSE(res);
  const cleanup = await subscribeSSE(dbUserId, res);
  res.on('close', cleanup);
});

// ─── GET /api/trajectory/paths ────────────────────────────────────────────────
trajectoryRouter.get('/paths', async (req, res) => {
  const clerkId = await extractClerkId(req);
  if (!clerkId) { res.status(401).json({ error: 'unauthorized' }); return; }

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  const db = getDb();
  const [trajectory] = await db
    .select({ generationId: careerTrajectories.generation_id, status: careerTrajectories.status })
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, dbUserId));

  if (!trajectory?.generationId) {
    res.json({ generationId: null, status: 'none', paths: [] });
    return;
  }

  const rows = await db
    .select()
    .from(trajectoryPathOptions)
    .where(
      and(
        eq(trajectoryPathOptions.user_id, dbUserId),
        eq(trajectoryPathOptions.generation_id, trajectory.generationId),
      )
    )
    .orderBy(sql`${trajectoryPathOptions.match_score_pct} DESC`);

  const paths = rows.map(p => ({
    id: p.id,
    generationId: p.generation_id,
    pathName: p.path_name,
    matchScorePct: p.match_score_pct,
    isBestMatch: p.is_best_match,
    roiIndicator: p.roi_indicator,
    salaryLpa: p.salary_lpa,
    timelineLabel: p.timeline_label,
    skillGapCount: p.skill_gap_count,
    effortLevel: p.effort_level,
    whyThisPath: p.why_this_path,
    isSelected: p.is_selected,
  }));

  res.json({ generationId: trajectory.generationId, status: trajectory.status, paths });
});

// ─── POST /api/trajectory/paths/:pathId/select ────────────────────────────────
trajectoryRouter.post('/paths/:pathId/select', async (req, res) => {
  const clerkId = await extractClerkId(req);
  if (!clerkId) { res.status(401).json({ error: 'unauthorized' }); return; }
  const { pathId } = req.params;
  if (!pathId) { res.status(400).json({ error: 'pathId is required' }); return; }

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  const db = getDb();
  const [pathOption] = await db
    .select()
    .from(trajectoryPathOptions)
    .where(and(eq(trajectoryPathOptions.id, pathId), eq(trajectoryPathOptions.user_id, dbUserId)));

  if (!pathOption) { res.status(404).json({ error: 'path_not_found' }); return; }

  const [trajectory] = await db.select().from(careerTrajectories).where(eq(careerTrajectories.user_id, dbUserId));
  if (!trajectory) { res.status(404).json({ error: 'trajectory_not_found' }); return; }

  await db.update(trajectoryPathOptions).set({ is_selected: true }).where(eq(trajectoryPathOptions.id, pathId));
  await db.update(careerTrajectories)
    .set({ status: 'generating', selected_path_id: pathId, updated_at: sql`now()` })
    .where(eq(careerTrajectories.user_id, dbUserId));

  const [profile] = await db.select().from(profiles).where(eq(profiles.user_id, dbUserId));

  const payload: TrajectoryJobPayload = {
    userId: dbUserId,
    generationId: trajectory.generation_id ?? randomUUID(),
    jobType: 'select',
    selectedPathId: pathId,
    profileSnapshot: {
      currentRole: profile?.current_role ?? '',
      targetRole: profile?.target_role ?? '',
      yearsExperience: profile?.years_experience ?? 0,
      skills: (profile?.skills as string[]) ?? [],
      industry: profile?.industry ?? '',
      careerAmbition: profile?.career_ambition ?? undefined,
      targetTimeline: profile?.target_timeline ?? undefined,
    },
  };

  const jobId = await enqueueTrajectoryJob(payload);
  res.json({ jobId, selectedPathId: pathId, trajectoryStatus: 'generating' });
});

// ─── GET /api/trajectory ─────────────────────────────────────────────────────
trajectoryRouter.get('/', async (req, res) => {
  const clerkId = await extractClerkId(req);
  if (!clerkId) { res.status(401).json({ error: 'unauthorized' }); return; }

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  const redis = getRedisClient();
  const cacheKey = `trajectory:${dbUserId}`;
  const cached = await redis.get(cacheKey);
  if (cached) { res.json(JSON.parse(cached)); return; }

  const db = getDb();
  const [user] = await db.select({ plan: users.plan, userType: users.user_type }).from(users).where(eq(users.id, dbUserId));
  const [trajectory] = await db.select().from(careerTrajectories).where(eq(careerTrajectories.user_id, dbUserId));

  const userPlan = user?.plan ?? 'discover';
  const refinementStatus = await computeRefinementStatus(dbUserId, userPlan, trajectory ?? null);

  if (!trajectory) {
    res.json({ trajectory: null, pathOptions: [], refinementStatus, userPlan });
    return;
  }

  // Return path options when no path has been selected yet
  const pathOptions = trajectory.selected_path_id
    ? []
    : trajectory.generation_id
      ? (await db
          .select()
          .from(trajectoryPathOptions)
          .where(
            and(
              eq(trajectoryPathOptions.user_id, dbUserId),
              eq(trajectoryPathOptions.generation_id, trajectory.generation_id),
            )
          )
          .orderBy(sql`${trajectoryPathOptions.match_score_pct} DESC`))
          .map(p => ({
            id: p.id,
            generationId: p.generation_id,
            pathName: p.path_name,
            matchScorePct: p.match_score_pct,
            isBestMatch: p.is_best_match,
            roiIndicator: p.roi_indicator,
            salaryLpa: p.salary_lpa,
            timelineLabel: p.timeline_label,
            skillGapCount: p.skill_gap_count,
            effortLevel: p.effort_level,
            whyThisPath: p.why_this_path,
            isSelected: p.is_selected,
          }))
      : [];

  const stages = await db
    .select()
    .from(trajectoryStages)
    .where(eq(trajectoryStages.trajectory_id, trajectory.id))
    .orderBy(trajectoryStages.stage_number);

  const milestones = await db
    .select()
    .from(trajectoryMilestones)
    .where(eq(trajectoryMilestones.trajectory_id, trajectory.id));

  const skills = await db
    .select()
    .from(trajectorySkills)
    .where(eq(trajectorySkills.trajectory_id, trajectory.id));

  const isDiscover = userPlan === 'discover';

  // Compute stats
  const totalSkills = skills.length;
  const skillsAcquired = skills.filter(s => s.status === 'acquired').length;
  const totalMilestones = milestones.length;
  const milestonesDone = milestones.filter(m => m.status === 'done' || m.status === 'already_known').length;
  const estCompletionMonths = stages.length > 0
    ? stages.length * 6  // rough: 6 months per stage
    : 0;

  // Top 3 pending skills for skillProgress
  const pendingSkills = skills.filter(s => s.status === 'pending').slice(0, 3);
  const skillProgress = pendingSkills.map((s, i) => ({
    skill: s.skill_name,
    acquiredPct: 0,
    etaLabel: `~${(i + 1) * 3} months`,
  }));

  // Assemble stages
  const assembledStages = stages.map((stage) => {
    const stageMilestones = milestones
      .filter(m => m.stage_id === stage.id)
      .sort((a, b) => a.milestone_order - b.milestone_order)
      .map(m => ({
        id: m.id,
        name: m.name,
        description: isDiscover ? null : m.description,
        recommendedActions: isDiscover ? [] : (m.recommended_actions as string[]) ?? [],
        rationale: m.rationale,
        careerValueInr: m.career_value_inr,
        status: m.status,
        completionPercent: m.completion_percent,
      }));

    const stageSkills = skills
      .filter(s => s.stage_id === stage.id)
      .map(s => ({ name: s.skill_name, status: s.status }));

    return {
      id: stage.id,
      number: stage.stage_number,
      name: stage.name,
      timelineLabel: stage.timeline_label,
      milestoneCount: stage.milestone_count,
      skills: stageSkills,
      milestones: stageMilestones,
    };
  });

  const trajectoryShape: Record<string, unknown> = {
    id: trajectory.id,
    userId: dbUserId,
    selectedPathId: trajectory.selected_path_id,
    pathName: trajectory.path_name,
    matchScorePct: trajectory.match_score_pct,
    roiIndicator: trajectory.roi_indicator,
    salaryLpa: trajectory.salary_lpa,
    timelineLabel: trajectory.timeline_label,
    status: trajectory.status,
    generatedAt: trajectory.generated_at,
    lastRefinedAt: trajectory.last_refined_at,
    stats: { totalSkills, skillsAcquired, totalMilestones, milestonesDone, estCompletionMonths },
    skillProgress,
    thisWeekActions: trajectory.this_week_actions ?? [],
    thisWeekActionsRefreshOn: trajectory.this_week_actions_refresh_on,
    stages: assembledStages,
    isGated: isDiscover,
    upgradeCtaText: isDiscover ? 'Upgrade to Rise to unlock your full trajectory' : null,
  };

  if (!isDiscover) {
    // detailedInsights: skill gaps from pending skills + mock yearByYear
    const criticalityMap = ['critical', 'important', 'important', 'nice_to_have'] as const;
    const skillGaps = skills
      .filter(s => s.status === 'pending')
      .slice(0, 4)
      .map((s, i) => ({ name: s.skill_name, criticality: criticalityMap[i] ?? 'nice_to_have' }));

    trajectoryShape['detailedInsights'] = {
      skillGaps,
      yearByYear: [
        { label: 'Year 1', salaryLpa: '18-22', growthPct: 10 },
        { label: 'Year 2', salaryLpa: '24-32', growthPct: 30 },
        { label: 'Year 3', salaryLpa: '32-45', growthPct: 20 },
      ],
    };
  }

  const result = { trajectory: trajectoryShape, pathOptions, refinementStatus, userPlan };

  if (trajectory.status === 'ready') {
    await redis.setex(cacheKey, TRAJECTORY_CACHE_TTL, JSON.stringify(result));
  }

  res.json(result);
});

// ─── GET /api/trajectory/refinement-status ────────────────────────────────────
trajectoryRouter.get('/refinement-status', async (req, res) => {
  const clerkId = await extractClerkId(req);
  if (!clerkId) { res.status(401).json({ error: 'unauthorized' }); return; }

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  const db = getDb();
  const [user] = await db.select({ plan: users.plan }).from(users).where(eq(users.id, dbUserId));
  const [trajectory] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, dbUserId));

  res.json(computeRefinementStatus(dbUserId, user?.plan ?? 'discover', trajectory ?? null));
});

function computeRefinementStatus(
  _userId: string,
  plan: string,
  trajectory: { refinement_count?: number | null; last_refined_at?: Date | null; is_first_refinement_used?: boolean | null } | null,
) {
  if (plan === 'discover') {
    return { canRefine: false, refinementsRemaining: 0, refinementsTotal: 0, cooldownDays: null, nextRefineAt: null, isFirstRefinement: false };
  }

  // Accelerate: unlimited, no cooldown
  if (plan === 'accelerate') {
    return { canRefine: true, refinementsRemaining: null, refinementsTotal: null, cooldownDays: null, nextRefineAt: null, isFirstRefinement: !(trajectory?.is_first_refinement_used ?? false) };
  }

  // Rise: 5/month, 7-day cooldown
  const refinementCount = trajectory?.refinement_count ?? 0;
  const lastRefinedAt = trajectory?.last_refined_at ?? null;
  const isFirstRefinementUsed = trajectory?.is_first_refinement_used ?? false;

  const refinementsRemaining = Math.max(0, RISE_MAX_REFINEMENTS - refinementCount);
  const isFirstRefinement = !isFirstRefinementUsed;

  let nextRefineAt: string | null = null;
  let cooldownActive = false;

  if (lastRefinedAt && !isFirstRefinement) {
    const elapsed = Date.now() - new Date(lastRefinedAt).getTime();
    if (elapsed < COOLDOWN_MS) {
      cooldownActive = true;
      nextRefineAt = new Date(new Date(lastRefinedAt).getTime() + COOLDOWN_MS).toISOString();
    }
  }

  const canRefine = refinementsRemaining > 0 && !cooldownActive;

  return { canRefine, refinementsRemaining, refinementsTotal: RISE_MAX_REFINEMENTS, cooldownDays: COOLDOWN_DAYS, nextRefineAt, isFirstRefinement };
}

// ─── POST /api/trajectory/refine ──────────────────────────────────────────────
trajectoryRouter.post('/refine', async (req, res) => {
  const clerkId = await extractClerkId(req);
  if (!clerkId) { res.status(401).json({ error: 'unauthorized' }); return; }

  const { freeTextRequest, timelineMonths, stageOrder, skillPriorities, resetToOriginal } = req.body as {
    freeTextRequest?: string;
    timelineMonths?: number;
    stageOrder?: string[];
    skillPriorities?: Array<{ skill: string; priority: 'priority' | 'normal' }>;
    resetToOriginal?: boolean;
  };

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  const db = getDb();
  const [user] = await db.select({ plan: users.plan }).from(users).where(eq(users.id, dbUserId));

  if (user?.plan === 'discover') {
    res.status(403).json({ error: 'refinement_not_available', message: 'Upgrade to Rise to unlock refinements' });
    return;
  }

  const [trajectory] = await db.select().from(careerTrajectories).where(eq(careerTrajectories.user_id, dbUserId));
  if (!trajectory) { res.status(404).json({ error: 'trajectory_not_found' }); return; }

  if (resetToOriginal) {
    if (!trajectory.previous_snapshot) {
      res.status(400).json({ error: 'no_snapshot', message: 'No previous snapshot to restore' });
      return;
    }
    await db
      .update(careerTrajectories)
      .set({ status: 'ready', updated_at: sql`now()`, trajectory_updated: true })
      .where(eq(careerTrajectories.user_id, dbUserId));
    await getRedisClient().del(`trajectory:${dbUserId}`);
    res.json({ reset: true, trajectoryId: trajectory.id });
    return;
  }

  const refinementStatus = computeRefinementStatus(dbUserId, user?.plan ?? 'rise', trajectory);
  if (!refinementStatus.canRefine) {
    res.status(429).json({ error: 'COOLDOWN_ACTIVE', nextRefineAt: refinementStatus.nextRefineAt });
    return;
  }

  const generationId = randomUUID();
  const [profile] = await db.select().from(profiles).where(eq(profiles.user_id, dbUserId));

  const isFirst = refinementStatus.isFirstRefinement;

  await db
    .update(careerTrajectories)
    .set({
      previous_snapshot: trajectory as unknown as Record<string, unknown>,
      generation_id: generationId,
      status: 'generating',
      refinement_count: (trajectory.refinement_count ?? 0) + 1,
      last_refined_at: new Date(),
      is_first_refinement_used: true,
      updated_at: sql`now()`,
    })
    .where(eq(careerTrajectories.user_id, dbUserId));

  await getRedisClient().del(`trajectory:${dbUserId}`);

  const payload: TrajectoryJobPayload = {
    userId: dbUserId,
    generationId,
    jobType: 'refine',
    profileSnapshot: {
      currentRole: profile?.current_role ?? '',
      targetRole: profile?.target_role ?? '',
      yearsExperience: profile?.years_experience ?? 0,
      skills: (profile?.skills as string[]) ?? [],
      industry: profile?.industry ?? '',
      careerAmbition: profile?.career_ambition ?? undefined,
      targetTimeline: profile?.target_timeline ?? undefined,
    },
    refinementRequest: { freeTextRequest, timelineMonths, stageOrder, skillPriorities, resetToOriginal: false },
  };

  const jobId = await enqueueTrajectoryJob(payload);
  const [updatedTrajectory] = await db
    .select()
    .from(careerTrajectories)
    .where(eq(careerTrajectories.user_id, dbUserId));
  const updatedStatus = computeRefinementStatus(dbUserId, user?.plan ?? 'rise', updatedTrajectory ?? null);

  res.status(202).json({
    jobId,
    estimatedSeconds: 10,
    nextScreen: isFirst ? 'dashboard' : 'rise',
    refinementStatus: updatedStatus,
  });
});

// ─── GET /api/trajectory/legacy ───────────────────────────────────────────────
trajectoryRouter.get('/legacy', async (req, res) => {
  const clerkId = await extractClerkId(req);
  if (!clerkId) { res.status(401).json({ error: 'unauthorized' }); return; }

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  const db = getDb();
  const [user] = await db.select({ userType: users.user_type }).from(users).where(eq(users.id, dbUserId));
  if (!user || user.userType !== 'lifter') { res.status(403).json({ error: 'lifter_only' }); return; }

  const [legacy] = await db.select().from(legacyTrajectories).where(eq(legacyTrajectories.lifter_id, dbUserId));
  if (!legacy) { res.json({ status: 'none', trajectory: null }); return; }

  if (legacy.status !== 'ready') {
    res.json({ status: legacy.status, trajectory: null });
    return;
  }

  res.json({
    status: legacy.status,
    trajectory: {
      id: legacy.id,
      lifterId: legacy.lifter_id,
      impactGoal: legacy.impact_goal,
      stages: legacy.stages ?? [],
      generatedAt: legacy.generated_at,
    },
  });
});

// ─── GET /api/trajectory/updates (SSE) ───────────────────────────────────────
trajectoryRouter.get('/updates', async (req, res) => {
  const clerkId = req.query['userId'] as string;
  if (!clerkId) { res.status(400).json({ error: 'userId is required' }); return; }

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  initSSE(res);
  const cleanup = await subscribeSSE(dbUserId, res, (event) => {
    const type = event['type'] as string;
    return type === 'milestone_updated' || type === 'skill_updated' || type === 'stats_updated';
  });
  res.on('close', cleanup);
});

// ─── PATCH /api/trajectory/milestones/:id ────────────────────────────────────
trajectoryRouter.patch('/milestones/:id', async (req, res) => {
  const { id } = req.params;
  const clerkId = await extractClerkId(req);
  if (!clerkId) { res.status(401).json({ error: 'unauthorized' }); return; }
  const { status } = req.body as { status: string };
  if (!status) { res.status(400).json({ error: 'status is required' }); return; }

  const validStatuses = ['not_started', 'in_progress', 'done', 'already_known', 'not_relevant'];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: 'invalid_status', validStatuses });
    return;
  }

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  const db = getDb();

  // Verify ownership via trajectory join
  const [milestone] = await db
    .select({
      id: trajectoryMilestones.id,
      stageId: trajectoryMilestones.stage_id,
      trajectoryId: trajectoryMilestones.trajectory_id,
    })
    .from(trajectoryMilestones)
    .innerJoin(careerTrajectories, eq(careerTrajectories.id, trajectoryMilestones.trajectory_id))
    .where(and(eq(trajectoryMilestones.id, id), eq(careerTrajectories.user_id, dbUserId)));

  if (!milestone) { res.status(404).json({ error: 'milestone_not_found' }); return; }

  const now = new Date();
  await db
    .update(trajectoryMilestones)
    .set({ status: status as 'not_started' | 'in_progress' | 'done' | 'already_known' | 'not_relevant', updated_at: now })
    .where(eq(trajectoryMilestones.id, id));

  await getRedisClient().del(`trajectory:${dbUserId}`);

  const stageMilestones = await db
    .select({ status: trajectoryMilestones.status })
    .from(trajectoryMilestones)
    .where(eq(trajectoryMilestones.stage_id, milestone.stageId));

  const stageDone = stageMilestones.filter(m => m.status === 'done' || m.status === 'already_known').length;
  const stageCompletionPct = stageMilestones.length > 0 ? Math.round((stageDone / stageMilestones.length) * 100) : 0;

  const allMilestones = await db
    .select({ status: trajectoryMilestones.status })
    .from(trajectoryMilestones)
    .where(eq(trajectoryMilestones.trajectory_id, milestone.trajectoryId));

  const totalDone = allMilestones.filter(m => m.status === 'done' || m.status === 'already_known').length;
  const trajectoryProgressPct = allMilestones.length > 0 ? Math.round((totalDone / allMilestones.length) * 100) : 0;

  const allSkills = await db
    .select({ status: trajectorySkills.status })
    .from(trajectorySkills)
    .where(eq(trajectorySkills.trajectory_id, milestone.trajectoryId));

  const acquiredSkills = allSkills.filter(s => s.status === 'acquired').length;

  await Promise.all([
    publishSSEEvent(dbUserId, {
      type: 'milestone_updated',
      milestoneId: id,
      stageId: milestone.stageId,
      status,
      stageCompletionPct,
      trajectoryProgressPct,
    }),
    publishSSEEvent(dbUserId, {
      type: 'stats_updated',
      stats: {
        totalSkills: allSkills.length,
        skillsAcquired: acquiredSkills,
        totalMilestones: allMilestones.length,
        milestonesDone: totalDone,
        estCompletionMonths: 0,
      },
    }),
  ]);

  res.json({ id, status, stageCompletionPct, trajectoryProgressPct, updatedAt: now.toISOString() });
});

// ─── PATCH /api/trajectory/skills ─────────────────────────────────────────────
trajectoryRouter.patch('/skills', async (req, res) => {
  const clerkId = await extractClerkId(req);
  if (!clerkId) { res.status(401).json({ error: 'unauthorized' }); return; }
  const { stageId, skill, status } = req.body as {
    stageId: string; skill: string; status: string;
  };
  if (!stageId || !skill || !status) {
    res.status(400).json({ error: 'stageId, skill, and status are required' });
    return;
  }
  if (status !== 'pending' && status !== 'acquired') {
    res.status(400).json({ error: 'invalid_status', validStatuses: ['pending', 'acquired'] });
    return;
  }

  const dbUserId = await resolveDbUserId(clerkId);
  if (!dbUserId) { res.status(404).json({ error: 'user_not_found' }); return; }

  const db = getDb();

  // Verify ownership via trajectory join
  const [skillRow] = await db
    .select({ trajectoryId: trajectorySkills.trajectory_id })
    .from(trajectorySkills)
    .innerJoin(careerTrajectories, eq(careerTrajectories.id, trajectorySkills.trajectory_id))
    .where(
      and(
        eq(trajectorySkills.stage_id, stageId),
        eq(trajectorySkills.skill_name, skill),
        eq(careerTrajectories.user_id, dbUserId),
      )
    );

  if (!skillRow) { res.status(404).json({ error: 'skill_not_found' }); return; }

  const now = new Date();
  await db
    .update(trajectorySkills)
    .set({ status: status as 'pending' | 'acquired', updated_at: now })
    .where(and(eq(trajectorySkills.stage_id, stageId), eq(trajectorySkills.skill_name, skill)));

  await getRedisClient().del(`trajectory:${dbUserId}`);

  const allSkills = await db
    .select({ status: trajectorySkills.status })
    .from(trajectorySkills)
    .where(eq(trajectorySkills.trajectory_id, skillRow.trajectoryId));

  const acquiredSkills = allSkills.filter(s => s.status === 'acquired').length;

  const allMilestones = await db
    .select({ status: trajectoryMilestones.status })
    .from(trajectoryMilestones)
    .where(eq(trajectoryMilestones.trajectory_id, skillRow.trajectoryId));

  const totalDone = allMilestones.filter(m => m.status === 'done' || m.status === 'already_known').length;

  await Promise.all([
    publishSSEEvent(dbUserId, { type: 'skill_updated', stageId, skill, status }),
    publishSSEEvent(dbUserId, {
      type: 'stats_updated',
      stats: {
        totalSkills: allSkills.length,
        skillsAcquired: acquiredSkills,
        totalMilestones: allMilestones.length,
        milestonesDone: totalDone,
        estCompletionMonths: 0,
      },
    }),
  ]);

  res.json({ stageId, skill, status, updatedAt: now.toISOString() });
});
