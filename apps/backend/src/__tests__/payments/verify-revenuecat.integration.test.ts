import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Pin explicitly rather than relying on it being unset — a developer's local
// apps/backend/.env (loaded by config.ts's dotenv call) can set this to
// 'true' for manual sandbox testing, which would otherwise silently flip the
// "sandbox purchase is not granted" test below to pass for the wrong reason
// (or fail, as it did the first time this was missing here).
vi.hoisted(() => {
  process.env['REVENUECAT_ALLOW_SANDBOX'] = 'false';
});

// Real DB (state), mocked RevenueCat REST client (the actual third-party
// network boundary — the one thing that genuinely cannot run against a real
// service in this environment without live RC credentials/sandbox data).
// Everything else (auth, DB writes, reconciliation) runs for real.
const { mockFetchSubscriber } = vi.hoisted(() => ({ mockFetchSubscriber: vi.fn() }));
vi.mock('../../lib/revenuecat', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/revenuecat')>();
  return { ...actual, fetchRevenueCatSubscriber: mockFetchSubscriber };
});

import express from 'express';
import request from 'supertest';
import { paymentsRouter } from '../../routes/payments';
import { RevenueCatNotConfiguredError, type RevenueCatSubscriber } from '../../lib/revenuecat';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let userId = '';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/payments', paymentsRouter);
  return app;
}

function subscriberWith(overrides: Partial<RevenueCatSubscriber['entitlements']['rise']> = {}, store: 'app_store' | 'play_store' = 'app_store', isSandbox = false): RevenueCatSubscriber {
  return {
    original_app_user_id: userId,
    entitlements: {
      rise: {
        expires_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        product_identifier: 'ai.lyftrr.app.rise.monthly',
        purchase_date: new Date().toISOString(),
        ...overrides,
      },
    },
    subscriptions: {
      'ai.lyftrr.app.rise.monthly': {
        expires_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        store,
        is_sandbox: isSandbox,
        purchase_date: new Date().toISOString(),
      },
    },
  };
}

d('POST /api/payments/verify-revenuecat (integration)', () => {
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
      `INSERT INTO users (clerk_id, email, name, user_type, plan) VALUES ('it-verify-rc-user','it-verify-rc@x.com','Verify RC User','riser','discover')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    userId = user.rows[0].id;
  });

  beforeEach(async () => {
    vi.clearAllMocks();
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

  it('rejects an unauthenticated request', async () => {
    const res = await request(buildApp()).post('/api/payments/verify-revenuecat').send({ entitlementId: 'rise' });
    expect(res.status).toBe(401);
  });

  it('rejects a missing entitlementId', async () => {
    const res = await request(buildApp())
      .post('/api/payments/verify-revenuecat')
      .set('x-lyftrr-test-user-id', userId)
      .send({});
    expect(res.status).toBe(400);
  });

  it('rejects an appUserId that does not match the authenticated caller', async () => {
    const res = await request(buildApp())
      .post('/api/payments/verify-revenuecat')
      .set('x-lyftrr-test-user-id', userId)
      .send({ entitlementId: 'rise', appUserId: '00000000-0000-4000-8000-000000000000' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'app_user_id_mismatch' });
  });

  it('does not activate when RevenueCat reports no subscriber (never trusts client isActive)', async () => {
    mockFetchSubscriber.mockResolvedValue(null);
    const res = await request(buildApp())
      .post('/api/payments/verify-revenuecat')
      .set('x-lyftrr-test-user-id', userId)
      // Client claims active — must be ignored since RC itself has no record.
      .send({ entitlementId: 'rise', isActive: true });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ activated: false, plan: 'discover' });
  });

  it('does not activate an expired RC entitlement even though the client claims isActive: true', async () => {
    mockFetchSubscriber.mockResolvedValue(
      subscriberWith({ expires_date: new Date(Date.now() - 60_000).toISOString() }),
    );
    const res = await request(buildApp())
      .post('/api/payments/verify-revenuecat')
      .set('x-lyftrr-test-user-id', userId)
      .send({ entitlementId: 'rise', isActive: true });
    expect(res.status).toBe(200);
    expect(res.body.activated).toBe(false);
  });

  it('activates the mapped plan from RevenueCat\'s own verified response', async () => {
    mockFetchSubscriber.mockResolvedValue(subscriberWith());
    const res = await request(buildApp())
      .post('/api/payments/verify-revenuecat')
      .set('x-lyftrr-test-user-id', userId)
      .send({ entitlementId: 'rise', transactionId: 'it-verify-tx-1' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ activated: true, plan: 'rise' });

    const row = await pool.query(`SELECT provider, store, environment FROM subscription_records WHERE revenuecat_subscription_id = 'it-verify-tx-1'`);
    expect(row.rows[0]).toMatchObject({ provider: 'revenuecat', store: 'app_store', environment: 'production' });
  });

  it('records but does not grant a sandbox purchase', async () => {
    mockFetchSubscriber.mockResolvedValue(subscriberWith({}, 'app_store', true));
    const res = await request(buildApp())
      .post('/api/payments/verify-revenuecat')
      .set('x-lyftrr-test-user-id', userId)
      .send({ entitlementId: 'rise', transactionId: 'it-verify-tx-sandbox' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ activated: false, plan: 'discover', reason: 'sandbox_not_allowed' });
  });

  it('returns 500 revenuecat_not_configured when the secret API key is missing', async () => {
    mockFetchSubscriber.mockRejectedValue(new RevenueCatNotConfiguredError());
    const res = await request(buildApp())
      .post('/api/payments/verify-revenuecat')
      .set('x-lyftrr-test-user-id', userId)
      .send({ entitlementId: 'rise' });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'revenuecat_not_configured' });
  });
});
