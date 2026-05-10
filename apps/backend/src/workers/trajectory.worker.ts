import { Queue, Worker, Job } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';
import { randomUUID } from 'crypto';
import { eq, sql } from 'drizzle-orm';
import { getDb } from '../db';
import {
  careerTrajectories,
  trajectoryPathOptions,
  trajectoryStages,
  trajectoryMilestones,
  trajectorySkills,
} from '../db/schema';
import { publishSSEEvent } from '../lib/sse';
import { getRedisClient } from '../lib/redis';
import type { TrajectoryJobPayload } from './trajectory.types';

let trajectoryQueue: Queue<TrajectoryJobPayload> | null = null;

function getRedisConnection(): ConnectionOptions {
  const redisUrl = process.env['REDIS_URL'] ?? 'redis://localhost:6379';
  try {
    const url = new URL(redisUrl);
    return {
      host: url.hostname,
      port: parseInt(url.port || '6379', 10),
      password: url.password || undefined,
    };
  } catch {
    return { host: 'localhost', port: 6379 };
  }
}

export function getTrajectoryQueue(): Queue<TrajectoryJobPayload> {
  if (!trajectoryQueue) {
    trajectoryQueue = new Queue<TrajectoryJobPayload>('trajectory_jobs', {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 100,
        removeOnFail: 50,
      },
    });
  }
  return trajectoryQueue;
}

