import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { notificationsRouter } from '../../routes/notifications';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let userAId = '';
let userBId = '';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/notifications', notificationsRouter);
  return app;
}

d('device push token registration (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const a = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type)
       VALUES ('it-devicetok-a','it-devicetok-a@x.com','Device User A','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    userAId = a.rows[0].id;
    const b = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type)
       VALUES ('it-devicetok-b','it-devicetok-b@x.com','Device User B','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    userBId = b.rows[0].id;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM device_push_tokens WHERE user_id = ANY($1)`, [[userAId, userBId]]);
      await pool.end();
    }
  });

  it('registers a device token for the calling user', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/notifications/device-tokens')
      .set('x-lyftrr-test-user-id', userAId)
      .send({ platform: 'ios', token: 'tok-shared-1' });

    expect(res.status).toBe(204);
    const row = await pool.query(`SELECT user_id, platform FROM device_push_tokens WHERE token = 'tok-shared-1'`);
    expect(row.rows[0]).toMatchObject({ user_id: userAId, platform: 'ios' });
  });

  it('re-registering the same token under a different user repoints it (idempotent upsert-by-token)', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/notifications/device-tokens')
      .set('x-lyftrr-test-user-id', userBId)
      .send({ platform: 'android', token: 'tok-shared-1' });

    expect(res.status).toBe(204);
    const row = await pool.query(`SELECT user_id, platform FROM device_push_tokens WHERE token = 'tok-shared-1'`);
    expect(row.rows[0]).toMatchObject({ user_id: userBId, platform: 'android' });
    // Still exactly one row for this token, not a duplicate.
    const count = await pool.query(`SELECT count(*)::int AS n FROM device_push_tokens WHERE token = 'tok-shared-1'`);
    expect(count.rows[0].n).toBe(1);
  });

  it('does not delete a token owned by a different user', async () => {
    const app = buildApp();
    // Token now belongs to userB (per the previous test) — userA tries to delete it.
    await request(app)
      .delete('/api/notifications/device-tokens/tok-shared-1')
      .set('x-lyftrr-test-user-id', userAId);

    const row = await pool.query(`SELECT 1 FROM device_push_tokens WHERE token = 'tok-shared-1'`);
    expect(row.rows).toHaveLength(1);
  });

  it('deletes a token owned by the calling user', async () => {
    const app = buildApp();
    const res = await request(app)
      .delete('/api/notifications/device-tokens/tok-shared-1')
      .set('x-lyftrr-test-user-id', userBId);

    expect(res.status).toBe(204);
    const row = await pool.query(`SELECT 1 FROM device_push_tokens WHERE token = 'tok-shared-1'`);
    expect(row.rows).toHaveLength(0);
  });

  it('rejects an invalid body', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/notifications/device-tokens')
      .set('x-lyftrr-test-user-id', userAId)
      .send({ platform: 'windows_phone', token: 'tok-x' });

    expect(res.status).toBe(400);
  });

  it('rejects unauthenticated requests', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/notifications/device-tokens')
      .send({ platform: 'ios', token: 'tok-y' });

    expect(res.status).toBe(401);
  });
});
