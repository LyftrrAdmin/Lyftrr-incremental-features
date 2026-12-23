import { describe, it, expect, vi, beforeEach } from 'vitest';

// Minimal fake of the drizzle query chains webinar.service uses on this path.
const q = vi.hoisted(() => ({
  selects: [] as unknown[][],
  updates: [] as unknown[][],
  executes: 0,
}));

const mocks = vi.hoisted(() => ({
  config: {
    HMS_WEBINAR_TEMPLATE_ID: 'tmpl-webinar' as string | undefined,
    WEBINAR_JOIN_EARLY_MINUTES: 15,
    WEBINAR_HOSTS_VERIFIED_LIFTERS_ONLY: false,
    WEBINAR_PAID_ENABLED: false,
    WEBINAR_MAX_UPCOMING_PER_HOST: 5,
  },
  hmsConfigured: vi.fn(() => true),
  createHmsRoomNamed: vi.fn(async () => 'room-new'),
  createAuthToken: vi.fn(() => 'signed-token'),
}));

vi.mock('../../config', () => ({ config: mocks.config }));
vi.mock('../../db', () => {
  const chain = (result: () => unknown) => {
    const c: Record<string, unknown> = {};
    for (const k of ['from', 'where', 'innerJoin', 'leftJoin', 'set', 'values']) c[k] = () => c;
    c['limit'] = async () => result();
    c['returning'] = async () => result();
    return c;
  };
  return {
    getDb: () => ({
      select: () => chain(() => q.selects.shift() ?? []),
      update: () => chain(() => q.updates.shift() ?? []),
      execute: async () => {
        q.executes += 1;
        return { rows: [] };
      },
    }),
  };
});
vi.mock('../../services/video.service', () => ({
  hmsConfigured: mocks.hmsConfigured,
  createHmsRoomNamed: mocks.createHmsRoomNamed,
  createAuthToken: mocks.createAuthToken,
  disableHmsRoom: vi.fn(),
  VideoProviderError: class extends Error {},
  VideoServiceNotConfiguredError: class extends Error {},
}));
vi.mock('../../services/feed-guard', () => ({ assertContentAllowed: vi.fn() }));
vi.mock('../../services/post.service', () => ({ mapTagsToSkills: vi.fn(), writeAudit: vi.fn() }));
vi.mock('../../services/feed-notify', () => ({ notifyUser: vi.fn() }));

import { getWebinarRoomPass, hostPermission, joinWebinar } from '../../services/webinar.service';

const HOST = '11111111-1111-1111-1111-111111111111';
const MEMBER = '22222222-2222-2222-2222-222222222222';

function webinar(over: Record<string, unknown> = {}) {
  return {
    id: 'w1',
    host_id: HOST,
    title: 'SQL window functions',
    slug: 'sql-window-functions-ab12',
    status: 'published',
    hidden_at: null,
    starts_at: new Date(Date.now() + 5 * 60_000), // inside the 15-minute early-join window
    duration_minutes: 60,
    join_url: null,
    video_provider: 'lyftrr',
    hms_room_id: null,
    ...over,
  };
}

const registration = (over: Record<string, unknown> = {}) => ({ id: 'reg-1', name: 'Guest Person', status: 'registered', attended_at: null, ...over });

beforeEach(() => {
  q.selects = [];
  q.updates = [];
  q.executes = 0;
  mocks.config.HMS_WEBINAR_TEMPLATE_ID = 'tmpl-webinar';
  mocks.hmsConfigured.mockReturnValue(true);
  mocks.createHmsRoomNamed.mockClear();
  mocks.createAuthToken.mockClear();
});

