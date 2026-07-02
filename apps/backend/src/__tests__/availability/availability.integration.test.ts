import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getAvailability, saveAvailability, upsertLifterCapacity } from '../../services/availability.service';
import { getDb } from '../../db';

// End-to-end against a real PostgreSQL instance. Skips unless DATABASE_URL is set.
// Run with: DATABASE_URL=postgres://postgres:password@localhost:5433/lyftrr_test_avail NODE_ENV=test
const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterId = '';
let riserId = '';
let offeringId = '';

d('availability service (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const lifter = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-lifter','it-lifter@x.com','IT Lifter','lifter') RETURNING id`,
    );
    lifterId = lifter.rows[0].id;
    const riser = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-riser','it-riser@x.com','IT Riser','riser') RETURNING id`,
    );
    riserId = riser.rows[0].id;
    const offering = await pool.query(
      `INSERT INTO service_offerings (lifter_id, title, category, duration_minutes, price_inr, description, delivery_format)
       VALUES ($1,'Mock Interview','mock_interview',60,1000,'desc','video_call') RETURNING id`,
      [lifterId],
    );
    offeringId = offering.rows[0].id;
  });

  afterAll(async () => {
    if (pool) {
      // sessions FK is ON DELETE RESTRICT — clear them before the users.
      await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM users WHERE clerk_id IN ('it-lifter','it-riser')`);
      await pool.end();
    }
  });

  it('returns defaults and no slots before any windows are set', async () => {
    await upsertLifterCapacity(getDb(), lifterId, 'America/New_York', 4);
    const result = await getAvailability(lifterId, { from: '2026-07-06', to: '2026-07-12' });
    expect(result).not.toBeNull();
    expect(result!.timezone).toBe('America/New_York');
    expect(result!.max_sessions_per_week).toBe(4);
    expect(result!.windows).toHaveLength(0);
    expect(result!.open_slots).toHaveLength(0);
  });

  it('saves recurring windows and returns open slots (P4: recurring slots + GET)', async () => {
    await saveAvailability(lifterId, {
      windows: [
        { day_of_week: 'monday', start_time: '09:00', end_time: '12:00' },
        { day_of_week: 'wednesday', start_time: '14:00', end_time: '17:00' },
      ],
      exceptions: [],
    });
    // 2026-07-06 is a Monday, 2026-07-08 a Wednesday.
    // Lifter tz is America/New_York; July = EDT (UTC-4), so local 09:00 → 13:00Z etc.
    const result = await getAvailability(lifterId, { from: '2026-07-06', to: '2026-07-08' });
    expect(result!.windows).toHaveLength(2);
    expect(result!.open_slots).toEqual([
      { date: '2026-07-06', start_utc: '2026-07-06T13:00:00.000Z', end_utc: '2026-07-06T16:00:00.000Z' },
      { date: '2026-07-08', start_utc: '2026-07-08T18:00:00.000Z', end_utc: '2026-07-08T21:00:00.000Z' },
    ]);
  });

  it('block-out date excludes those slots (P4: block-out dates)', async () => {
    await saveAvailability(lifterId, {
      windows: [{ day_of_week: 'monday', start_time: '09:00', end_time: '12:00' }],
      exceptions: [{ date: '2026-07-06', type: 'blackout' }], // full-day blackout on that Monday
    });
    const result = await getAvailability(lifterId, { from: '2026-07-06', to: '2026-07-13' });
    const dates = result!.open_slots.map((s) => s.date);
    expect(dates).not.toContain('2026-07-06'); // blacked out
    expect(dates).toContain('2026-07-13');     // next Monday still open
  });

  it('a booked session carves time out of the open window', async () => {
    await saveAvailability(lifterId, {
      windows: [{ day_of_week: 'monday', start_time: '09:00', end_time: '12:00' }],
      exceptions: [],
    });
    // Book 10:00–11:00 NY on Mon 2026-07-13 (offering is 60 min). 10:00 EDT = 14:00 UTC,
    // stored as the absolute instant (process TZ assumed UTC, as in CI).
    await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, offering_id, status, topic, scheduled_at)
       VALUES ($1,$2,$3,'ACCEPTED','Mock','2026-07-13 14:00:00')`,
      [riserId, lifterId, offeringId],
    );
    const result = await getAvailability(lifterId, { from: '2026-07-13', to: '2026-07-13' });
    // Window 09:00–12:00 NY = 13:00–16:00Z; the 10:00–11:00 NY (14:00–15:00Z) booking is carved out.
    expect(result!.open_slots).toEqual([
      { date: '2026-07-13', start_utc: '2026-07-13T13:00:00.000Z', end_utc: '2026-07-13T14:00:00.000Z' },
      { date: '2026-07-13', start_utc: '2026-07-13T15:00:00.000Z', end_utc: '2026-07-13T16:00:00.000Z' },
    ]);
  });

  it('PUT is a full declarative replace (old windows gone)', async () => {
    await saveAvailability(lifterId, {
      windows: [{ day_of_week: 'friday', start_time: '08:00', end_time: '09:00' }],
      exceptions: [],
    });
    const result = await getAvailability(lifterId);
    expect(result!.windows).toHaveLength(1);
    expect(result!.windows[0]).toMatchObject({ day_of_week: 'friday', start_time: '08:00', end_time: '09:00' });
  });
});
