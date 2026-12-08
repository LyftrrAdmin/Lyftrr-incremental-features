import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

// Prod posture: sandbox is NOT allowed environment-wide, so a sandbox
// purchase may only grant entitlement to an admin-flagged account.
const { mockVerifyToken } = vi.hoisted(() => {
  process.env['REVENUECAT_WEBHOOK_SECRET'] = 'it-entitlement-secret';
  process.env['REVENUECAT_ALLOW_SANDBOX'] = 'false';
  return { mockVerifyToken: vi.fn() };
});
vi.mock('@clerk/backend', () => ({
  verifyToken: mockVerifyToken,
  // require-admin.ts also reads Clerk privateMetadata; admin status here comes from users.is_admin.
  createClerkClient: () => ({ users: { getUser: async () => ({ privateMetadata: {} }) } }),
}));

import express from 'express';
import request from 'supertest';
import { revenuecatWebhookRouter } from '../../routes/webhooks/revenuecat';
import { paymentsRouter } from '../../routes/payments';
import { adminUsersRouter } from '../../routes/admin/users';
import { grantsEntitlement, resolveEntitlement } from '../../services/subscription-reconciliation.service';
import { setSandboxPurchasesAllowed, CannotModerateSelfError } from '../../services/admin-users.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

const DAY = 24 * 60 * 60 * 1000;
const RISER_CLERK_ID = 'it-entitlement-riser';
const ADMIN_CLERK_ID = 'it-entitlement-admin';

let pool: import('pg').Pool;
let riserId = '';
let adminId = '';

function webhook(event: Record<string, unknown>) {
  const app = express();
  app.use('/api/webhooks/revenuecat', revenuecatWebhookRouter);
  return request(app)
    .post('/api/webhooks/revenuecat')
    .set('Authorization', 'Bearer it-entitlement-secret')
    .set('Content-Type', 'application/json')
    .send(JSON.stringify({ event: { app_user_id: riserId, entitlement_ids: ['rise'], ...event } }));
}

// Token "admin-token" verifies as the admin, anything else as the riser.
mockVerifyToken.mockImplementation(async (token: string) => ({ sub: token === 'admin-token' ? ADMIN_CLERK_ID : RISER_CLERK_ID }));

function adminSetSandbox(targetId: string, body: unknown, token = 'admin-token') {
  const app = express();
  app.use(express.json());
  app.use('/api/admin/users', adminUsersRouter);
  return request(app)
    .post(`/api/admin/users/${targetId}/sandbox-purchases`)
    .set('Authorization', `Bearer ${token}`)
    .send(body as object);
}

function myPlanStatus() {
  const app = express();
  app.use(express.json());
  app.use('/api/payments', paymentsRouter);
  return request(app).get('/api/payments/my-plan-status').set('Authorization', 'Bearer any-token');
}

async function storedPlan(): Promise<string> {
  const r = await pool.query(`SELECT plan FROM users WHERE id = $1`, [riserId]);
  return r.rows[0].plan;
}

describe('grantsEntitlement (the single entitlement rule)', () => {
  const now = new Date('2026-12-07T10:00:00Z');
  const future = new Date(now.getTime() + DAY);
  const past = new Date(now.getTime() - DAY);

  it('grants an active production row whose period has not ended', () => {
    expect(grantsEntitlement({ status: 'active', current_period_end: future, environment: 'production' }, false, now)).toBe(true);
  });
  it('grants an active row with no period end (Razorpay auto-pay)', () => {
    expect(grantsEntitlement({ status: 'active', current_period_end: null, environment: null }, false, now)).toBe(true);
  });
  it('does not grant once the period has ended, even if still marked active', () => {
    expect(grantsEntitlement({ status: 'active', current_period_end: past, environment: 'production' }, false, now)).toBe(false);
    expect(grantsEntitlement({ status: 'active', current_period_end: now, environment: 'production' }, false, now)).toBe(false);
  });
  it('does not grant a non-active row', () => {
    for (const status of ['expired', 'cancelled', 'halted', 'queued'] as const) {
      expect(grantsEntitlement({ status, current_period_end: future, environment: 'production' }, true, now)).toBe(false);
    }
  });
  it('grants a sandbox row only when sandbox is allowed for the user', () => {
    expect(grantsEntitlement({ status: 'active', current_period_end: future, environment: 'sandbox' }, false, now)).toBe(false);
    expect(grantsEntitlement({ status: 'active', current_period_end: future, environment: 'sandbox' }, true, now)).toBe(true);
  });
});

