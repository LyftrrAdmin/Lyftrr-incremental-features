import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { resolveEffectivePlan } from '../subscription-reconciliation.service';

// End-to-end against a real PostgreSQL instance — same convention as
// availability.integration.test.ts. Skips unless DATABASE_URL is set
// (setup-env.ts always sets a default, so this runs in the normal test run).
const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let userId = '';

d('resolveEffectivePlan (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    // lyftrr_test only gets `discover` from the raw SQL migrations (no
    // bootstrap script runs here) — seed the two paid plans this test needs.
    await pool.query(
      `INSERT INTO plans (slug, display_name, price_inr, billing_period, revenuecat_entitlement_id)
       VALUES ('rise-monthly', 'Rise', 499, 'monthly', 'rise')
       ON CONFLICT (slug) DO UPDATE SET revenuecat_entitlement_id = EXCLUDED.revenuecat_entitlement_id`,
    );
    await pool.query(
      `INSERT INTO plans (slug, display_name, price_inr, billing_period, revenuecat_entitlement_id)
       VALUES ('accelerate-monthly', 'Accelerate', 1999, 'monthly', 'accelerate')
       ON CONFLICT (slug) DO UPDATE SET revenuecat_entitlement_id = EXCLUDED.revenuecat_entitlement_id`,
    );

    const user = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-reconcile-user','it-reconcile@x.com','Reconcile User','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
    );
    userId = user.rows[0].id;
  });

  beforeEach(async () => {
    await pool.query(`DELETE FROM subscription_records WHERE user_id = $1`, [userId]);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM subscription_records WHERE user_id = $1`, [userId]);
      await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);
      await pool.end();
    }
  });

  it('returns discover when no subscription_records rows are active', async () => {
    expect(await resolveEffectivePlan(userId)).toBe('discover');
  });

  it('returns the tier of a single active razorpay row', async () => {
    await pool.query(
      `INSERT INTO subscription_records (user_id, plan_slug, provider, status) VALUES ($1, 'rise-monthly', 'razorpay', 'active')`,
      [userId],
    );
    expect(await resolveEffectivePlan(userId)).toBe('rise');
  });

  it('returns the tier of a single active revenuecat row', async () => {
    await pool.query(
      `INSERT INTO subscription_records (user_id, plan_slug, provider, status, revenuecat_subscription_id) VALUES ($1, 'accelerate-monthly', 'revenuecat', 'active', 'it-rc-tx-1')`,
      [userId],
    );
    expect(await resolveEffectivePlan(userId)).toBe('accelerate');
  });

  it('picks the HIGHER tier when both rails have an active subscription (default policy — see service header comment)', async () => {
    await pool.query(
      `INSERT INTO subscription_records (user_id, plan_slug, provider, status) VALUES ($1, 'rise-monthly', 'razorpay', 'active')`,
      [userId],
    );
    await pool.query(
      `INSERT INTO subscription_records (user_id, plan_slug, provider, status, revenuecat_subscription_id) VALUES ($1, 'accelerate-monthly', 'revenuecat', 'active', 'it-rc-tx-2')`,
      [userId],
    );
    expect(await resolveEffectivePlan(userId)).toBe('accelerate');
  });

  it('ignores a non-active row even if it is the higher tier', async () => {
    await pool.query(
      `INSERT INTO subscription_records (user_id, plan_slug, provider, status, revenuecat_subscription_id) VALUES ($1, 'accelerate-monthly', 'revenuecat', 'expired', 'it-rc-tx-3')`,
      [userId],
    );
    await pool.query(
      `INSERT INTO subscription_records (user_id, plan_slug, provider, status) VALUES ($1, 'rise-monthly', 'razorpay', 'active')`,
      [userId],
    );
    expect(await resolveEffectivePlan(userId)).toBe('rise');
  });
});
