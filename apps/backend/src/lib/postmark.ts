import * as postmark from 'postmark';
import { config } from '../config';

let client: postmark.ServerClient | null = null;

/** True when a server token is configured; sends are disabled otherwise. */
export function isEmailConfigured(): boolean {
  return Boolean(config.POSTMARK_SERVER_TOKEN);
}

function getClient(): postmark.ServerClient {
  if (!client) {
    if (!config.POSTMARK_SERVER_TOKEN) throw new Error('postmark_not_configured');
    client = new postmark.ServerClient(config.POSTMARK_SERVER_TOKEN);
  }
  return client;
}

/**
 * Sends a plain-text transactional email. Throws `postmark_not_configured` if
 * no server token is set — callers that treat email as best-effort (most
 * transactional notifications) should catch and log rather than let this fail
 * the underlying action; callers where email delivery IS the point should let
 * it propagate.
 */
export async function sendEmail(opts: { to: string; subject: string; textBody: string }): Promise<void> {
  const c = getClient();
  await c.sendEmail({
    From: config.POSTMARK_FROM_EMAIL,
    To: opts.to,
    Subject: opts.subject,
    TextBody: opts.textBody,
    MessageStream: 'outbound',
  });
}
