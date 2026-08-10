import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { dispatchNotification } from '../../services/notification-dispatch.service';
import { getNotificationDispatchQueue } from '../../workers/notification-dispatch.queue';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let userId = '';

d('notification dispatch (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const user = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type)
       VALUES ('it-notif-dispatch','it-notif-dispatch@x.com','Notif User','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    userId = user.rows[0].id;

    // Default prefs: trajectoryUpdates {push:true,inApp:true,email:false},
    // sessionReminders {push:true,inApp:true,email:true} — matches
    // DEFAULT_NOTIFICATION_PREFS in user-settings.service.ts.
    const defaultPrefs = {
      sessionReminders:  { push: true, inApp: true, email: true },
      trajectoryUpdates: { push: true, inApp: true, email: false },
      communityActivity: { push: false, inApp: true, email: false },
      systemAlerts:      { push: true, inApp: true, email: true },
    };
    await pool.query(
      `INSERT INTO user_settings (user_id, notification_prefs) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET notification_prefs = $2`,
      [userId, JSON.stringify(defaultPrefs)],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM in_app_notifications WHERE user_id = $1`, [userId]);
      await pool.query(`DELETE FROM user_settings WHERE user_id = $1`, [userId]);
      await pool.end();
    }
    await getNotificationDispatchQueue().obliterate({ force: true });
    await getNotificationDispatchQueue().close();
  });

  it('writes an in-app row (with category) and enqueues push-only for trajectory_updated', async () => {
    await getNotificationDispatchQueue().obliterate({ force: true });

    await dispatchNotification({
      userId,
      type: 'trajectory_updated',
      payload: { message: 'Your career trajectory was updated.', changes: ['stage_added'] },
    });

    const rows = await pool.query(
      `SELECT category, payload, read_at FROM in_app_notifications WHERE user_id = $1 AND type = 'trajectory_updated' ORDER BY created_at DESC LIMIT 1`,
      [userId],
    );
    expect(rows.rows[0]?.category).toBe('trajectoryUpdates');
    expect(rows.rows[0]?.payload).toMatchObject({ message: 'Your career trajectory was updated.' });
    expect(rows.rows[0]?.read_at).toBeNull();

    // 'active'/'completed' included too — if a real notification-dispatch
    // worker happens to be running against this same Redis (e.g. the dev
    // backend), it can race ahead and consume the job before this assertion
    // runs; checking only 'waiting'/'delayed' would then see nothing.
    const jobs = await getNotificationDispatchQueue().getJobs(['waiting', 'delayed', 'active', 'completed']);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.data).toMatchObject({ userId, channels: { push: true, email: false } });
  });

  it('skips the in-app row when inApp is disabled for the category, but still enqueues push+email', async () => {
    await getNotificationDispatchQueue().obliterate({ force: true });
    await pool.query(
      `UPDATE user_settings SET notification_prefs = jsonb_set(notification_prefs, '{sessionReminders,inApp}', 'false') WHERE user_id = $1`,
      [userId],
    );

    await dispatchNotification({
      userId,
      type: 'session_request_expired',
      payload: { message: 'expired', session_id: 'sess_1' },
    });

    const rows = await pool.query(
      `SELECT 1 FROM in_app_notifications WHERE user_id = $1 AND type = 'session_request_expired'`,
      [userId],
    );
    expect(rows.rows).toHaveLength(0);

    const jobs = await getNotificationDispatchQueue().getJobs(['waiting', 'delayed', 'active', 'completed']);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.data).toMatchObject({ channels: { push: true, email: true } });
  });

  it('enqueues nothing when both push and email are disabled', async () => {
    await getNotificationDispatchQueue().obliterate({ force: true });
    await pool.query(
      `UPDATE user_settings SET notification_prefs = jsonb_set(jsonb_set(notification_prefs, '{communityActivity,push}', 'false'), '{communityActivity,email}', 'false') WHERE user_id = $1`,
      [userId],
    );
    // communityActivity has no registered notification type today — reuse
    // trajectoryUpdates instead, with push/email both switched off.
    await pool.query(
      `UPDATE user_settings SET notification_prefs = jsonb_set(jsonb_set(notification_prefs, '{trajectoryUpdates,push}', 'false'), '{trajectoryUpdates,email}', 'false') WHERE user_id = $1`,
      [userId],
    );

    await dispatchNotification({
      userId,
      type: 'trajectory_updated',
      payload: { message: 'quiet update' },
    });

    const jobs = await getNotificationDispatchQueue().getJobs(['waiting', 'delayed', 'active', 'completed']);
    expect(jobs).toHaveLength(0);
  });
});
