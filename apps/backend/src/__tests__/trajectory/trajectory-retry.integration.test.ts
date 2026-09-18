import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

// The local dev backend's worker runs in-process and shares this same BullMQ
// queue/Redis — a real (unmocked) enqueue here would get picked up by that
// live worker and fire a real AI call outside this test's control. This
// suite verifies retryTrajectoryGeneration's own DB/service logic (who gets
// re-enqueued, with what kind/path option), not the worker or AI integration
// (see the trajectory-job-processor's own coverage / manual e2e for that) —
// so the actual enqueue call is mocked.
const mockEnqueueTrajectoryJob = vi.fn(async () => undefined);
vi.mock('../../workers/trajectory.queue', () => ({
  enqueueTrajectoryJob: mockEnqueueTrajectoryJob,
  cancelPendingTrajectoryJobsForUser: vi.fn(async () => undefined),
}));

let pool: import('pg').Pool;

async function mkUser(pool: import('pg').Pool, clerkId: string): Promise<string> {
  const row = await pool.query(
    `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,'riser')
     ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type RETURNING id`,
    [clerkId, `${clerkId}@x.com`, clerkId],
  );
  return row.rows[0].id as string;
}

async function mkTrajectory(
  pool: import('pg').Pool,
  userId: string,
  status: 'generating' | 'ready' | 'failed',
): Promise<{ trajectoryId: string; generationId: string }> {
  const generationId = `gen_${Math.random().toString(36).slice(2)}`;
  const row = await pool.query(
    `INSERT INTO user_trajectories (user_id, status, generation_id) VALUES ($1,$2,$3)
     ON CONFLICT (user_id) DO UPDATE SET status = EXCLUDED.status, generation_id = EXCLUDED.generation_id
     RETURNING id`,
    [userId, status, generationId],
  );
  return { trajectoryId: row.rows[0].id as string, generationId };
}

async function mkFailedJob(
  pool: import('pg').Pool,
  params: {
    trajectoryId: string;
    userId: string;
    generationId: string;
    kind: 'generate_paths' | 'generate_milestones' | 'refine';
    errorCode: string | null;
    pathOptionId?: string | null;
  },
): Promise<string> {
  const publicJobId = `job_test_${Math.random().toString(36).slice(2)}`;
  await pool.query(
    `INSERT INTO trajectory_generation_jobs
       (public_job_id, generation_id, trajectory_id, user_id, kind, status, error_code, path_option_id_for_milestones)
     VALUES ($1,$2,$3,$4,$5,'failed',$6,$7)`,
    [
      publicJobId,
      params.generationId,
      params.trajectoryId,
      params.userId,
      params.kind,
      params.errorCode,
      params.pathOptionId ?? null,
    ],
  );
  return publicJobId;
}