describe('getWebinarRoomPass', () => {
  it('gives the host the host role and creates + stores the room on first join', async () => {
    q.selects.push([webinar()], [{ name: 'Host Person' }]);
    q.updates.push([{ id: 'room-new' }]);

    const pass = await getWebinarRoomPass('w1', HOST);

    expect(pass).toMatchObject({ auth_token: 'signed-token', role: 'host', user_name: 'Host Person' });
    expect(pass.webinar).toMatchObject({ id: 'w1', host_name: 'Host Person', slug: 'sql-window-functions-ab12' });
    expect(mocks.createHmsRoomNamed).toHaveBeenCalledWith(expect.objectContaining({ name: 'lyftrr-webinar-w1', templateId: 'tmpl-webinar' }));
    expect(mocks.createAuthToken).toHaveBeenCalledWith(expect.objectContaining({ roomId: 'room-new', userId: HOST, role: 'host' }));
    expect(q.executes).toBe(0); // the host is not counted as an attendee
  });

  it('reuses an existing room', async () => {
    q.selects.push([webinar({ hms_room_id: 'room-old' })], [registration({ user_id: MEMBER })], [{ name: 'Host Person' }]);
    q.updates.push([{ id: 'reg-1' }]);

    await getWebinarRoomPass('w1', MEMBER);

    expect(mocks.createHmsRoomNamed).not.toHaveBeenCalled();
    expect(mocks.createAuthToken).toHaveBeenCalledWith(expect.objectContaining({ roomId: 'room-old', userId: MEMBER, role: 'attendee' }));
  });

  it('lets a guest in with their private token, as an attendee, and records attendance', async () => {
    q.selects.push([webinar({ hms_room_id: 'room-old' })], [registration()], [{ name: 'Host Person' }]);
    q.updates.push([{ id: 'reg-1' }]);

    const pass = await getWebinarRoomPass('w1', null, 'guest-token-0123456789abcdef');

    expect(pass).toMatchObject({ role: 'attendee', user_name: 'Guest Person' });
    expect(mocks.createAuthToken).toHaveBeenCalledWith(expect.objectContaining({ userId: 'guest-reg-1', role: 'attendee' }));
    expect(q.executes).toBe(1); // attended_count + 1
  });

  it('uses the room another joiner stored first', async () => {
    q.selects.push([webinar()], [{ id: 'room-winner' }], [{ name: 'Host Person' }]);
    q.updates.push([]); // our conditional update lost the race

    await getWebinarRoomPass('w1', HOST);
    expect(mocks.createAuthToken).toHaveBeenCalledWith(expect.objectContaining({ roomId: 'room-winner' }));
  });

  it('refuses people who are not registered', async () => {
    q.selects.push([webinar()], []);
    await expect(getWebinarRoomPass('w1', MEMBER)).rejects.toMatchObject({ status: 403, code: 'not_registered' });
  });

  it('refuses before the join window opens', async () => {
    q.selects.push([webinar({ starts_at: new Date(Date.now() + 3 * 3_600_000) })]);
    await expect(getWebinarRoomPass('w1', HOST)).rejects.toMatchObject({ status: 403, code: 'join_not_open' });
  });

  it('refuses webinars that use an external link', async () => {
    q.selects.push([webinar({ video_provider: 'external', join_url: 'https://zoom.us/j/1' })]);
    await expect(getWebinarRoomPass('w1', HOST)).rejects.toMatchObject({ status: 409, code: 'not_a_lyftrr_webinar' });
  });

  it('is unavailable without a webinar template', async () => {
    mocks.config.HMS_WEBINAR_TEMPLATE_ID = undefined;
    q.selects.push([webinar()]);
    await expect(getWebinarRoomPass('w1', HOST)).rejects.toMatchObject({ status: 503, code: 'lyftrr_video_unavailable' });
  });
});

describe('joinWebinar', () => {
  it('sends built-in webinars to the Lyftrr room, keeping a guest token', async () => {
    q.selects.push([webinar()], [registration()]);
    q.updates.push([{ id: 'reg-1' }]);
    await expect(joinWebinar('w1', null, 'guest-token-0123456789abcdef')).resolves.toEqual({
      join_url: '/webinars/room/w1?t=guest-token-0123456789abcdef',
    });
  });

  it('still returns the external link for other webinars', async () => {
    q.selects.push([webinar({ video_provider: 'external', join_url: 'https://zoom.us/j/1' })]);
    await expect(joinWebinar('w1', HOST)).resolves.toEqual({ join_url: 'https://zoom.us/j/1' });
  });
});

describe('hostPermission', () => {
  const notAdmin = () => q.selects.push([{ a: false }]);

  it('never lets Risers host, even with the verification requirement off', async () => {
    mocks.config.WEBINAR_HOSTS_VERIFIED_LIFTERS_ONLY = false;
    notAdmin();
    await expect(hostPermission('u1', 'riser')).resolves.toEqual({ can_host: false, reason: 'hosting_lifters_only' });
  });

  it('lets any Lifter host when the verification requirement is off', async () => {
    mocks.config.WEBINAR_HOSTS_VERIFIED_LIFTERS_ONLY = false;
    notAdmin();
    await expect(hostPermission('u1', 'lifter')).resolves.toEqual({ can_host: true, reason: null });
    notAdmin();
    await expect(hostPermission('u1', 'both')).resolves.toEqual({ can_host: true, reason: null });
  });

  it('asks unverified Lifters to get verified when the requirement is on', async () => {
    mocks.config.WEBINAR_HOSTS_VERIFIED_LIFTERS_ONLY = true;
    notAdmin();
    q.selects.push([{ status: 'pending' }]);
    await expect(hostPermission('u1', 'lifter')).resolves.toEqual({ can_host: false, reason: 'hosting_requires_verification' });
    mocks.config.WEBINAR_HOSTS_VERIFIED_LIFTERS_ONLY = false;
  });

  it('always lets admins host', async () => {
    q.selects.push([{ a: true }]);
    await expect(hostPermission('u1', 'riser')).resolves.toEqual({ can_host: true, reason: null });
  });
});