d('entitlement rule end to end: webhook, my-plan-status, admin sandbox flag (integration)', () => {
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
    const admin = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type, is_admin)
       VALUES ($1,'it-entitlement-admin@x.com','Ops Admin','riser',true)
       ON CONFLICT (clerk_id) DO UPDATE SET is_admin = true RETURNING id`,
      [ADMIN_CLERK_ID],
    );
    adminId = admin.rows[0].id;
    const riser = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type, plan)
       VALUES ($1,'it-entitlement-riser@x.com','Review Demo','riser','discover')
       ON CONFLICT (clerk_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
      [RISER_CLERK_ID],
    );
    riserId = riser.rows[0].id;
  });

  beforeEach(async () => {
    await pool.query(`DELETE FROM subscription_records WHERE user_id = $1`, [riserId]);
    await pool.query(`UPDATE users SET plan = 'discover', sandbox_purchases_allowed = false WHERE id = $1`, [riserId]);
  });

  afterAll(async () => {
    if (pool) {
      // audit_logs is append-only and references these users, so the fixture
      // users stay (reset idempotently above) — same as admin-users tests.
      await pool.query(`DELETE FROM subscription_records WHERE user_id = $1`, [riserId]);
      await pool.query(`UPDATE users SET plan = 'discover', sandbox_purchases_allowed = false WHERE id = $1`, [riserId]);
      await pool.end();
    }
  });

  it('S5: an expired app-verification row no longer keeps Rise after EXPIRATION', async () => {
    const purchasedAt = Date.now() - 31 * DAY;
    const expiredAt = Date.now() - DAY;
    // The row POST /verify-revenuecat writes (keyed on the client's transactionId),
    // which RevenueCat's EXPIRATION (keyed on original_transaction_id) never touches.
    await pool.query(
      `INSERT INTO subscription_records (user_id, plan_slug, provider, revenuecat_subscription_id, store, environment, status, current_period_start, current_period_end)
       VALUES ($1, 'rise-monthly', 'revenuecat', 'it-ent-verify-row', 'app_store', 'production', 'active', $2, $3)`,
      [riserId, new Date(purchasedAt), new Date(expiredAt)],
    );
    await webhook({
      type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-s5', environment: 'PRODUCTION', store: 'APP_STORE',
      purchased_at_ms: purchasedAt, expiration_at_ms: expiredAt,
    });
    await webhook({ type: 'EXPIRATION', original_transaction_id: 'it-ent-s5' });

    expect(await storedPlan()).toBe('discover');
    const res = await myPlanStatus();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ plan: 'discover', effectiveTier: 'discover', billingSource: 'none', active: null });
  });

  it('S5 early: EXPIRATION before the app-verification row\'s period end (refund/revocation) still removes Rise', async () => {
    const purchasedAt = Date.now() - DAY;
    const originalEnd = Date.now() + 29 * DAY; // what the app recorded at verify time
    await pool.query(
      `INSERT INTO subscription_records (user_id, plan_slug, provider, revenuecat_subscription_id, store, environment, status, current_period_start, current_period_end)
       VALUES ($1, 'rise-monthly', 'revenuecat', 'it-ent-verify-early', 'app_store', 'production', 'active', $2, $3)`,
      [riserId, new Date(purchasedAt).toISOString(), new Date(originalEnd).toISOString()],
    );
    await webhook({
      type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-s5-early', environment: 'PRODUCTION', store: 'APP_STORE',
      purchased_at_ms: purchasedAt, expiration_at_ms: originalEnd,
    });
    expect(await storedPlan()).toBe('rise');

    await webhook({ type: 'EXPIRATION', original_transaction_id: 'it-ent-s5-early' });

    expect(await storedPlan()).toBe('discover');
    const rows = await pool.query(`SELECT revenuecat_subscription_id AS k, status FROM subscription_records WHERE user_id = $1 ORDER BY k`, [riserId]);
    expect(rows.rows).toEqual([
      { k: 'it-ent-s5-early', status: 'expired' },
      { k: 'it-ent-verify-early', status: 'expired' },
    ]);
    expect((await myPlanStatus()).body).toMatchObject({ effectiveTier: 'discover', active: null });
  });

  it('EXPIRATION leaves a subscription in another store or environment untouched', async () => {
    const end = Date.now() + 29 * DAY;
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-ios', environment: 'PRODUCTION', store: 'APP_STORE',
      purchased_at_ms: Date.now(), expiration_at_ms: end });
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-play-keep', environment: 'PRODUCTION', store: 'PLAY_STORE',
      purchased_at_ms: Date.now(), expiration_at_ms: end });
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-ios-sandbox-keep', environment: 'SANDBOX', store: 'APP_STORE',
      purchased_at_ms: Date.now(), expiration_at_ms: end });

    await webhook({ type: 'EXPIRATION', original_transaction_id: 'it-ent-ios' });

    const rows = await pool.query(`SELECT revenuecat_subscription_id AS k, status FROM subscription_records WHERE user_id = $1 ORDER BY k`, [riserId]);
    expect(rows.rows).toEqual([
      { k: 'it-ent-ios', status: 'expired' },
      { k: 'it-ent-ios-sandbox-keep', status: 'active' },
      { k: 'it-ent-play-keep', status: 'active' },
    ]);
    expect(await storedPlan()).toBe('rise'); // the Play Store subscription still entitles
  });

  // S9: the purchase's INITIAL_PURCHASE never reached this environment (the
  // webhook was not yet sending its events), so the only row is the app's
  // verify row, under the app's own key. RevenueCat's EXPIRATION matches no
  // row by key — it must still end that subscription and recompute users.plan.
  async function insertVerifyRow(key: string, store: string, environment: string, periodEnd: number) {
    await pool.query(
      `INSERT INTO subscription_records (user_id, plan_slug, provider, revenuecat_subscription_id, store, environment, status, current_period_start, current_period_end)
       VALUES ($1, 'rise-monthly', 'revenuecat', $2, $3, $4, 'active', $5, $6)`,
      [riserId, key, store, environment, new Date(periodEnd - 30 * DAY).toISOString(), new Date(periodEnd).toISOString()],
    );
  }

  it('S9: EXPIRATION matching no row by key still moves a flagged account off a stale Rise (the 8 Dec App Review case)', async () => {
    const expiredAt = Date.now() - 60 * 1000;
    await pool.query(`UPDATE users SET plan = 'rise', sandbox_purchases_allowed = true WHERE id = $1`, [riserId]);
    await insertVerifyRow(`${riserId}:ai.lyftrr.app.rise.monthly`, 'app_store', 'sandbox', expiredAt);

    const res = await webhook({
      type: 'EXPIRATION', transaction_id: 'it-ent-s9-rc-key', environment: 'SANDBOX', store: 'APP_STORE',
      product_id: 'ai.lyftrr.app.rise.monthly', expiration_at_ms: expiredAt,
    });
    expect(res.status).toBe(200);

    expect(await storedPlan()).toBe('discover');
    const rows = await pool.query(`SELECT status FROM subscription_records WHERE user_id = $1`, [riserId]);
    expect(rows.rows).toEqual([{ status: 'expired' }]);
    expect((await myPlanStatus()).body).toMatchObject({ plan: 'discover', effectiveTier: 'discover', billingSource: 'none', active: null });
  });

  it('S9 early: EXPIRATION matching no row by key (refund/revocation) still expires the app-verification row', async () => {
    await pool.query(`UPDATE users SET plan = 'rise' WHERE id = $1`, [riserId]);
    await insertVerifyRow('it-ent-s9-verify-early', 'app_store', 'production', Date.now() + 29 * DAY);

    await webhook({ type: 'EXPIRATION', original_transaction_id: 'it-ent-s9-rc-early', environment: 'PRODUCTION', store: 'APP_STORE' });

    expect(await storedPlan()).toBe('discover');
    const rows = await pool.query(`SELECT status FROM subscription_records WHERE user_id = $1`, [riserId]);
    expect(rows.rows).toEqual([{ status: 'expired' }]);
  });

  it('S9 scope: EXPIRATION matching no row by key leaves subscriptions in another store or environment untouched', async () => {
    const end = Date.now() + 29 * DAY;
    await insertVerifyRow('it-ent-s9-ios', 'app_store', 'production', end);
    await insertVerifyRow('it-ent-s9-play-keep', 'play_store', 'production', end);
    await insertVerifyRow('it-ent-s9-ios-sandbox-keep', 'app_store', 'sandbox', end);
    await pool.query(`UPDATE users SET plan = 'rise' WHERE id = $1`, [riserId]);

    await webhook({ type: 'EXPIRATION', original_transaction_id: 'it-ent-s9-rc-ios', environment: 'PRODUCTION', store: 'APP_STORE' });

    const rows = await pool.query(`SELECT revenuecat_subscription_id AS k, status FROM subscription_records WHERE user_id = $1 ORDER BY k`, [riserId]);
    expect(rows.rows).toEqual([
      { k: 'it-ent-s9-ios', status: 'expired' },
      { k: 'it-ent-s9-ios-sandbox-keep', status: 'active' },
      { k: 'it-ent-s9-play-keep', status: 'active' },
    ]);
    expect(await storedPlan()).toBe('rise'); // the Play Store subscription still entitles
  });

  it('S8: a late RENEWAL for a period that already ended does not re-grant Rise', async () => {
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-s8', environment: 'PRODUCTION', store: 'APP_STORE',
      purchased_at_ms: Date.now() - 31 * DAY, expiration_at_ms: Date.now() - DAY });
    await webhook({ type: 'EXPIRATION', original_transaction_id: 'it-ent-s8' });
    await webhook({ type: 'RENEWAL', original_transaction_id: 'it-ent-s8', environment: 'PRODUCTION', store: 'APP_STORE',
      purchased_at_ms: Date.now() - 31 * DAY, expiration_at_ms: Date.now() - DAY });

    expect(await storedPlan()).toBe('discover');
    expect((await myPlanStatus()).body).toMatchObject({ effectiveTier: 'discover', active: null });
  });

  it('S6: an unflagged sandbox purchase grants nothing, and the app is not told it is active', async () => {
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-s6', environment: 'SANDBOX', store: 'APP_STORE',
      purchased_at_ms: Date.now(), expiration_at_ms: Date.now() + DAY });

    expect(await storedPlan()).toBe('discover');
    expect((await myPlanStatus()).body).toMatchObject({ effectiveTier: 'discover', billingSource: 'none', active: null });
  });

  it('S6b: a later recompute (any rail) still does not count the unflagged sandbox row', async () => {
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-s6b', environment: 'SANDBOX', store: 'APP_STORE',
      purchased_at_ms: Date.now(), expiration_at_ms: Date.now() + DAY });
    const state = await resolveEntitlement(riserId);
    expect(state).toEqual({ tier: 'discover', grantingRecord: null });
  });

  it('a flagged account (App Review demo) gets Rise from a sandbox purchase, labelled app_store', async () => {
    await setSandboxPurchasesAllowed(adminId, riserId, true);
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-flagged', environment: 'SANDBOX', store: 'APP_STORE',
      purchased_at_ms: Date.now(), expiration_at_ms: Date.now() + DAY });

    expect(await storedPlan()).toBe('rise');
    const res = await myPlanStatus();
    expect(res.body).toMatchObject({ plan: 'rise', effectiveTier: 'rise', billingSource: 'app_store' });
    expect(res.body.active).toMatchObject({ planSlug: 'rise-monthly', provider: 'revenuecat', billingSource: 'app_store' });
  });

  it('a flagged account goes back to Discover when its sandbox subscription expires', async () => {
    await setSandboxPurchasesAllowed(adminId, riserId, true);
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-flag-exp', environment: 'SANDBOX', store: 'APP_STORE',
      purchased_at_ms: Date.now(), expiration_at_ms: Date.now() + DAY });
    await webhook({ type: 'EXPIRATION', original_transaction_id: 'it-ent-flag-exp' });

    expect(await storedPlan()).toBe('discover');
    expect((await myPlanStatus()).body).toMatchObject({ effectiveTier: 'discover', active: null });
  });

  it('revoking the flag removes sandbox-granted Rise immediately and is audit-logged', async () => {
    await setSandboxPurchasesAllowed(adminId, riserId, true);
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-revoke', environment: 'SANDBOX', store: 'APP_STORE',
      purchased_at_ms: Date.now(), expiration_at_ms: Date.now() + DAY });
    expect(await storedPlan()).toBe('rise');

    const summary = await setSandboxPurchasesAllowed(adminId, riserId, false);
    expect(summary).toMatchObject({ sandbox_purchases_allowed: false, plan: 'discover' });
    expect(await storedPlan()).toBe('discover');

    const audit = await pool.query(
      `SELECT action, metadata FROM audit_logs WHERE entity_id = $1 AND actor_user_id = $2 ORDER BY created_at DESC LIMIT 2`,
      [riserId, adminId],
    );
    expect(audit.rows.map((r) => r.action)).toEqual(['USER_SANDBOX_PURCHASES_REVOKED', 'USER_SANDBOX_PURCHASES_ALLOWED']);
    expect(audit.rows[0].metadata).toEqual({ plan_before: 'rise', plan_after: 'discover' });
  });

  it('setting the flag to its current value is a no-op with no audit entry', async () => {
    const before = await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE entity_id = $1`, [riserId]);
    const summary = await setSandboxPurchasesAllowed(adminId, riserId, false);
    expect(summary.sandbox_purchases_allowed).toBe(false);
    const after = await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE entity_id = $1`, [riserId]);
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it('an admin cannot flag their own account', async () => {
    await expect(setSandboxPurchasesAllowed(adminId, adminId, true)).rejects.toBeInstanceOf(CannotModerateSelfError);
  });

  it('a production purchase is unaffected: Rise, labelled app_store', async () => {
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-prod', environment: 'PRODUCTION', store: 'APP_STORE',
      purchased_at_ms: Date.now(), expiration_at_ms: Date.now() + 30 * DAY });
    expect(await storedPlan()).toBe('rise');
    expect((await myPlanStatus()).body).toMatchObject({ effectiveTier: 'rise', billingSource: 'app_store' });
  });

  it('a Play Store purchase is labelled google_play (the app\'s vocabulary)', async () => {
    await webhook({ type: 'INITIAL_PURCHASE', original_transaction_id: 'it-ent-play', environment: 'PRODUCTION', store: 'PLAY_STORE',
      purchased_at_ms: Date.now(), expiration_at_ms: Date.now() + 30 * DAY });
    expect((await myPlanStatus()).body).toMatchObject({ effectiveTier: 'rise', billingSource: 'google_play' });
  });

  describe('POST /api/admin/users/:id/sandbox-purchases', () => {
    it('lets an admin allow test purchases and returns the updated account', async () => {
      const res = await adminSetSandbox(riserId, { allowed: true });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: riserId, sandbox_purchases_allowed: true });
      const row = await pool.query(`SELECT sandbox_purchases_allowed FROM users WHERE id = $1`, [riserId]);
      expect(row.rows[0].sandbox_purchases_allowed).toBe(true);
    });

    it('rejects a non-admin caller with 403 and changes nothing', async () => {
      const res = await adminSetSandbox(riserId, { allowed: true }, 'riser-token');
      expect(res.status).toBe(403);
      const row = await pool.query(`SELECT sandbox_purchases_allowed FROM users WHERE id = $1`, [riserId]);
      expect(row.rows[0].sandbox_purchases_allowed).toBe(false);
    });

    it('rejects a missing or non-boolean "allowed" and unknown fields with 400', async () => {
      expect((await adminSetSandbox(riserId, {})).status).toBe(400);
      expect((await adminSetSandbox(riserId, { allowed: 'yes' })).status).toBe(400);
      expect((await adminSetSandbox(riserId, { allowed: true, plan: 'rise' })).status).toBe(400);
    });

    it('rejects a malformed id with 400 and an unknown user with 404', async () => {
      expect((await adminSetSandbox('not-a-uuid', { allowed: true })).status).toBe(400);
      expect((await adminSetSandbox('00000000-0000-4000-8000-000000000000', { allowed: true })).status).toBe(404);
    });

    it('rejects an admin flagging their own account with 400', async () => {
      const res = await adminSetSandbox(adminId, { allowed: true });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: 'cannot_moderate_self' });
    });
  });
});
