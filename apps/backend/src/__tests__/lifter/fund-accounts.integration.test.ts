import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

// In-memory fake of the RazorPayX fund-account surface — real enough to exercise
// the route's active/inactive bookkeeping (create/list/activate/deactivate) without
// hitting the network. State is shared across tests in this file on purpose: it
// mirrors how a real RazorPayX contact's fund accounts persist across our calls.
const rzpState = vi.hoisted(() => ({
  faSeq: 0,
  contactSeq: 0,
  accounts: new Map<string, { id: string; contact_id: string; account_type: 'vpa' | 'bank_account'; active: boolean; vpa?: { address: string }; bank_account?: { name: string; ifsc: string; account_number: string } }>(),
}));

vi.mock('../../lib/clerk-auth', () => ({
  verifiedClerkUserId: vi.fn(async () => 'fund-accounts-test-lifter'),
}));

vi.mock('../../lib/ifsc', () => ({
  lookupIfsc: vi.fn(async (code: string) =>
    code === 'HDFC0001234' ? { bank: 'HDFC Bank', branch: 'MG Road' } : null,
  ),
}));

vi.mock('../../lib/razorpayx', async () => {
  // Real class, not a fake — routes/lifter.ts does `err instanceof RazorpayXApiError`,
  // and that only works if both sides resolve the same mocked module's export.
  const actual = await vi.importActual<typeof import('../../lib/razorpayx')>('../../lib/razorpayx');
  return {
    RazorpayXApiError: actual.RazorpayXApiError,
    createContact: vi.fn(async (params: { name: string }) => ({
      id: `cont_${++rzpState.contactSeq}`,
      name: params.name,
      type: 'vendor',
      active: true,
    })),
    createFundAccount: vi.fn(
      async (params: {
        contact_id: string;
        account_type: 'vpa' | 'bank_account';
        vpa?: { address: string };
        bank_account?: { name: string; ifsc: string; account_number: string };
      }) => {
        const id = `fa_${++rzpState.faSeq}`;
        const account = { id, contact_id: params.contact_id, account_type: params.account_type, active: true, vpa: params.vpa, bank_account: params.bank_account };
        rzpState.accounts.set(id, account);
        return account;
      },
    ),
    getFundAccounts: vi.fn(async (contactId: string) => ({
      items: [...rzpState.accounts.values()].filter((a) => a.contact_id === contactId),
    })),
    validateFundAccount: vi.fn(async (params: { fund_account_id: string }) => ({
      id: `val_${params.fund_account_id}`,
      entity: 'fund_account_validation' as const,
      fund_account_id: params.fund_account_id,
      status: 'completed' as const,
      results: { account_status: 'active' as const, registered_name: 'Test Lifter' },
    })),
    getFundAccountValidation: vi.fn(),
    deactivateFundAccount: vi.fn(async (id: string) => {
      const a = rzpState.accounts.get(id);
      if (a) a.active = false;
      return a;
    }),
    activateFundAccount: vi.fn(async (id: string) => {
      const a = rzpState.accounts.get(id);
      if (!a) throw new Error(`[fake razorpayx] fund account ${id} not found`);
      a.active = true;
      return a;
    }),
  };
});

let pool: import('pg').Pool;
let lifterId = '';
let app: express.Express;

