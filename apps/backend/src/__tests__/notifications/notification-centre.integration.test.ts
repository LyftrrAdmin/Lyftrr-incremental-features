import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { notificationsRouter } from '../../routes/notifications';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let userId = '';
let otherUserId = '';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/notifications', notificationsRouter);
  return app;
}

async function seedNotification(type: string, category: string, readAt: string | null = null) {
  const row = await pool.query(
    `INSERT INTO in_app_notifications (user_id, type, category, payload, read_at)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [userId, type, category, JSON.stringify({ message: `${type} happened` }), readAt],
  );
  return row.rows[0].id as string;
}

d('notification centre (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const user = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type)
       VALUES ('it-notif-centre','it-notif-centre@x.com','Centre User','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    userId = user.rows[0].id;

    const other = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type)
       VALUES ('it-notif-centre-other','it-notif-centre-other@x.com','Other User','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    otherUserId = other.rows[0].id;
  });

  beforeEach(async () => {
    await pool.query(`DELETE FROM in_app_notifications WHERE user_id = ANY($1)`, [[userId, otherUserId]]);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM in_app_notifications WHERE user_id = ANY($1)`, [[userId, otherUserId]]);
      await pool.end();
    }
  });

  it('lists notifications newest first with an unread_count', async () => {
    await seedNotification('trajectory_updated', 'trajectoryUpdates');
    await seedNotification('payout_reversed', 'systemAlerts');
    await seedNotification('session_request_expired', 'sessionReminders', new Date().toISOString());

    const app = buildApp();
    const res = await request(app).get('/api/notifications').set('x-lyftrr-test-user-id', userId);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    expect(res.body.unread_count).toBe(2);
    expect(res.body.notifications[0].type).toBe('session_request_expired');
  });

  it('filters to unread only', async () => {
    await seedNotification('trajectory_updated', 'trajectoryUpdates');
    await seedNotification('payout_reversed', 'systemAlerts', new Date().toISOString());

    const app = buildApp();
    const res = await request(app)
      .get('/api/notifications?unread=true')
      .set('x-lyftrr-test-user-id', userId);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.notifications[0].type).toBe('trajectory_updated');
  });

  it('marks a single notification read, idempotently', async () => {
    const id = await seedNotification('trajectory_updated', 'trajectoryUpdates');
    const app = buildApp();

    const first = await request(app).patch(`/api/notifications/${id}/read`).set('x-lyftrr-test-user-id', userId);
    expect(first.status).toBe(200);
    expect(first.body.read_at).not.toBeNull();
    const firstReadAt = first.body.read_at;

    const second = await request(app).patch(`/api/notifications/${id}/read`).set('x-lyftrr-test-user-id', userId);
    expect(second.status).toBe(200);
    expect(second.body.read_at).toBe(firstReadAt); // untouched on repeat calls
  });

  it("rejects marking another user's notification read", async () => {
    const otherId = await pool.query(
      `INSERT INTO in_app_notifications (user_id, type, category, payload)
       VALUES ($1, 'trajectory_updated', 'trajectoryUpdates', '{"message":"x"}') RETURNING id`,
      [otherUserId],
    );
    const app = buildApp();
    const res = await request(app)
      .patch(`/api/notifications/${otherId.rows[0].id}/read`)
      .set('x-lyftrr-test-user-id', userId);

    expect(res.status).toBe(404);
  });

  it('marks all unread notifications read in one call', async () => {
    await seedNotification('trajectory_updated', 'trajectoryUpdates');
    await seedNotification('payout_reversed', 'systemAlerts');
    await seedNotification('session_request_expired', 'sessionReminders', new Date().toISOString());

    const app = buildApp();
    const res = await request(app).patch('/api/notifications/read-all').set('x-lyftrr-test-user-id', userId);

    expect(res.status).toBe(200);
    expect(res.body.marked_count).toBe(2);

    const list = await request(app).get('/api/notifications?unread=true').set('x-lyftrr-test-user-id', userId);
    expect(list.body.total).toBe(0);
  });

  it('rejects unauthenticated requests', async () => {
    const app = buildApp();
    const res = await request(app).get('/api/notifications');
    expect(res.status).toBe(401);
  });
});
