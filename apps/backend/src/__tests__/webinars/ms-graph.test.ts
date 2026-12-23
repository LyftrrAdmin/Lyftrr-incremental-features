import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createTeamsEvent, getGraphToken, GraphError, resetGraphTokenCache } from '../../lib/ms-graph';

const creds = { tenantId: 'tenant-1', clientId: 'client-1', clientSecret: 'secret-1' };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('ms-graph client', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resetGraphTokenCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('creates a Teams event with the host as required attendee and returns the join URL', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok', expires_in: 3600 }))
      .mockResolvedValueOnce(json(201, { id: 'evt-1', onlineMeeting: { joinUrl: 'https://teams.microsoft.com/l/meetup-join/abc' } }));

    const start = new Date('2027-01-10T10:00:00.000Z');
    const r = await createTeamsEvent(creds, {
      organizerUpn: 'infra@lyftrr.ai',
      subject: 'Lyftrr webinar: SQL',
      body: 'hello',
      start,
      end: new Date(start.getTime() + 60 * 60_000),
      attendee: { email: 'host@example.com', name: 'Host' },
    });

    expect(r).toEqual({ eventId: 'evt-1', joinUrl: 'https://teams.microsoft.com/l/meetup-join/abc' });

    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0]!;
    expect(tokenUrl).toBe('https://login.microsoftonline.com/tenant-1/oauth2/v2.0/token');
    expect(String(tokenInit.body)).toContain('grant_type=client_credentials');

    const [eventUrl, eventInit] = fetchMock.mock.calls[1]!;
    expect(eventUrl).toBe('https://graph.microsoft.com/v1.0/users/infra%40lyftrr.ai/events');
    expect(eventInit.headers.Authorization).toBe('Bearer tok');
    const sent = JSON.parse(eventInit.body);
    expect(sent).toMatchObject({
      isOnlineMeeting: true,
      onlineMeetingProvider: 'teamsForBusiness',
      start: { dateTime: '2027-01-10T10:00:00.000', timeZone: 'UTC' },
      end: { dateTime: '2027-01-10T11:00:00.000', timeZone: 'UTC' },
      attendees: [{ type: 'required', emailAddress: { address: 'host@example.com', name: 'Host' } }],
    });
  });

  it('caches the app token between calls', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { access_token: 'tok', expires_in: 3600 }));
    await getGraphToken(creds);
    await getGraphToken(creds);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('surfaces the Graph error code without the response body', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'tok', expires_in: 3600 }))
      .mockResolvedValueOnce(json(403, { error: { code: 'ErrorAccessDenied', message: 'Access is denied.' } }));
    const err = await createTeamsEvent(creds, {
      organizerUpn: 'infra@lyftrr.ai', subject: 's', body: 'b', start: new Date(), end: new Date(), attendee: { email: 'a@b.c', name: 'A' },
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GraphError);
    expect((err as GraphError).status).toBe(403);
    expect((err as GraphError).code).toBe('ErrorAccessDenied');
  });

  it('reports a bad client secret as a token error', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { error: 'invalid_client' }));
    await expect(getGraphToken(creds)).rejects.toMatchObject({ status: 401, code: 'invalid_client' });
  });
});