d('lifter fund-accounts routes (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    lifterId = (
      await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,'lifter')
         ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type RETURNING id`,
        ['fund-accounts-test-lifter', 'fund-accounts-test-lifter@x.com', 'Fund Accounts Lifter'],
      )
    ).rows[0].id as string;

    await pool.query(
      `INSERT INTO profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [lifterId],
    );

    const { lifterRouter } = await import('../../routes/lifter');
    app = express();
    app.use(express.json());
    app.use('/api/lifter', lifterRouter);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM lifter_fund_accounts WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`UPDATE profiles SET razorpayx_contact_id = NULL WHERE user_id = $1`, [lifterId]);
      await pool.end();
    }
  });

  let firstAccountId = '';
  let secondAccountId = '';
  let unverifiedAccountId = '';

  it('registers the first fund account as primary (active)', async () => {
    const res = await request(app)
      .post('/api/lifter/fund-accounts')
      .send({ account_type: 'bank_account', bank_account: { name: 'Fund Accounts Lifter', ifsc: 'HDFC0001234', account_number: '1234567890' } });

    expect(res.status).toBe(201);
    expect(res.body.active).toBe(true);
    firstAccountId = res.body.fund_account_id;
    expect(rzpState.accounts.get(firstAccountId)?.active).toBe(true);
  });

  it('registers a second fund account as secondary (not active)', async () => {
    const res = await request(app)
      .post('/api/lifter/fund-accounts')
      .send({ account_type: 'vpa', vpa: { address: 'lifter@upi' } });

    expect(res.status).toBe(201);
    expect(res.body.active).toBe(false);
    secondAccountId = res.body.fund_account_id;
    expect(rzpState.accounts.get(secondAccountId)?.active).toBe(false);
    expect(rzpState.accounts.get(firstAccountId)?.active).toBe(true);
  });

  it('lists both accounts, primary first, with bank_name resolved from IFSC', async () => {
    const res = await request(app).get('/api/lifter/fund-accounts');

    expect(res.status).toBe(200);
    expect(res.body.fund_accounts).toHaveLength(2);
    const [first, second] = res.body.fund_accounts;
    expect(first.id).toBe(firstAccountId);
    expect(first.active).toBe(true);
    expect(first.bank_name).toBe('HDFC Bank');
    expect(second.id).toBe(secondAccountId);
    expect(second.active).toBe(false);
    expect(second.bank_name).toBeNull();
    expect(first.account_holder_name).toBe('Fund Accounts Lifter');
    expect(first.ifsc).toBe('HDFC0001234');
    expect(second.account_holder_name).toBeNull();
    expect(second.ifsc).toBeNull();
  });

  it('makes the second account primary, deactivating the first', async () => {
    const res = await request(app).patch(`/api/lifter/fund-accounts/${secondAccountId}/primary`);

    expect(res.status).toBe(200);
    expect(res.body.active).toBe(true);
    expect(rzpState.accounts.get(secondAccountId)?.active).toBe(true);
    expect(rzpState.accounts.get(firstAccountId)?.active).toBe(false);
  });

  it('rolls back to the previous primary if activating the target fails', async () => {
    const { activateFundAccount } = await import('../../lib/razorpayx');
    vi.mocked(activateFundAccount).mockImplementationOnce(async () => {
      throw new Error('transient razorpayx error');
    });

    const res = await request(app).patch(`/api/lifter/fund-accounts/${firstAccountId}/primary`);

    expect(res.status).toBe(500);
    // Rollback re-activated the account that was active before this attempt (second).
    expect(rzpState.accounts.get(secondAccountId)?.active).toBe(true);
    expect(rzpState.accounts.get(firstAccountId)?.active).toBe(false);
  });

  it('blocks deleting the current primary while another account still exists', async () => {
    const res = await request(app).delete(`/api/lifter/fund-accounts/${secondAccountId}`);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('cannot_delete_primary');
  });

  it('deletes a non-primary account and excludes it from a later GET', async () => {
    const res = await request(app).delete(`/api/lifter/fund-accounts/${firstAccountId}`);
    expect(res.status).toBe(204);
    expect(rzpState.accounts.get(firstAccountId)?.active).toBe(false);

    const list = await request(app).get('/api/lifter/fund-accounts');
    expect(list.body.fund_accounts).toHaveLength(1);
    expect(list.body.fund_accounts[0].id).toBe(secondAccountId);
  });

  it('allows deleting the current primary when it is the only remaining account', async () => {
    const res = await request(app).delete(`/api/lifter/fund-accounts/${secondAccountId}`);
    expect(res.status).toBe(204);

    const list = await request(app).get('/api/lifter/fund-accounts');
    expect(list.body.fund_accounts).toHaveLength(0);
  });

  it("saves an unverified fund account when RazorPayX rejects our own account number (not the lifter's)", async () => {
    const { validateFundAccount, RazorpayXApiError } = await import('../../lib/razorpayx');
    vi.mocked(validateFundAccount).mockImplementationOnce(async () => {
      throw new RazorpayXApiError(400, {
        error: { description: 'The RazorPayX Account number is invalid.', field: 'account_number' },
      });
    });

    const res = await request(app)
      .post('/api/lifter/fund-accounts')
      .send({ account_type: 'vpa', vpa: { address: 'unverified@upi' } });

    expect(res.status).toBe(201);
    expect(res.body.active).toBe(false);
    expect(res.body.verified).toBe(false);
    unverifiedAccountId = res.body.fund_account_id;
    // Never activated on RazorPayX's side, regardless of the outcome.
    expect(rzpState.accounts.get(unverifiedAccountId)?.active).toBe(false);
  });

  it('lists the unverified account with verified: false and active: false', async () => {
    const res = await request(app).get('/api/lifter/fund-accounts');
    expect(res.status).toBe(200);
    expect(res.body.fund_accounts).toHaveLength(1);
    const [row] = res.body.fund_accounts;
    expect(row.id).toBe(unverifiedAccountId);
    expect(row.verified).toBe(false);
    expect(row.active).toBe(false);
  });

  it('refuses to make an unverified account primary', async () => {
    const res = await request(app).patch(`/api/lifter/fund-accounts/${unverifiedAccountId}/primary`);
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('fund_account_unverified');
    expect(rzpState.accounts.get(unverifiedAccountId)?.active).toBe(false);
  });

  it('still rejects (and never saves) a fund account RazorPayX validates as actually invalid', async () => {
    const { validateFundAccount } = await import('../../lib/razorpayx');
    vi.mocked(validateFundAccount).mockImplementationOnce(async (params: { fund_account_id: string }) => ({
      id: `val_${params.fund_account_id}`,
      entity: 'fund_account_validation' as const,
      fund_account_id: params.fund_account_id,
      status: 'completed' as const,
      results: { account_status: 'invalid' as const },
      error: { code: 'BAD_REQUEST_ERROR', description: 'Beneficiary bank account is invalid.' },
    }));

    const res = await request(app)
      .post('/api/lifter/fund-accounts')
      .send({ account_type: 'vpa', vpa: { address: 'bad@upi' } });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe('fund_account_validation_failed');

    // Still just the one unverified account from before — this genuinely-bad
    // attempt (distinct from the systemic case above) is never persisted.
    const list = await request(app).get('/api/lifter/fund-accounts');
    expect(list.body.fund_accounts).toHaveLength(1);
    expect(list.body.fund_accounts[0].id).toBe(unverifiedAccountId);
  });

  it('resolves a known IFSC code to a bank/branch name', async () => {
    const res = await request(app).get('/api/lifter/fund-accounts/ifsc/HDFC0001234');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bank: 'HDFC Bank', branch: 'MG Road' });
  });

  it('rejects a malformed IFSC code without calling the lookup', async () => {
    const res = await request(app).get('/api/lifter/fund-accounts/ifsc/not-an-ifsc');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_ifsc_format');
  });

  it('returns 404 for a well-formed but unknown IFSC code', async () => {
    const res = await request(app).get('/api/lifter/fund-accounts/ifsc/ABCD0999999');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('ifsc_not_found');
  });
});
