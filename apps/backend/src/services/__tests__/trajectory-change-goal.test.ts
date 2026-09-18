import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GenerationInProgressError, regenerateTrajectoryForNewGoal } from '../trajectory.service';

vi.mock('../../db', () => ({
  getDb: vi.fn(),
}));

vi.mock('../user-profile.service', () => ({
  patchUserProfile: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../workers/trajectory.queue', () => ({
  enqueueTrajectoryJob: vi.fn().mockResolvedValue(undefined),
  cancelPendingTrajectoryJobsForUser: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../trajectory-redis', () => ({
  publishTrajectoryGen: vi.fn().mockResolvedValue(undefined),
  publishTrajectoryUpd: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../user-skills.service', () => ({
  loadUserSkillProficiency: vi.fn().mockResolvedValue([]),
}));

const AUTH = {
  userId: 'user-1',
  clerkId: 'clerk-1',
  plan: 'rise',
  userType: 'riser' as const,
};

function makeChangeGoalDb(options: {
  existing?: { id: string; selected_path_id: string | null; status: string; generation_id: string };
  activeJob?: { id: string };
}) {
  const selectResults: unknown[][] = [
    options.existing ? [options.existing] : [],
    options.activeJob ? [options.activeJob] : [],
    [],
  ];
  let selectCallIndex = 0;
  const select = vi.fn().mockImplementation(() => ({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockImplementation(() => {
          const result = selectResults[selectCallIndex] ?? [];
          selectCallIndex += 1;
          return Promise.resolve(result);
        }),
      }),
    }),
  }));

  const updateSet = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
  const update = vi.fn().mockReturnValue({ set: updateSet });
  const insertReturning = vi.fn().mockResolvedValue([{ id: options.existing?.id ?? 'traj-1' }]);
  const insertValues = vi.fn().mockReturnValue({ returning: insertReturning });
  const insert = vi.fn().mockReturnValue({ values: insertValues });
  const deleteWhere = vi.fn().mockResolvedValue(undefined);
  const del = vi.fn().mockReturnValue({ where: deleteWhere });

  return { select, update, insert, delete: del, _updateSet: updateSet };
}

describe('regenerateTrajectoryForNewGoal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not 409 when the user never selected a path and a generate_paths job is leftover', async () => {
    const db = makeChangeGoalDb({
      existing: {
        id: 'traj-1',
        selected_path_id: null,
        status: 'generating',
        generation_id: 'gen-1',
      },
      activeJob: { id: 'job-1' },
    });
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);
    const { cancelPendingTrajectoryJobsForUser } = await import('../../workers/trajectory.queue');
    const { patchUserProfile } = await import('../user-profile.service');

    const result = await regenerateTrajectoryForNewGoal(AUTH, 'Tech Lead');

    expect(cancelPendingTrajectoryJobsForUser).toHaveBeenCalledWith('user-1');
    expect(patchUserProfile).toHaveBeenCalledWith('user-1', { targetRole: 'Tech Lead' });
    // patchUserProfile has no movement_type field, so a goal change must set it
    // directly — otherwise regeneration keeps retrieving paths for the OLD
    // goal's track (confirmed live: switching goals without this still
    // returned paths in the prior career track).
    expect(db._updateSet).toHaveBeenCalledWith({ movement_type: 'switch_careers' });
    expect(result.jobId).toMatch(/^job_/);
    expect(result.estimatedSeconds).toBe(60);
  });

  it('still 409s when a committed trajectory already has a job in flight', async () => {
    const db = makeChangeGoalDb({
      existing: {
        id: 'traj-1',
        selected_path_id: 'path-1',
        status: 'ready',
        generation_id: 'gen-1',
      },
      activeJob: { id: 'job-1' },
    });
    const { getDb } = await import('../../db');
    (getDb as ReturnType<typeof vi.fn>).mockReturnValue(db);

    await expect(regenerateTrajectoryForNewGoal(AUTH, 'Tech Lead')).rejects.toThrow(
      GenerationInProgressError,
    );
  });
});
