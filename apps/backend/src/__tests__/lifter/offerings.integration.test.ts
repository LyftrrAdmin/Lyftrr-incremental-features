import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

// This suite exercises the admin-review path (new offering -> 'pending'), so
// pin the flag on regardless of the deployment default (currently false =
// auto-approve) or a leaked local .env. Safe because config loads on the
// dynamic import of routes/lifter in beforeAll, after this line runs.
process.env['REQUIRE_OFFERING_APPROVAL'] = 'true';

const authState = vi.hoisted(() => ({ clerkId: 'offerings-test-lifter' }));

vi.mock('../../lib/clerk-auth', () => ({
  verifiedClerkUserId: vi.fn(async () => authState.clerkId),
}));

const VALID_OFFERING = {
  title: 'Resume Review Session',
  category: 'resume_review',
  duration_minutes: 30,
  price_inr: 1000,
  description: 'A focused review of your resume with actionable feedback.',
  delivery_format: 'video_call',
  helping_with_tags: ['Interviewing'],
};

let pool: import('pg').Pool;
let lifterId = '';
let otherLifterId = '';
let riserId = '';
let app: express.Express;

d('lifter offerings routes (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const mk = async (clerk: string, type: string) =>
      (
        await pool.query(
          `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4)
           ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type RETURNING id`,
          [clerk, `${clerk}@x.com`, clerk, type],
        )
      ).rows[0].id as string;

    lifterId = await mk('offerings-test-lifter', 'lifter');
    otherLifterId = await mk('offerings-test-other-lifter', 'lifter');
    riserId = await mk('offerings-test-riser', 'riser');

    const { lifterRouter } = await import('../../routes/lifter');
    app = express();
    app.use(express.json());
    app.use('/api/lifter', lifterRouter);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM service_offerings WHERE lifter_id = ANY($1)`, [[lifterId, otherLifterId]]);
      await pool.end();
    }
  });

  let offeringId = '';

  it('creates a new offering, starting pending and active', async () => {
    authState.clerkId = 'offerings-test-lifter';
    const res = await request(app).post('/api/lifter/offerings').send(VALID_OFFERING);

    expect(res.status).toBe(201);
    expect(res.body.offering.title).toBe(VALID_OFFERING.title);
    expect(res.body.offering.approval_status).toBe('pending');
    expect(res.body.offering.is_active).toBe(true);
    offeringId = res.body.offering.id;
  });

  it('rejects a price below the platform floor', async () => {
    // 0 is below any floor SESSION_VALUE_MIN_INR can hold (it is >= 1).
    const res = await request(app)
      .post('/api/lifter/offerings')
      .send({ ...VALID_OFFERING, price_inr: 0 });
    expect(res.status).toBe(400);
  });

  it('rejects an unknown category', async () => {
    const res = await request(app)
      .post('/api/lifter/offerings')
      .send({ ...VALID_OFFERING, category: 'not_a_real_category' });
    expect(res.status).toBe(400);
  });

  it('blocks deleting an offering that belongs to a different lifter', async () => {
    authState.clerkId = 'offerings-test-other-lifter';
    const res = await request(app).delete(`/api/lifter/offerings/${offeringId}`);
    expect(res.status).toBe(403);
  });

  it('404s deleting an offering that does not exist', async () => {
    authState.clerkId = 'offerings-test-lifter';
    const res = await request(app).delete(`/api/lifter/offerings/00000000-0000-0000-0000-000000000000`);
    expect(res.status).toBe(404);
  });

  it('nulls out sessions.offering_id rather than orphaning session history on delete', async () => {
    const sessionId = (
      await pool.query(
        `INSERT INTO sessions (riser_id, lifter_id, offering_id, status, topic, scheduled_at)
         VALUES ($1,$2,$3,'ACCEPTED','Resume Review Session', now() + interval '2 days') RETURNING id`,
        [riserId, lifterId, offeringId],
      )
    ).rows[0].id as string;

    authState.clerkId = 'offerings-test-lifter';
    const res = await request(app).delete(`/api/lifter/offerings/${offeringId}`);
    expect(res.status).toBe(204);

    const offeringRow = await pool.query(`SELECT id FROM service_offerings WHERE id = $1`, [offeringId]);
    expect(offeringRow.rows).toHaveLength(0);

    const sessionRow = await pool.query(`SELECT offering_id FROM sessions WHERE id = $1`, [sessionId]);
    expect(sessionRow.rows[0].offering_id).toBeNull();
  });
});
