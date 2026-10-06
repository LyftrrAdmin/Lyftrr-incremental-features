import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { runSubscriptionExpirySweep } from '../subscription-expiry.service';

// End-to-end against a real PostgreSQL instance — same convention as
// subscription-reconciliation.integration.test.ts.
const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let userId = '';

const HOUR = 60 * 60 * 1000;
const NOW = new Date('2026-10-06T12:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const ahead = (ms: number) => new Date(NOW.getTime() + ms);

async function insertRow(opts: {
  planSlug: string;
  status: string;
  provider?: string;
  start?: Date | null;
  end?: Date | null;
  rcId?: string;
}): Promise<string> {
  // ISO strings, not Date objects: node-pg serialises a Date in the machine's
  // local zone, and these are timezone-less `timestamp` columns (Drizzle
  // reads/writes them as UTC), so a Date would land shifted by the local offset.
  const res = await pool.query(
    `INSERT INTO subscription_records
       (user_id, plan_slug, provider, status, current_period_start, current_period_end, revenuecat_subscription_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      userId, opts.planSlug, opts.provider ?? 'razorpay', opts.status,
      opts.start?.toISOString() ?? null, opts.end?.toISOString() ?? null, opts.rcId ?? null,
    ],
  );
  return res.rows[0].id;
}

async function statusOf(id: string): Promise<string> {
  const res = await pool.query(`SELECT status FROM subscription_records WHERE id = $1`, [id]);
  return res.rows[0].status;
}

async function userPlan(): Promise<string> {
  const res = await pool.query(`SELECT plan FROM users WHERE id = $1`, [userId]);
  return res.rows[0].plan;
}

d('runSubscriptionExpirySweep (integration)', () => {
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
    await pool.query(
      `INSERT INTO plans (slug, display_name, price_inr, billing_period, revenuecat_entitlement_id)
       VALUES ('accelerate-monthly', 'Accelerate', 1999, 'monthly', 'accelerate')
       ON CONFLICT (slug) DO UPDATE SET revenuecat_entitlement_id = EXCLUDED.revenuecat_entitlement_id`,
    );

    const user = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-expiry-user','it-expiry@x.com','Expiry User','riser')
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

  it('expires a paid period that has ended and drops the user back to discover', async () => {
    const id = await insertRow({ planSlug: 'rise-monthly', status: 'active', start: ago(31 * 24 * HOUR), end: ago(HOUR) });
    await pool.query(`UPDATE users SET plan = 'rise' WHERE id = $1`, [userId]);

    const result = await runSubscriptionExpirySweep(NOW);

    expect(result).toEqual({ expired: 1, activated: 0, usersReconciled: 1 });
    expect(await statusOf(id)).toBe('expired');
    expect(await userPlan()).toBe('discover');
  });

  it('leaves a paid period that has not ended yet alone', async () => {
    const id = await insertRow({ planSlug: 'rise-monthly', status: 'active', start: ago(HOUR), end: ahead(29 * 24 * HOUR) });
    await pool.query(`UPDATE users SET plan = 'rise' WHERE id = $1`, [userId]);

    const result = await runSubscriptionExpirySweep(NOW);

    expect(result).toEqual({ expired: 0, activated: 0, usersReconciled: 0 });
    expect(await statusOf(id)).toBe('active');
    expect(await userPlan()).toBe('rise');
  });

  it('hands over to a stacked order whose period has now begun', async () => {
    const oldId = await insertRow({ planSlug: 'rise-monthly', status: 'active', start: ago(30 * 24 * HOUR), end: ago(HOUR) });
    const stackedId = await insertRow({ planSlug: 'accelerate-monthly', status: 'queued', start: ago(HOUR), end: ahead(29 * 24 * HOUR) });
    await pool.query(`UPDATE users SET plan = 'rise' WHERE id = $1`, [userId]);

    const result = await runSubscriptionExpirySweep(NOW);

    expect(result).toEqual({ expired: 1, activated: 1, usersReconciled: 1 });
    expect(await statusOf(oldId)).toBe('expired');
    expect(await statusOf(stackedId)).toBe('active');
    expect(await userPlan()).toBe('accelerate');
  });

  it('keeps a queued order queued until its period begins', async () => {
    await insertRow({ planSlug: 'rise-monthly', status: 'active', start: ago(HOUR), end: ahead(HOUR) });
    const stackedId = await insertRow({ planSlug: 'accelerate-monthly', status: 'queued', start: ahead(HOUR), end: ahead(30 * 24 * HOUR) });

    await runSubscriptionExpirySweep(NOW);

    expect(await statusOf(stackedId)).toBe('queued');
  });

  it('expires a queued order whose whole period is already past instead of activating it', async () => {
    const stackedId = await insertRow({ planSlug: 'rise-monthly', status: 'queued', start: ago(40 * 24 * HOUR), end: ago(10 * 24 * HOUR) });

    const result = await runSubscriptionExpirySweep(NOW);

    expect(result.activated).toBe(0);
    expect(await statusOf(stackedId)).toBe('expired');
    expect(await userPlan()).toBe('discover');
  });

  it('never touches a RevenueCat row, even past its period end — that rail owns its own expiry', async () => {
    const id = await insertRow({
      planSlug: 'accelerate-monthly', status: 'active', provider: 'revenuecat',
      start: ago(31 * 24 * HOUR), end: ago(HOUR), rcId: 'it-expiry-rc-1',
    });

    const result = await runSubscriptionExpirySweep(NOW);

    expect(result.expired).toBe(0);
    expect(await statusOf(id)).toBe('active');
  });

  it('never touches an auto-pay row with no period end — its webhooks own that lifecycle', async () => {
    const id = await insertRow({ planSlug: 'rise-monthly', status: 'active', start: null, end: null });

    const result = await runSubscriptionExpirySweep(NOW);

    expect(result.expired).toBe(0);
    expect(await statusOf(id)).toBe('active');
  });

  it('keeps the higher tier from another still-active rail when the Razorpay period ends', async () => {
    await insertRow({ planSlug: 'rise-monthly', status: 'active', start: ago(31 * 24 * HOUR), end: ago(HOUR) });
    await insertRow({
      planSlug: 'accelerate-monthly', status: 'active', provider: 'revenuecat',
      start: ago(HOUR), end: ahead(29 * 24 * HOUR), rcId: 'it-expiry-rc-2',
    });

    await runSubscriptionExpirySweep(NOW);

    expect(await userPlan()).toBe('accelerate');
  });

  it('is idempotent — a second run changes nothing', async () => {
    await insertRow({ planSlug: 'rise-monthly', status: 'active', start: ago(31 * 24 * HOUR), end: ago(HOUR) });

    await runSubscriptionExpirySweep(NOW);
    const second = await runSubscriptionExpirySweep(NOW);

    expect(second).toEqual({ expired: 0, activated: 0, usersReconciled: 0 });
  });
});
