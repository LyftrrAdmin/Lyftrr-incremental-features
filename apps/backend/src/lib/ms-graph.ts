/**
 * Minimal Microsoft Graph client (app-only, client-credentials flow) used to
 * create Teams meetings for webinars. No SDK: two plain HTTPS calls.
 *
 * Entra app needs the Microsoft Graph *application* permission
 * `Calendars.ReadWrite` with admin consent. Restrict it to the organiser
 * mailbox with an Exchange application access policy so the app cannot touch
 * any other calendar.
 */

const GRAPH = 'https://graph.microsoft.com/v1.0';
const REQUEST_TIMEOUT_MS = 15_000;

export interface GraphCredentials {
  tenantId: string;
  clientId: string;
  clientSecret: string;
}

export class GraphError extends Error {
  constructor(
    public readonly status: number,
    /** Graph/Entra error code, e.g. `ErrorAccessDenied`, `invalid_client`. Never contains secrets. */
    public readonly code: string,
  ) {
    super(`graph_${status}_${code}`);
  }
}

let cached: { key: string; token: string; expiresAt: number } | null = null;

/** For tests. */
export function resetGraphTokenCache(): void {
  cached = null;
}

async function readError(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as { error?: string | { code?: string } };
    if (typeof j.error === 'string') return j.error;
    return j.error?.code ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function getGraphToken(creds: GraphCredentials): Promise<string> {
  const key = `${creds.tenantId}:${creds.clientId}`;
  // Refresh a minute early so a token never expires mid-request.
  if (cached && cached.key === key && cached.expiresAt - 60_000 > Date.now()) return cached.token;

  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(creds.tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      scope: 'https://graph.microsoft.com/.default',
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new GraphError(res.status, await readError(res));
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cached = { key, token: j.access_token, expiresAt: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

export interface TeamsEventInput {
  organizerUpn: string;
  subject: string;
  /** Plain text shown in the invite body. */
  body: string;
  start: Date;
  end: Date;
  /** Added as a *required* attendee and sent the invite. */
  attendee: { email: string; name: string };
}

export interface TeamsEventResult {
  eventId: string;
  joinUrl: string;
}

/** Graph wants a zone-less local time plus a zone name; we always send UTC. */
const utc = (d: Date) => ({ dateTime: d.toISOString().replace('Z', ''), timeZone: 'UTC' });

/**
 * Creates a calendar event with a Teams meeting in the organiser's calendar.
 * Graph emails the invite to the attendee and returns the meeting's join URL.
 */
export async function createTeamsEvent(creds: GraphCredentials, input: TeamsEventInput): Promise<TeamsEventResult> {
  const token = await getGraphToken(creds);
  const res = await fetch(`${GRAPH}/users/${encodeURIComponent(input.organizerUpn)}/events`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject: input.subject,
      body: { contentType: 'text', content: input.body },
      start: utc(input.start),
      end: utc(input.end),
      isOnlineMeeting: true,
      onlineMeetingProvider: 'teamsForBusiness',
      allowNewTimeProposals: false,
      attendees: [
        { type: 'required', emailAddress: { address: input.attendee.email, name: input.attendee.name } },
      ],
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new GraphError(res.status, await readError(res));
  const j = (await res.json()) as { id: string; onlineMeeting?: { joinUrl?: string } | null };
  const joinUrl = j.onlineMeeting?.joinUrl;
  if (!joinUrl) throw new GraphError(502, 'missing_join_url');
  return { eventId: j.id, joinUrl };
}
