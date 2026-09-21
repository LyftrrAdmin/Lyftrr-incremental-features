import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config', () => ({
  config: {
    AI_SERVICE_URL: 'http://ai.test',
    AI_INTERNAL_API_KEY: 'test-key',
    TRAJECTORY_JOB_DEADLINE_MS: 600_000,
  },
}));

vi.mock('../trajectory.service', () => ({
  loadProfileSnapshot: vi.fn().mockResolvedValue({ current_role: 'Software Engineer' }),
  parsePathOptionId: vi.fn((id: string) => (id.startsWith('path_') ? id.slice(5) : null)),
}));

const redisStore = new Map<string, string>();
const redisGet = vi.fn(async (key: string) => redisStore.get(key) ?? null);
const redisSet = vi.fn(async (key: string, value: string) => {
  redisStore.set(key, value);
  return 'OK';
});
vi.mock('../../lib/redis', () => ({
  getRedisClient: () => ({ get: redisGet, set: redisSet }),
}));

const dbSelectResult: { catalogTrajectoryId: string | null }[] = [];
vi.mock('../../db', () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => dbSelectResult,
        }),
      }),
    }),
  }),
}));

const VALID_SUMMARY = {
  header: { trackLabel: 'Track', stageCount: 3, typicalTimelineLabel: '1-2 years' },
  careerOutlook: { caption: 'x', nodes: [] },
  commitment: {
    learningInvestmentLabel: 'x',
    learningInvestmentCaption: 'x',
    averageTimelineLabel: 'x',
    averageTimelineCaption: 'x',
    weeklyEffortLabel: 'x',
    weeklyEffortCaption: 'x',
    successRateLabel: 'x',
    successRateCaption: 'x',
    footerNote: 'x',
  },
  skillsYouWillBuild: [],
  thingsToKnow: { bullets: [], aiImpact: { level: 'medium', summary: 'x', detail: '' } },
  decisionPoints: [],
};

vi.mock('../../contracts/trajectory', () => ({
  trajectorySummarySchema: { safeParse: (json: unknown) => ({ success: true, data: json }) },
}));

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

describe('getTrajectorySummaryForPath', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    redisStore.clear();
    dbSelectResult.length = 0;
    dbSelectResult.push({ catalogTrajectoryId: 'traj_gen_abc123' });
  });

  it('calls the AI service and caches a successful summary', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => VALID_SUMMARY });
    const { getTrajectorySummaryForPath } = await import('../trajectory-summary.service');

    const result = await getTrajectorySummaryForPath('user-1', 'path_abc');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ summary: VALID_SUMMARY });
    expect(redisSet).toHaveBeenCalledWith(
      'trajectory:summary:cache:user-1:traj_gen_abc123',
      JSON.stringify(VALID_SUMMARY),
      'EX',
      3600,
    );
  });

  it('serves a cached summary on the next call without hitting the AI service again', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => VALID_SUMMARY });
    const { getTrajectorySummaryForPath } = await import('../trajectory-summary.service');

    await getTrajectorySummaryForPath('user-1', 'path_abc');
    fetchMock.mockClear();
    const second = await getTrajectorySummaryForPath('user-1', 'path_abc');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(second).toEqual({ summary: VALID_SUMMARY });
  });

  it('never caches an ai_unavailable result, so the next call retries the AI service', async () => {
    fetchMock.mockRejectedValue(new Error('AbortError'));
    const { getTrajectorySummaryForPath } = await import('../trajectory-summary.service');

    const first = await getTrajectorySummaryForPath('user-1', 'path_abc');
    expect(first).toEqual({ summary: null, reason: 'ai_unavailable' });
    expect(redisSet).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue({ ok: true, json: async () => VALID_SUMMARY });
    const second = await getTrajectorySummaryForPath('user-1', 'path_abc');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(second).toEqual({ summary: VALID_SUMMARY });
  });

  it('returns no_catalog_match without calling the AI service for a generated/stub path', async () => {
    dbSelectResult.length = 0;
    dbSelectResult.push({ catalogTrajectoryId: null });
    const { getTrajectorySummaryForPath } = await import('../trajectory-summary.service');

    const result = await getTrajectorySummaryForPath('user-1', 'path_abc');

    expect(result).toEqual({ summary: null, reason: 'no_catalog_match' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
