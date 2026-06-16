import { describe, expect, it } from 'vitest';
import {
  trajectoryGenerationSseSchema,
  trajectoryPathOptionSchema,
  trajectoryUpdatesSseSchema,
} from '../../contracts/trajectory';

describe('trajectory contract Zod — SSE wire payloads', () => {
  it('parses generation discriminated union samples', () => {
    const queued = trajectoryGenerationSseSchema.parse({
      type: 'queued',
      jobId: 'job_a',
      generationId: 'gen_b',
      estimatedSeconds: 35,
    });
    expect(queued.type).toBe('queued');

    const complete = trajectoryGenerationSseSchema.parse({
      type: 'complete',
      jobId: 'job_a',
      generationId: 'gen_b',
      trajectoryId: 'traj_x',
    });
    expect(complete.type).toBe('complete');

    const failed = trajectoryGenerationSseSchema.parse({
      type: 'failed',
      jobId: 'job_a',
      generationId: 'gen_b',
      errorCode: 'GEMINI_TIMEOUT',
      retryable: true,
    });
    expect(failed.type).toBe('failed');
    if (failed.type !== 'failed') throw new Error('unreachable');
    expect(failed.errorCode).toBe('GEMINI_TIMEOUT');

    const pathsReady = trajectoryGenerationSseSchema.parse({
      type: 'paths_ready',
      jobId: 'job_a',
      generationId: 'gen_b',
      paths: [
        trajectoryPathOptionSchema.parse({
          id: 'path_abc',
          generationId: 'gen_b',
          pathName: 'Track A',
          matchScorePct: 90,
          isBestMatch: true,
          roiIndicator: '2x',
          salaryLpa: '35-50',
          timelineLabel: '2y',
          skillGapCount: 2,
          effortLevel: 'very_high',
          isSelected: false,
        }),
      ],
    });
    expect(pathsReady.type).toBe('paths_ready');
    if (pathsReady.type !== 'paths_ready') throw new Error('unreachable');
    expect(pathsReady.paths).toHaveLength(1);
  });

  it('parses paths_ready with optional catalogTrajectoryId', () => {
    const pathsReady = trajectoryGenerationSseSchema.parse({
      type: 'paths_ready',
      jobId: 'job_a',
      generationId: 'gen_b',
      paths: [
        trajectoryPathOptionSchema.parse({
          id: 'path_abc',
          generationId: 'gen_b',
          pathName: 'Catalog track',
          matchScorePct: 90,
          isBestMatch: true,
          roiIndicator: '2x',
          salaryLpa: '35-50',
          timelineLabel: '2y',
          skillGapCount: 2,
          effortLevel: 'very_high',
          isSelected: false,
          catalogTrajectoryId: 'traj_seed_eng_mgr',
        }),
      ],
    });
    expect(pathsReady.type).toBe('paths_ready');
    if (pathsReady.type !== 'paths_ready') throw new Error('unreachable');
    expect(pathsReady.paths[0]?.catalogTrajectoryId).toBe('traj_seed_eng_mgr');
  });

  it('parses updates discriminated union samples', () => {
    const ms = trajectoryUpdatesSseSchema.parse({
      type: 'milestone_updated',
      milestoneId: 'ms_1',
      stageId: 'st_1',
      status: 'done',
      stageCompletionPct: 80,
      trajectoryProgressPct: 40,
    });
    expect(ms.type).toBe('milestone_updated');

    const st = trajectoryUpdatesSseSchema.parse({
      type: 'stats_updated',
      stats: {
        totalSkills: 4,
        skillsAcquired: 1,
        totalMilestones: 6,
        milestonesDone: 2,
        estCompletionMonths: 8,
      },
    });
    expect(st.type).toBe('stats_updated');

    const roi = trajectoryUpdatesSseSchema.parse({
      type: 'roi_updated',
      totalValueInr: 50_000,
      thisMonthInr: 20_000,
      milestoneContributionInr: 50_000,
      sessionsContributionInr: 0,
    });
    expect(roi.type).toBe('roi_updated');
  });
});
