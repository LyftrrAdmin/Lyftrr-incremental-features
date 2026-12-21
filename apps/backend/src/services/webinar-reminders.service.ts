import { sql } from 'drizzle-orm';
import { getDb } from '../db';
import { notifyUser } from './feed-notify';

const BATCH = 500;
const when = (d: Date) =>
  `${d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })} IST`;

interface ReminderRow { user_id: string; id: string; title: string; slug: string | null; starts_at: string | Date }

/**
 * Sends the 24-hour and 1-hour reminders to signed-in registrants. The database is the source of truth: a reminder is
 * claimed by stamping `reminder_*_sent_at` in the same statement that selects it, so two sweeps can never send it twice.
 * A person who registers less than 24h ahead does not get a "24h" reminder, only the 1-hour one.
 */
export async function sendWebinarReminders(): Promise<{ day: number; hour: number }> {
  const db = getDb();
  const day = (
    await db.execute(sql`
      UPDATE webinar_registrations r SET reminder_24h_sent_at = now()
      FROM webinars w
      WHERE r.webinar_id = w.id AND r.id IN (
        SELECT r2.id FROM webinar_registrations r2 JOIN webinars w2 ON w2.id = r2.webinar_id
        WHERE r2.status = 'registered' AND r2.user_id IS NOT NULL AND r2.reminder_24h_sent_at IS NULL
          AND w2.status = 'published' AND w2.hidden_at IS NULL
          AND w2.starts_at > now() + interval '1 hour' AND w2.starts_at <= now() + interval '24 hours'
          AND r2.created_at < w2.starts_at - interval '24 hours'
        LIMIT ${BATCH})
      RETURNING r.user_id, w.id, w.title, w.slug, w.starts_at`)
  ).rows as unknown as ReminderRow[];
  for (const r of day) void notifyUser(r.user_id, 'webinar_reminder', `Tomorrow: "${r.title}" starts ${when(new Date(r.starts_at))}`, { webinar_id: r.id, slug: r.slug });

  const hour = (
    await db.execute(sql`
      UPDATE webinar_registrations r SET reminder_1h_sent_at = now(), reminder_24h_sent_at = COALESCE(r.reminder_24h_sent_at, now())
      FROM webinars w
      WHERE r.webinar_id = w.id AND r.id IN (
        SELECT r2.id FROM webinar_registrations r2 JOIN webinars w2 ON w2.id = r2.webinar_id
        WHERE r2.status = 'registered' AND r2.user_id IS NOT NULL AND r2.reminder_1h_sent_at IS NULL
          AND w2.status = 'published' AND w2.hidden_at IS NULL
          AND w2.starts_at > now() AND w2.starts_at <= now() + interval '1 hour'
        LIMIT ${BATCH})
      RETURNING r.user_id, w.id, w.title, w.slug, w.starts_at`)
  ).rows as unknown as ReminderRow[];
  for (const r of hour) void notifyUser(r.user_id, 'webinar_reminder', `Starting soon: "${r.title}" begins ${when(new Date(r.starts_at))}. Open it to join.`, { webinar_id: r.id, slug: r.slug });

  return { day: day.length, hour: hour.length };
}

/**
 * About 30 minutes after a webinar ends (and for up to 7 days after), thanks attendees and gives the host a summary. Once per webinar.
 */
export async function sendWebinarFollowups(): Promise<number> {
  const db = getDb();
  const done = (
    await db.execute(sql`
      UPDATE webinars SET followup_sent_at = now()
      WHERE id IN (
        SELECT id FROM webinars
        WHERE status = 'published' AND hidden_at IS NULL AND followup_sent_at IS NULL
          AND starts_at + make_interval(mins => duration_minutes) <= now() - interval '30 minutes'
          AND starts_at + make_interval(mins => duration_minutes) > now() - interval '7 days'
        LIMIT 100)
      RETURNING id, title, slug, host_id, registered_count, attended_count`)
  ).rows as unknown as Array<{ id: string; title: string; slug: string | null; host_id: string; registered_count: number; attended_count: number }>;

  for (const w of done) {
    const attendees = (
      await db.execute(sql`SELECT user_id FROM webinar_registrations WHERE webinar_id = ${w.id} AND attended_at IS NOT NULL AND user_id IS NOT NULL`)
    ).rows as unknown as Array<{ user_id: string }>;
    for (const a of attendees) void notifyUser(a.user_id, 'webinar_followup', `Thanks for joining "${w.title}". Keep the learning going on Lyftrr.`, { webinar_id: w.id, slug: w.slug });
    void notifyUser(w.host_id, 'webinar_followup', `"${w.title}" wrapped up: ${w.registered_count} registered, ${w.attended_count} joined.`, { webinar_id: w.id, slug: w.slug });
  }
  return done.length;
}