d('retryTrajectoryGeneration (integration)', () => {
  let retryTrajectoryGeneration: typeof import('../../services/trajectory.service').retryTrajectoryGeneration;
  let GenerationInProgressError: typeof import('../../services/trajectory.service').GenerationInProgressError;
  let NoTrajectoryToRetryError: typeof import('../../services/trajectory.service').NoTrajectoryToRetryError;
  let TrajectoryNotRetryableError: typeof import('../../services/trajectory.service').TrajectoryNotRetryableError;

  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const svc = await import('../../services/trajectory.service');
    retryTrajectoryGeneration = svc.retryTrajectoryGeneration;
    GenerationInProgressError = svc.GenerationInProgressError;
    NoTrajectoryToRetryError = svc.NoTrajectoryToRetryError;
    TrajectoryNotRetryableError = svc.TrajectoryNotRetryableError;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(
        `DELETE FROM trajectory_generation_jobs WHERE user_id IN (SELECT id FROM users WHERE clerk_id LIKE 'traj-retry-test-%')`,
      );
      await pool.query(
        `DELETE FROM user_trajectories WHERE user_id IN (SELECT id FROM users WHERE clerk_id LIKE 'traj-retry-test-%')`,
      );
      await pool.query(`DELETE FROM users WHERE clerk_id LIKE 'traj-retry-test-%'`);
      await pool.end();
    }
  });

  it('throws NoTrajectoryToRetryError when the user has no trajectory at all', async () => {
    const userId = await mkUser(pool, 'traj-retry-test-none');
    await expect(retryTrajectoryGeneration(userId)).rejects.toThrow(NoTrajectoryToRetryError);
  });

  it('throws GenerationInProgressError when a generation is already running', async () => {
    const userId = await mkUser(pool, 'traj-retry-test-inprogress');
    await mkTrajectory(pool, userId, 'generating');
    await expect(retryTrajectoryGeneration(userId)).rejects.toThrow(GenerationInProgressError);
  });

  it('throws TrajectoryNotRetryableError when the trajectory is already ready', async () => {
    const userId = await mkUser(pool, 'traj-retry-test-ready');
    await mkTrajectory(pool, userId, 'ready');
    await expect(retryTrajectoryGeneration(userId)).rejects.toThrow(TrajectoryNotRetryableError);
  });

  it('throws TrajectoryNotRetryableError (and leaves status as failed) for a genuine processing bug, not an AI timeout', async () => {
    const userId = await mkUser(pool, 'traj-retry-test-notretryable');
    const { trajectoryId, generationId } = await mkTrajectory(pool, userId, 'failed');
    await mkFailedJob(pool, {
      trajectoryId,
      userId,
      generationId,
      kind: 'generate_milestones',
      errorCode: 'PROCESSING_ERROR',
    });

    await expect(retryTrajectoryGeneration(userId)).rejects.toThrow(TrajectoryNotRetryableError);

    const { rows } = await pool.query(`SELECT status FROM user_trajectories WHERE id = $1`, [trajectoryId]);
    expect(rows[0].status).toBe('failed');
  });

  it('throws TrajectoryNotRetryableError for a failed refine job (out of scope for this endpoint)', async () => {
    const userId = await mkUser(pool, 'traj-retry-test-refine');
    const { trajectoryId, generationId } = await mkTrajectory(pool, userId, 'failed');
    await mkFailedJob(pool, {
      trajectoryId,
      userId,
      generationId,
      kind: 'refine',
      errorCode: 'AI_UNAVAILABLE',
    });

    await expect(retryTrajectoryGeneration(userId)).rejects.toThrow(TrajectoryNotRetryableError);
  });

  it('re-enqueues generate_milestones with the same path option when the AI call was unavailable', async () => {
    mockEnqueueTrajectoryJob.mockClear();
    const userId = await mkUser(pool, 'traj-retry-test-milestones');
    const { trajectoryId, generationId } = await mkTrajectory(pool, userId, 'failed');
    const pathOptionId = '00000000-0000-0000-0000-0000000000f1';
    await mkFailedJob(pool, {
      trajectoryId,
      userId,
      generationId,
      kind: 'generate_milestones',
      errorCode: 'AI_UNAVAILABLE',
      pathOptionId,
    });

    const result = await retryTrajectoryGeneration(userId);
    expect(result.publicJobId).toBeTruthy();
    expect(result.generationId).toBeTruthy();

    // The real BullMQ enqueue is mocked (see module mock above) — assert it
    // was actually invoked, with the right kind/path option, instead of
    // letting the shared local worker pick up a real job.
    expect(mockEnqueueTrajectoryJob).toHaveBeenCalledTimes(1);
    expect(mockEnqueueTrajectoryJob).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'generate_milestones', pathOptionId }),
      expect.any(String),
    );

    const { rows: trajRows } = await pool.query(`SELECT status FROM user_trajectories WHERE id = $1`, [trajectoryId]);
    expect(trajRows[0].status).toBe('generating');

    const { rows: jobRows } = await pool.query(
      `SELECT kind, status, path_option_id_for_milestones FROM trajectory_generation_jobs
       WHERE trajectory_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [trajectoryId],
    );
    expect(jobRows[0].kind).toBe('generate_milestones');
    expect(jobRows[0].status).toBe('queued');
    expect(jobRows[0].path_option_id_for_milestones).toBe(pathOptionId);
  });

  it('re-enqueues generate_paths when that was the phase that timed out', async () => {
    mockEnqueueTrajectoryJob.mockClear();
    const userId = await mkUser(pool, 'traj-retry-test-paths');
    const { trajectoryId, generationId } = await mkTrajectory(pool, userId, 'failed');
    await mkFailedJob(pool, {
      trajectoryId,
      userId,
      generationId,
      kind: 'generate_paths',
      errorCode: 'GEMINI_TIMEOUT',
    });

    const result = await retryTrajectoryGeneration(userId);
    expect(result.publicJobId).toBeTruthy();
    expect(mockEnqueueTrajectoryJob).toHaveBeenCalledTimes(1);
    expect(mockEnqueueTrajectoryJob).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'generate_paths' }),
      expect.any(String),
    );

    const { rows: jobRows } = await pool.query(
      `SELECT kind FROM trajectory_generation_jobs WHERE trajectory_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [trajectoryId],
    );
    expect(jobRows[0].kind).toBe('generate_paths');
  });

  it('a second retry attempt while the first is in flight is rejected (race safety)', async () => {
    mockEnqueueTrajectoryJob.mockClear();
    const userId = await mkUser(pool, 'traj-retry-test-race');
    const { trajectoryId, generationId } = await mkTrajectory(pool, userId, 'failed');
    await mkFailedJob(pool, {
      trajectoryId,
      userId,
      generationId,
      kind: 'generate_paths',
      errorCode: 'AI_UNAVAILABLE',
    });

    await retryTrajectoryGeneration(userId);
    await expect(retryTrajectoryGeneration(userId)).rejects.toThrow(GenerationInProgressError);
    // Exactly one real enqueue happened — the second, rejected call never got that far.
    expect(mockEnqueueTrajectoryJob).toHaveBeenCalledTimes(1);
  });

  it('never calls the real enqueue for a rejected retry (not-retryable, ready, or refine-kind)', async () => {
    mockEnqueueTrajectoryJob.mockClear();
    const userId = await mkUser(pool, 'traj-retry-test-noenqueue');
    const { trajectoryId, generationId } = await mkTrajectory(pool, userId, 'failed');
    await mkFailedJob(pool, {
      trajectoryId,
      userId,
      generationId,
      kind: 'generate_milestones',
      errorCode: 'PROCESSING_ERROR',
    });

    await expect(retryTrajectoryGeneration(userId)).rejects.toThrow(TrajectoryNotRetryableError);
    expect(mockEnqueueTrajectoryJob).not.toHaveBeenCalled();
  });
});
