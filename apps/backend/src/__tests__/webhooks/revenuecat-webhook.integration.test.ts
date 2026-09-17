import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Must be set before config.ts (imported transitively by the router below)
// parses process.env. Plain top-level statements run AFTER hoisted imports
// (import declarations are hoisted above other top-level code regardless of
// textual order), so this needs vi.hoisted — same reason roi.test.ts /
// clerk-webhook.test.ts use it. Vitest isolates each test file's module
// registry, so this doesn't leak into other files.
vi.hoisted(() => {
  process.env['REVENUECAT_WEBHOOK_SECRET'] = 'it-webhook-secret';
  process.env['REVENUECAT_ALLOW_SANDBOX'] = 'false';
});

import express from 'express';
import request from 'supertest';
import { revenuecatWebhookRouter } from '../../routes/webhooks/revenuecat';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let userId = '';

function buildApp() {
  const app = express();
  app.use('/api/webhooks/revenuecat', express.raw({ type: 'application/json' }), revenuecatWebhookRouter);
  return app;
}

function post(body: unknown, token = 'it-webhook-secret') {
  // Must be a string, not Buffer.from(JSON.stringify(...)) — superagent
  // re-serializes whatever is passed to .send() via JSON.stringify whenever
  // Content-Type is already 'application/json' (a Buffer's own toJSON()
  // produces {type:'Buffer',data:[...]}, which is what express.raw() would
  // then receive verbatim as the "raw" body). A string is passed through
  // unchanged. clerk-webhook.test.ts's Buffer.from(...) pattern happens to
  // dodge this because it fully mocks svix's verify() and never actually
  // parses the transmitted bytes.
  return request(buildApp())
    .post('/api/webhooks/revenuecat')
    .set('Authorization', `Bearer ${token}`)
    .set('Content-Type', 'application/json')
    .send(JSON.stringify(body));
}

d('POST /api/webhooks/revenuecat (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    await pool.query(
      `INSERT INTO plans (slug, display_name, price_inr, billing_period, revenuecat_entitlement_id)
       VALUES ('rise-monthly', 'Rise', 499, 'monthly', 'rise')
       ON CONFLICT (slug) DO UPDATE SET revenuecat_entitlement_id = EXCLUDED.revenuecat_entitlement_id`,
    );

    const user = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type, plan) VALUES ('it-rc-webhook-user','it-rc-webhook@x.com','RC Webhook User','riser','discover')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    userId = user.rows[0].id;
  });

  beforeEach(async () => {
    await pool.query(`DELETE FROM subscription_records WHERE user_id = $1`, [userId]);
    await pool.query(`UPDATE users SET plan = 'discover' WHERE id = $1`, [userId]);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM subscription_records WHERE user_id = $1`, [userId]);
      await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);
      await pool.end();
    }
  });

  it('rejects a missing Authorization header', async () => {
    const res = await request(buildApp())
      .post('/api/webhooks/revenuecat')
      .set('Content-Type', 'application/json')
      .send(Buffer.from(JSON.stringify({ event: { type: 'INITIAL_PURCHASE' } })));
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'missing_authorization' });
  });

  it('rejects the wrong bearer secret', async () => {
    const res = await post({ event: { type: 'INITIAL_PURCHASE' } }, 'wrong-secret');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'invalid_authorization' });
  });

  it('acks (200) and does nothing for an unknown app_user_id', async () => {
    const res = await post({
      event: {
        type: 'INITIAL_PURCHASE',
        app_user_id: '00000000-0000-4000-8000-000000000000',
        entitlement_ids: ['rise'],
        transaction_id: 'it-tx-unknown',
      },
    });
    expect(res.status).toBe(200);
  });

  it('INITIAL_PURCHASE activates the mapped plan and writes a subscription_records row', async () => {
    const res = await post({
      event: {
        type: 'INITIAL_PURCHASE',
        app_user_id: userId,
        entitlement_ids: ['rise'],
        product_id: 'ai.lyftrr.app.rise.monthly',
        store: 'APP_STORE',
        environment: 'PRODUCTION',
        transaction_id: 'it-tx-1',
        original_transaction_id: 'it-tx-1',
        purchased_at_ms: Date.now(),
        expiration_at_ms: Date.now() + 30 * 24 * 60 * 60 * 1000,
      },
    });
    expect(res.status).toBe(200);

    const user = await pool.query(`SELECT plan FROM users WHERE id = $1`, [userId]);
    expect(user.rows[0].plan).toBe('rise');

    const row = await pool.query(
      `SELECT provider, store, environment, status FROM subscription_records WHERE revenuecat_subscription_id = 'it-tx-1'`,
    );
    expect(row.rows[0]).toMatchObject({ provider: 'revenuecat', store: 'app_store', environment: 'production', status: 'active' });
  });

  it('CANCELLATION marks cancelled_at but does not downgrade the user yet', async () => {
    await post({
      event: {
        type: 'INITIAL_PURCHASE', app_user_id: userId, entitlement_ids: ['rise'],
        original_transaction_id: 'it-tx-2', environment: 'PRODUCTION',
      },
    });
    const res = await post({
      event: { type: 'CANCELLATION', app_user_id: userId, original_transaction_id: 'it-tx-2' },
    });
    expect(res.status).toBe(200);

    const row = await pool.query(`SELECT status, cancelled_at FROM subscription_records WHERE revenuecat_subscription_id = 'it-tx-2'`);
    expect(row.rows[0].status).toBe('active');
    expect(row.rows[0].cancelled_at).not.toBeNull();

    const user = await pool.query(`SELECT plan FROM users WHERE id = $1`, [userId]);
    expect(user.rows[0].plan).toBe('rise'); // still entitled through expiry
  });

  it('EXPIRATION downgrades the user once no other rail is active', async () => {
    await post({
      event: {
        type: 'INITIAL_PURCHASE', app_user_id: userId, entitlement_ids: ['rise'],
        original_transaction_id: 'it-tx-3', environment: 'PRODUCTION',
      },
    });
    const res = await post({
      event: { type: 'EXPIRATION', app_user_id: userId, original_transaction_id: 'it-tx-3' },
    });
    expect(res.status).toBe(200);

    const row = await pool.query(`SELECT status FROM subscription_records WHERE revenuecat_subscription_id = 'it-tx-3'`);
    expect(row.rows[0].status).toBe('expired');

    const user = await pool.query(`SELECT plan FROM users WHERE id = $1`, [userId]);
    expect(user.rows[0].plan).toBe('discover');
  });

  it('a sandbox purchase is recorded but does NOT grant real entitlement (REVENUECAT_ALLOW_SANDBOX=false)', async () => {
    const res = await post({
      event: {
        type: 'INITIAL_PURCHASE', app_user_id: userId, entitlement_ids: ['rise'],
        original_transaction_id: 'it-tx-sandbox', environment: 'SANDBOX',
      },
    });
    expect(res.status).toBe(200);

    const row = await pool.query(`SELECT environment, status FROM subscription_records WHERE revenuecat_subscription_id = 'it-tx-sandbox'`);
    expect(row.rows[0]).toMatchObject({ environment: 'sandbox', status: 'active' });

    const user = await pool.query(`SELECT plan FROM users WHERE id = $1`, [userId]);
    expect(user.rows[0].plan).toBe('discover'); // NOT granted
  });
});
