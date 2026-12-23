import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GraphError } from '../../lib/ms-graph';

const mocks = vi.hoisted(() => ({
  config: {
    MS_GRAPH_TENANT_ID: 'tenant-1' as string | undefined,
    MS_GRAPH_CLIENT_ID: 'client-1',
    MS_GRAPH_CLIENT_SECRET: 'secret-1',
    TEAMS_ORGANIZER_UPN: 'infra@lyftrr.ai',
  },
  hostPermission: vi.fn(),
  assertContentAllowed: vi.fn(),
  createTeamsEvent: vi.fn(),
  hostRow: [{ email: 'host@example.com', name: 'Host Person' }] as { email: string; name: string }[],
}));

vi.mock('../../config', () => ({ config: mocks.config }));
vi.mock('../../services/webinar.service', () => ({ hostPermission: mocks.hostPermission }));
vi.mock('../../services/feed-guard', () => ({ assertContentAllowed: mocks.assertContentAllowed }));
vi.mock('../../db', () => ({
  getDb: () => ({ select: () => ({ from: () => ({ where: () => ({ limit: async () => mocks.hostRow }) }) }) }),
}));
vi.mock('../../lib/ms-graph', async (orig) => ({
  ...(await orig<typeof import('../../lib/ms-graph')>()),
  createTeamsEvent: mocks.createTeamsEvent,
}));

import { generateTeamsLink, teamsLinkAvailable } from '../../services/webinar-teams.service';

describe('generateTeamsLink', () => {
  const input = { title: 'SQL window functions', starts_at: new Date(Date.now() + 86_400_000).toISOString(), duration_minutes: 60 };

  beforeEach(() => {
    mocks.config.MS_GRAPH_TENANT_ID = 'tenant-1';
    mocks.hostPermission.mockResolvedValue({ can_host: true, reason: null });
    mocks.assertContentAllowed.mockResolvedValue(undefined);
    mocks.createTeamsEvent.mockReset().mockResolvedValue({ eventId: 'e1', joinUrl: 'https://teams.microsoft.com/l/x' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('creates the meeting as infra@ with the caller as required attendee', async () => {
    await expect(generateTeamsLink('u1', 'lifter', input)).resolves.toEqual({
      join_url: 'https://teams.microsoft.com/l/x',
      invited_email: 'host@example.com',
    });
    const [, ev] = mocks.createTeamsEvent.mock.calls[0]!;
    expect(ev.organizerUpn).toBe('infra@lyftrr.ai');
    expect(ev.attendee).toEqual({ email: 'host@example.com', name: 'Host Person' });
    expect(ev.end.getTime() - ev.start.getTime()).toBe(60 * 60_000);
  });

  it('refuses users who may not host', async () => {
    mocks.hostPermission.mockResolvedValue({ can_host: false, reason: 'hosting_lifters_only' });
    await expect(generateTeamsLink('u1', 'riser', input)).rejects.toMatchObject({ status: 403, code: 'hosting_lifters_only' });
    expect(mocks.createTeamsEvent).not.toHaveBeenCalled();
  });

  it('is unavailable until Graph credentials are configured', async () => {
    mocks.config.MS_GRAPH_TENANT_ID = undefined;
    expect(teamsLinkAvailable()).toBe(false);
    await expect(generateTeamsLink('u1', 'lifter', input)).rejects.toMatchObject({ status: 503, code: 'teams_unavailable' });
  });

  it('rejects a start time in the past', async () => {
    await expect(generateTeamsLink('u1', 'lifter', { ...input, starts_at: '2020-01-01T00:00:00.000Z' }))
      .rejects.toMatchObject({ status: 400, code: 'start_in_past' });
  });

  it('maps Graph failures to teams_link_failed', async () => {
    mocks.createTeamsEvent.mockRejectedValue(new GraphError(403, 'ErrorAccessDenied'));
    await expect(generateTeamsLink('u1', 'lifter', input)).rejects.toMatchObject({ status: 502, code: 'teams_link_failed' });
  });
});
