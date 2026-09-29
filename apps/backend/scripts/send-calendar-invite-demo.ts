/**
 * Standalone demo of how a session calendar invite is sent — the exact same
 * pieces the real "your session is confirmed" email uses, wired end to end
 * with no database, queue or Redis:
 *
 *   1. buildSessionInviteIcs()            -> the base64 .ics attachment
 *   2. renderSessionBookingConfirmedEmail -> the branded HTML + plain-text body
 *   3. getEmailProvider().send()          -> Postmark, with the .ics attached
 *
 * In the app the same three steps run inside notifyBookingConfirmed()
 * (services/session-lifecycle-notifications.ts), which hands the email to the
 * transactional-email queue; this script skips the queue and sends directly.
 *
 * Usage (from apps/backend):
 *   npx tsx -r dotenv/config scripts/send-calendar-invite-demo.ts --to you@example.com
 *   npx tsx -r dotenv/config scripts/send-calendar-invite-demo.ts --to you@example.com --dry-run
 *
 * Flags:
 *   --to <email>     required — the only recipient. Nothing else is emailed.
 *   --dry-run        build everything and print the .ics, but don't send.
 *   --at <ISO time>  session start (default: tomorrow, next whole hour).
 *   --minutes <n>    session length (default 60).
 *   --out <dir>      also write invite.ics and email.html here for inspection.
 *
 * Sending needs POSTMARK_SERVER_TOKEN in apps/backend/.env (From address is
 * POSTMARK_FROM_EMAIL). The demo Lifter is an @example.com address on purpose:
 * calendar apps send RSVP replies to the organizer, and that must never be a
 * real mailbox.
 */
import { randomUUID } from 'crypto';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { config } from '../src/config';
import { buildSessionInviteIcs } from '../src/lib/calendar/session-invite';
import { getEmailProvider } from '../src/lib/email';
import { renderSessionBookingConfirmedEmail } from '../src/lib/email/templates/session-booking-confirmed';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

function defaultStart(): Date {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setUTCMinutes(0, 0, 0);
  d.setUTCHours(d.getUTCHours() + 1);
  return d;
}

async function main(): Promise<void> {
  const to = arg('to');
  if (!to || !/^\S+@\S+\.\S+$/.test(to)) {
    throw new Error('--to <email> is required, e.g. --to you@example.com');
  }
  const dryRun = flag('dry-run');
  const scheduledAt = arg('at') ? new Date(arg('at') as string) : defaultStart();
  if (Number.isNaN(scheduledAt.getTime())) throw new Error('--at must be an ISO date-time, e.g. 2026-10-01T15:30:00Z');
  const minutes = Number(arg('minutes') ?? 60);

  const sessionId = randomUUID();
  const riser = { name: 'Demo Riser', email: to };
  const lifter = { name: 'Demo Lifter', email: 'demo-lifter@example.com' };
  const offeringTitle = 'Career Switch Review (demo)';

  // 1. The calendar invite. uid is deterministic per session, so re-sending the
  //    same session id updates the calendar entry instead of duplicating it.
  const icsBase64 = buildSessionInviteIcs({ sessionId, scheduledAt, durationMinutes: minutes, offeringTitle, riser, lifter });
  const icsText = Buffer.from(icsBase64, 'base64').toString('utf-8');

  // 2. The email body (the same renderer the real confirmation uses).
  const { html, text } = renderSessionBookingConfirmedEmail({
    recipientName: riser.name,
    counterpartName: lifter.name,
    offeringTitle,
    sessionDateIso: scheduledAt.toISOString(),
  });

  console.log(`Session   : ${sessionId}`);
  console.log(`Starts    : ${scheduledAt.toISOString()} (${minutes} min)`);
  console.log(`To        : ${to}`);
  console.log(`From      : ${config.POSTMARK_FROM_EMAIL}`);
  console.log('\n--- invite.ics (attached as session.ics) ---\n' + icsText);

  const out = arg('out');
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'invite.ics'), icsText);
    writeFileSync(join(out, 'email.html'), html);
    console.log(`Wrote ${join(out, 'invite.ics')} and ${join(out, 'email.html')}`);
  }

  if (dryRun) {
    console.log('\nDry run — nothing was sent.');
    return;
  }

  // 3. Send it. The attachment's contentType is what makes Gmail/Outlook show
  //    the "Add to calendar" / RSVP card instead of a plain file.
  const provider = getEmailProvider();
  if (!provider.isConfigured()) {
    throw new Error('POSTMARK_SERVER_TOKEN is not set in apps/backend/.env — use --dry-run, or add the token to send.');
  }
  await provider.send({
    to,
    subject: 'Your Lyftrr session is confirmed',
    htmlBody: html,
    textBody: text,
    attachments: [{ name: 'session.ics', content: icsBase64, contentType: 'text/calendar; charset=utf-8; method=REQUEST' }],
  });
  console.log(`\nSent to ${to}. Check Postmark Activity for delivery.`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
