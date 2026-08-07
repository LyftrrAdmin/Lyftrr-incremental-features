import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

vi.mock('../../lib/clerk-auth', () => ({
  verifiedClerkUserId: vi.fn(async () => 'availability-test-lifter'),
}));

let pool: import('pg').Pool;
let lifterId = '';
let riserId = '';
let app: express.Express;

// A fixed future instant that's Monday 10:00 in Asia/Kolkata (the timezone
// getAvailability/saveAvailability fall back to with no userSettings row) —
// avoids any "next Monday" relative-date fragility in the conflict check.
const MONDAY_10AM_IST_UTC = '2027-03-01T04:30:00.000Z';

d('lifter availability routes (integration)', () => {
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

    lifterId = await mk('availability-test-lifter', 'lifter');
    riserId = await mk('availability-test-riser', 'riser');

    const { lifterRouter } = await import('../../routes/lifter');
    app = express();
    app.use(express.json());
    app.use('/api/lifter', lifterRouter);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM availability_windows WHERE lifter_id = $1`, [lifterId]);
      await pool.end();
    }
  });

  it('returns no windows for a lifter who has never set availability', async () => {
    const res = await request(app).get('/api/lifter/availability');
    expect(res.status).toBe(200);
    expect(res.body.windows).toEqual([]);
  });

  it('saves a full weekly window set and returns it back', async () => {
    const res = await request(app)
      .put('/api/lifter/availability')
      .send({ windows: [{ day_of_week: 'monday', start_time: '09:00', end_time: '18:00' }] });

    expect(res.status).toBe(200);
    expect(res.body.windows).toHaveLength(1);
    expect(res.body.windows[0]).toMatchObject({ day_of_week: 'monday', start_time: '09:00', end_time: '18:00' });
  });

  it('rejects a window where start_time is not before end_time', async () => {
    const res = await request(app)
      .put('/api/lifter/availability')
      .send({ windows: [{ day_of_week: 'tuesday', start_time: '18:00', end_time: '09:00' }] });
    expect(res.status).toBe(400);
  });

  it('blocks a save that would strand an already-active session outside the new availability', async () => {
    await request(app)
      .put('/api/lifter/availability')
      .send({ windows: [{ day_of_week: 'monday', start_time: '09:00', end_time: '18:00' }] });

    const sessionId = (
      await pool.query(
        `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
         VALUES ($1,$2,'ACCEPTED','Mock Interview',$3) RETURNING id`,
        [riserId, lifterId, MONDAY_10AM_IST_UTC],
      )
    ).rows[0].id as string;

    const res = await request(app)
      .put('/api/lifter/availability')
      .send({ windows: [{ day_of_week: 'tuesday', start_time: '09:00', end_time: '18:00' }] });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('availability_conflict');
    expect(res.body.conflicts).toEqual(
      expect.arrayContaining([expect.objectContaining({ session_id: sessionId })]),
    );

    await pool.query(`DELETE FROM sessions WHERE id = $1`, [sessionId]);
  });
});
