/**
 * The milestone checklist panel.
 *
 * Three claims are asserted against the real DOM, because all three are
 * statements about what the user can click:
 *   - a detail line and a gain line render, and neither is checkable (A9);
 *   - a legacy milestone with no details and no gain renders as it did (A10);
 *   - the `recommendedActions` fallback is read-only, because its ticks were
 *     never saved anywhere (A8, decision D8).
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  RoadmapData,
  TrajectoryActivity,
  TrajectoryPayload,
} from '@/lib/rise-api';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('stageId=stage-1'),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/stage-details',
}));

vi.mock('@/lib/clerk-react', () => ({
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: true,
    userId: 'user-1',
    getToken: async () => 'token',
  }),
}));

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/authed-sse-fetch', () => ({
  createAuthedSseFetch: () => vi.fn(),
}));

vi.mock('@/hooks/useRedirectAwayIfWrongRole', () => ({
  useRedirectAwayIfWrongRole: () => undefined,
}));

vi.mock('@/lib/gamification-event', () => ({
  recordMilestoneOrStageEvent: vi.fn(),
}));

vi.mock('@/lib/connect', () => ({
  fetchLifters: vi.fn().mockResolvedValue({ lifters: [] }),
}));

const fetchRoadmapMock = vi.fn();
const fetchTrajectoryMock = vi.fn();
const patchActivityMock = vi.fn();

vi.mock('@/lib/rise-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/rise-api')>();
  return {
    ...actual,
    fetchRoadmap: (...args: unknown[]) => fetchRoadmapMock(...args),
    fetchTrajectory: (...args: unknown[]) => fetchTrajectoryMock(...args),
    patchTrajectoryActivity: (...args: unknown[]) => patchActivityMock(...args),
    patchMilestoneStatus: vi.fn(),
  };
});

import StageDetailsPage from '../page';

const MILESTONE_NAME = 'Implement performance tests for a critical module';

function roadmap(): RoadmapData {
  return {
    pathName: 'Senior Engineer to Staff Engineer',
    generatedAt: '2026-01-01T00:00:00.000Z',
    isGated: false,
    summary: {
      totalValueUnlockedInr: 0,
      thisMonthInr: 0,
      milestonesComplete: 0,
      milestonesTotal: 1,
      currentStageNumber: 1,
      currentStageName: 'Foundation',
      progressPct: 0,
      timeToNextStageLabel: '6 months',
    },
    stages: [
      {
        id: 'stage-1',
        number: 1,
        name: 'Foundation',
        timelineLabel: '0-6 months',
        status: 'active',
        stageCompletionPct: 0,
        milestones: [
          {
            id: 'ms-1',
            name: MILESTONE_NAME,
            completionCriteria: '',
            status: 'in_progress',
            completionPercent: 0,
            careerValueInr: 400000,
            completedAt: null,
          },
        ],
        skillGaps: { have: [], need: [] },
        blockers: [],
      },
    ],
  };
}

function activity(over: Partial<TrajectoryActivity> = {}): TrajectoryActivity {
  return {
    id: 'act-1',
    action: 'Publish the performance test report',
    skillKey: 'performance_testing',
    status: 'not_started',
    activityOrder: 1,
    ...over,
  };
}

function trajectory(
  activities: TrajectoryActivity[],
  recommendedActions: string[] = [],
): { trajectory: TrajectoryPayload } {
  return {
    trajectory: {
      id: 'traj-1',
      pathName: 'Senior Engineer to Staff Engineer',
      timelineLabel: '0-6 months',
      salaryLpa: '30',
      stages: [
        {
          id: 'stage-1',
          number: 1,
          name: 'Foundation',
          timelineLabel: '0-6 months',
          milestoneCount: 1,
          skills: [],
          milestones: [
            {
              id: 'ms-1',
              name: MILESTONE_NAME,
              description: '',
              recommendedActions,
              rationale: 'Build credibility',
              careerValueInr: 400000,
              status: 'in_progress',
              completionPercent: 0,
              activities,
            },
          ],
        },
      ],
    } as unknown as TrajectoryPayload,
  };
}

async function renderPanel() {
  render(<StageDetailsPage />);
  // No click needed: once the roadmap loads, the page auto-expands the
  // milestone it considers next (`setExpandedId` in the load effect), so the
  // checklist panel is already open. Clicking the heading would collapse it.
  const matches = await screen.findAllByText(MILESTONE_NAME);
  const heading = matches.find((el) => el.tagName === 'H3');
  expect(heading, 'no <h3> milestone heading found').toBeTruthy();
  return heading!;
}

describe('milestone checklist panel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchRoadmapMock.mockResolvedValue(roadmap());
    patchActivityMock.mockResolvedValue({ status: 'ok' });
  });

  it('renders detail lines and the gain line as read-only text', async () => {
    fetchTrajectoryMock.mockResolvedValue(
      trajectory([
        activity({
          details: ['JMeter: scripting and distributed runs', 'Ranked list of findings'],
          gain: 'Written proof a reviewer can check',
        }),
      ]),
    );

    await renderPanel();

    const detail = await screen.findByText('Ranked list of findings');
    expect(detail).toBeTruthy();
    expect(screen.getByText('JMeter: scripting and distributed runs')).toBeTruthy();
    expect(screen.getByText(/Written proof a reviewer can check/)).toBeTruthy();

    // Exactly one checkbox: the action row. Detail and gain lines add none,
    // so they can never affect completion.
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(1);
    expect(checkboxes[0]?.textContent).toContain('Publish the performance test report');

    // The detail line is not inside anything clickable.
    expect(detail.closest('button')).toBeNull();
    expect(detail.closest('[role="checkbox"]')).toBeNull();
  });

  it('clicking a detail line does not patch an activity', async () => {
    fetchTrajectoryMock.mockResolvedValue(
      trajectory([
        activity({ details: ['Ranked list of findings', 'Before metrics'], gain: 'A payoff' }),
      ]),
    );

    await renderPanel();
    const detail = await screen.findByText('Ranked list of findings');
    await userEvent.click(detail);

    expect(patchActivityMock).not.toHaveBeenCalled();
  });

  it('renders a legacy activity with no details and no gain exactly as before', async () => {
    fetchTrajectoryMock.mockResolvedValue(trajectory([activity()]));

    await renderPanel();

    const checkboxes = await screen.findAllByRole('checkbox');
    expect(checkboxes).toHaveLength(1);
    expect(screen.getByText('Publish the performance test report')).toBeTruthy();
    expect(screen.queryByText(/Outcome:/)).toBeNull();
  });

  it('makes the recommendedActions fallback read-only and says so', async () => {
    // No activity rows: these strings have nothing persisted behind them, so a
    // tick had nowhere to be saved and was discarded on reload.
    fetchTrajectoryMock.mockResolvedValue(
      trajectory([], ['Publish the performance test report', 'Shadow a load test']),
    );

    await renderPanel();

    expect(await screen.findByText(/Preview only/)).toBeTruthy();
    expect(screen.getByText('Publish the performance test report')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();

    await userEvent.click(screen.getByText('Shadow a load test'));
    await waitFor(() => expect(patchActivityMock).not.toHaveBeenCalled());
  });
});