export async function enqueueTrajectoryJob(data: TrajectoryJobPayload): Promise<string> {
  const queue = getTrajectoryQueue();
  const job = await queue.add(data.jobType, data, {
    jobId: `trajectory_${data.userId}_${data.generationId}_${data.jobType}`,
  });
  return job.id ?? `trajectory_${data.userId}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── AI/WORKERS TEAM: mock implementation ────────────────────────────────────
// Real pipeline: embed profile → HNSW search → Gemini 2.5 Pro → write rows.
// This mock publishes the correct SSE event sequence and writes stub DB rows
// so the frontend can be developed end-to-end before the AI service is ready.
// ─────────────────────────────────────────────────────────────────────────────
async function processJob(job: Job<TrajectoryJobPayload>): Promise<void> {
  const { userId, generationId, jobType, selectedPathId, profileSnapshot } = job.data;
  console.log(`[trajectory-worker] job ${job.id} — userId=${userId} generationId=${generationId} jobType=${jobType}`);

  const db = getDb();

  // ── generate: produce 3 path options ──────────────────────────────────────
  if (jobType === 'generate') {
    await publishSSEEvent(userId, { type: 'queued', jobId: job.id, generationId, estimatedSeconds: 35 });

    await sleep(2000);
    await publishSSEEvent(userId, { type: 'progress', jobId: job.id, generationId, message: 'Analyzing your career data...', pct: 30 });

    await sleep(3000);
    await publishSSEEvent(userId, { type: 'progress', jobId: job.id, generationId, message: 'Mapping skill gaps...', pct: 60 });

    await sleep(2000);
    await publishSSEEvent(userId, { type: 'progress', jobId: job.id, generationId, message: 'Generating trajectory options...', pct: 85 });

    const currentRole = profileSnapshot?.currentRole ?? 'Professional';
    const targetRole  = profileSnapshot?.targetRole  ?? 'Senior Leader';

    const mockPaths = [
      {
        path_name: targetRole,
        match_score_pct: 94,
        is_best_match: true,
        roi_indicator: '3.2x',
        salary_lpa: '35-50',
        timeline_label: '2-3 years',
        skill_gap_count: 4,
        effort_level: 'medium' as const,
        why_this_path: `Your experience as ${currentRole} aligns strongly with this trajectory. Skill gaps are manageable within 6 months.`,
      },
      {
        path_name: `Senior ${currentRole}`,
        match_score_pct: 87,
        is_best_match: false,
        roi_indicator: '2.8x',
        salary_lpa: '28-40',
        timeline_label: '1-2 years',
        skill_gap_count: 2,
        effort_level: 'low' as const,
        why_this_path: `A natural step up from ${currentRole} with the fewest skill gaps — fastest path to a salary bump.`,
      },
      {
        path_name: 'Principal Consultant',
        match_score_pct: 78,
        is_best_match: false,
        roi_indicator: '2.4x',
        salary_lpa: '30-45',
        timeline_label: '3-4 years',
        skill_gap_count: 7,
        effort_level: 'high' as const,
        why_this_path: 'Leverages your domain expertise for advisory and consulting impact at scale.',
      },
    ];

    const insertedPaths = await db
      .insert(trajectoryPathOptions)
      .values(mockPaths.map(p => ({ ...p, user_id: userId, generation_id: generationId })))
      .returning();

    const pathsForEvent = insertedPaths.map(p => ({
      id: p.id,
      pathName: p.path_name,
      matchScorePct: p.match_score_pct,
      isBestMatch: p.is_best_match,
      roiIndicator: p.roi_indicator,
      salaryLpa: p.salary_lpa,
      timelineLabel: p.timeline_label,
      skillGapCount: p.skill_gap_count,
      effortLevel: p.effort_level,
      whyThisPath: p.why_this_path,
      isSelected: false,
    }));

    await publishSSEEvent(userId, { type: 'paths_ready', jobId: job.id, generationId, paths: pathsForEvent });
    return;
  }

  // ── select: build stages / milestones / skills, mark trajectory ready ──────
  if (jobType === 'select') {
    await publishSSEEvent(userId, { type: 'queued', jobId: job.id, generationId, estimatedSeconds: 10 });

    await sleep(1500);
    await publishSSEEvent(userId, { type: 'progress', jobId: job.id, generationId, message: 'Building your roadmap...', pct: 40 });

    const [trajectory] = await db
      .select()
      .from(careerTrajectories)
      .where(eq(careerTrajectories.user_id, userId));

    if (!trajectory) throw new Error(`[trajectory-worker] no career_trajectories row for userId=${userId}`);

    const [pathOption] = selectedPathId
      ? await db.select().from(trajectoryPathOptions).where(eq(trajectoryPathOptions.id, selectedPathId))
      : [];

    const stageDefs = [
      {
        number: 1, name: 'Foundation', timeline: '0-6 months',
        milestones: [
          { name: 'Volunteer for tech lead on next project', rationale: 'Early leadership exposure accelerates your path.', value: 500000, actions: ['Talk to your manager this week', 'Identify an upcoming project'] },
          { name: 'Run weekly 1-on-1s with 2+ team members', rationale: 'Consistent 1-on-1s are the #1 predictor of team retention.', value: 300000, actions: ['Schedule recurring 30-min slots', 'Use a shared agenda template'] },
          { name: 'Complete a leadership or management course', rationale: 'Structured frameworks reduce trial-and-error in your first senior role.', value: 200000, actions: ['Enroll in Reforge EM or equivalent', 'Block 2h/week in calendar'] },
        ],
        skills: ['People Management', '1-on-1 Coaching', 'Stakeholder Communication'],
      },
      {
        number: 2, name: 'Growth', timeline: '6-18 months',
        milestones: [
          { name: 'Lead a cross-functional project end-to-end', rationale: 'Cross-functional ownership signals readiness for the next level.', value: 600000, actions: ['Identify an upcoming cross-team initiative', 'Discuss sponsorship with manager'] },
          { name: 'Mentor a junior team member to promotion', rationale: 'Developing others is the highest-leverage skill for senior leaders.', value: 400000, actions: ['Set up monthly 1-on-1 cadence', 'Co-create a growth plan with your mentee'] },
        ],
        skills: ['Product Thinking', 'Strategic Influence'],
      },
      {
        number: 3, name: 'Acceleration', timeline: '18-30 months',
        milestones: [
          { name: 'Drive a company-wide initiative', rationale: 'Company-wide visibility locks in the senior role transition.', value: 800000, actions: ['Propose an initiative solving a top-3 company problem', 'Build a coalition of stakeholders'] },
        ],
        skills: ['Executive Presence', 'Budgeting and Planning'],
      },
    ];

    await sleep(1500);
    await publishSSEEvent(userId, { type: 'progress', jobId: job.id, generationId, message: 'Finalizing stage details...', pct: 80 });

    // Wipe any existing stages for this trajectory before re-inserting
    await db.delete(trajectoryStages).where(eq(trajectoryStages.trajectory_id, trajectory.id));

    for (const stageDef of stageDefs) {
      const [stage] = await db
        .insert(trajectoryStages)
        .values({
          trajectory_id: trajectory.id,
          stage_number: stageDef.number,
          name: stageDef.name,
          timeline_label: stageDef.timeline,
          milestone_count: stageDef.milestones.length,
        })
        .returning();

      for (let i = 0; i < stageDef.milestones.length; i++) {
        const m = stageDef.milestones[i];
        await db.insert(trajectoryMilestones).values({
          stage_id: stage.id,
          trajectory_id: trajectory.id,
          milestone_order: i + 1,
          name: m.name,
          description: m.name,
          recommended_actions: m.actions,
          rationale: m.rationale,
          career_value_inr: m.value,
        });
      }

      for (const skillName of stageDef.skills) {
        await db.insert(trajectorySkills).values({
          stage_id: stage.id,
          trajectory_id: trajectory.id,
          skill_name: skillName,
        });
      }
    }

    const thisWeekActions = stageDefs[0].milestones.map(m => ({
      action: m.name,
      stageName: stageDefs[0].name,
      stageNumber: stageDefs[0].number,
    }));

    await db
      .update(careerTrajectories)
      .set({
        status: 'ready',
        path_name: pathOption?.path_name ?? null,
        match_score_pct: pathOption?.match_score_pct ?? null,
        roi_indicator: pathOption?.roi_indicator ?? null,
        salary_lpa: pathOption?.salary_lpa ?? null,
        timeline_label: pathOption?.timeline_label ?? null,
        generated_at: new Date(),
        this_week_actions: thisWeekActions,
        this_week_actions_refresh_on: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        updated_at: sql`now()`,
      })
      .where(eq(careerTrajectories.user_id, userId));

    await getRedisClient().del(`trajectory:${userId}`);

    await publishSSEEvent(userId, { type: 'complete', jobId: job.id, generationId, trajectoryId: trajectory.id });
    return;
  }

  // ── refine: lightweight — adjust trajectory, mark ready ───────────────────
  if (jobType === 'refine') {
    await publishSSEEvent(userId, { type: 'queued', jobId: job.id, generationId, estimatedSeconds: 10 });
    await sleep(3000);

    const [trajectory] = await db
      .select({ id: careerTrajectories.id })
      .from(careerTrajectories)
      .where(eq(careerTrajectories.user_id, userId));

    await db
      .update(careerTrajectories)
      .set({ status: 'ready', updated_at: sql`now()` })
      .where(eq(careerTrajectories.user_id, userId));

    await getRedisClient().del(`trajectory:${userId}`);

    await publishSSEEvent(userId, { type: 'complete', jobId: job.id, generationId, trajectoryId: trajectory?.id });
    return;
  }

  console.warn(`[trajectory-worker] unknown jobType=${jobType} — skipping`);
}

export function startTrajectoryWorker(): Worker<TrajectoryJobPayload> {
  const worker = new Worker<TrajectoryJobPayload>(
    'trajectory_jobs',
    processJob,
    {
      connection: getRedisConnection(),
      concurrency: 2,
    }
  );

  worker.on('failed', (job, err) => {
    console.error(`[trajectory-worker] job ${job?.id} failed`, err);
  });

  return worker;
}
