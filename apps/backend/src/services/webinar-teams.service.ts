import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { config } from '../config';
import { users } from '../db/schema';
import { createTeamsEvent, GraphError, type GraphCredentials } from '../lib/ms-graph';
import { FeedError, badRequest, forbidden } from './feed-common';
import { assertContentAllowed } from './feed-guard';
import { hostPermission } from './webinar.service';
import type { TeamsLinkInput } from '../contracts/webinars';

function credentials(): GraphCredentials | null {
  const { MS_GRAPH_TENANT_ID: tenantId, MS_GRAPH_CLIENT_ID: clientId, MS_GRAPH_CLIENT_SECRET: clientSecret } = config;
  return tenantId && clientId && clientSecret ? { tenantId, clientId, clientSecret } : null;
}

/** Whether "Generate Teams link" is configured on this deployment. */
export function teamsLinkAvailable(): boolean {
  return credentials() !== null;
}

/**
 * Creates a Teams meeting organised by TEAMS_ORGANIZER_UPN for a webinar the
 * caller is setting up, with the caller as a required attendee (they get the
 * Outlook/Teams invite). Returns the join URL for the host form to fill in.
 */
export async function generateTeamsLink(
  userId: string,
  userType: string,
  input: TeamsLinkInput,
): Promise<{ join_url: string; invited_email: string }> {
  const perm = await hostPermission(userId, userType);
  if (!perm.can_host) throw forbidden(perm.reason ?? 'forbidden');

  const creds = credentials();
  if (!creds) throw new FeedError(503, 'teams_unavailable');

  const start = new Date(input.starts_at);
  if (start.getTime() < Date.now()) throw badRequest('start_in_past');
  const end = new Date(start.getTime() + input.duration_minutes * 60_000);

  const [host] = await getDb().select({ email: users.email, name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  if (!host?.email) throw badRequest('host_email_missing');

  // The title goes into an invite Lyftrr sends, so it gets the same checks as published content.
  await assertContentAllowed(userId, input.title, 'article');

  try {
    const { joinUrl } = await createTeamsEvent(creds, {
      organizerUpn: config.TEAMS_ORGANIZER_UPN,
      subject: `Lyftrr webinar: ${input.title}`,
      body: `Teams meeting for your Lyftrr webinar "${input.title}", hosted by ${host.name}.\n\n`
        + 'Registered attendees get this link on Lyftrr shortly before the start. '
        + 'If you change the time on Lyftrr, this invite is not updated.',
      start,
      end,
      attendee: { email: host.email, name: host.name },
    });
    return { join_url: joinUrl, invited_email: host.email };
  } catch (err) {
    if (err instanceof GraphError) {
      // Status + Graph error code only: never the token, secret or response body.
      console.error(`[webinar-teams] Graph request failed: ${err.status} ${err.code}`);
      throw new FeedError(502, 'teams_link_failed');
    }
    console.error('[webinar-teams] Graph request failed:', err instanceof Error ? err.name : 'unknown');
    throw new FeedError(502, 'teams_link_failed');
  }
}
