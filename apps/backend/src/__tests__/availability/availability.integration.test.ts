import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getAvailability, saveAvailability, upsertLifterCapacity, AvailabilityConflictError } from '../../services/availability.service';
import { getDb } from '../../db';

// Next occurrence of a UTC weekday at least `minDaysAhead` out — used for the
// conflict-check tests below, which need a genuinely future date (unlike the
// fixed 2026-07-* dates elsewhere in this file, which are fine for windows/
// open-slot math but must not be reused for "is this session still upcoming"
// checks now that real time has moved past them).
function nextUtcDateStrForWeekday(targetUtcDay: number, minDaysAhead: number): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + minDaysAhead);
  while (d.getUTCDay() !== targetUtcDay) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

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

    // ON CONFLICT DO UPDATE: idempotent against a leftover row from an
    // earlier interrupted run (matches the pattern in offerings/riser-match
    // integration tests) — a plain INSERT here would 23505 on rerun.
    const lifter = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-lifter','it-lifter@x.com','IT Lifter','lifter')
       ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type RETURNING id`,
    );
    lifterId = lifter.rows[0].id;
    const riser = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-riser','it-riser@x.com','IT Riser','riser')
       ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type RETURNING id`,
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
      // Delete service_offerings (and the trigger-maintained lifter_match_index
      // row it recomputes — see db/schema/lifter-match-index.ts) explicitly,
      // while the lifter user row still exists. Relying on ON DELETE CASCADE
      // from the users delete below fires the same recompute trigger
      // mid-cascade, which then tries to upsert lifter_match_index for a
      // lifter_id whose users row is already gone in that same statement —
      // a real FK violation, not a cleanup-ordering nicety.
      await pool.query(`DELETE FROM service_offerings WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM lifter_match_index WHERE lifter_id = $1`, [lifterId]);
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

  it('blocks a write that would strand a future confirmed session outside the new availability (409)', async () => {
    // Give the lifter a plain UTC timezone for this test so wall-clock minutes = UTC.
    await upsertLifterCapacity(getDb(), lifterId, 'UTC', 4);
    await saveAvailability(lifterId, {
      windows: [{ day_of_week: 'monday', start_time: '09:00', end_time: '12:00' }],
      exceptions: [],
    });

    const futureMonday = nextUtcDateStrForWeekday(1, 14); // Monday, 2+ weeks out
    const { rows } = await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, offering_id, status, topic, scheduled_at)
       VALUES ($1,$2,$3,'ACCEPTED','Conflict Check',$4) RETURNING id`,
      [riserId, lifterId, offeringId, `${futureMonday} 10:00:00`],
    );
    const conflictingSessionId = rows[0].id as string;

    // New availability drops Monday entirely — the booked 10:00-11:00 Monday
    // session above would be stranded with no matching window.
    await expect(
      saveAvailability(lifterId, {
        windows: [{ day_of_week: 'tuesday', start_time: '09:00', end_time: '12:00' }],
        exceptions: [],
      }),
    ).rejects.toBeInstanceOf(AvailabilityConflictError);

    try {
      await saveAvailability(lifterId, {
        windows: [{ day_of_week: 'tuesday', start_time: '09:00', end_time: '12:00' }],
        exceptions: [],
      });
    } catch (err) {
      expect(err).toBeInstanceOf(AvailabilityConflictError);
      const conflicts = (err as AvailabilityConflictError).conflicts;
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0]!.session_id).toBe(conflictingSessionId);
      expect(conflicts[0]!.topic).toBe('Conflict Check');
    }

    // The write must NOT have happened — Monday availability is still there.
    const afterAttempt = await getAvailability(lifterId);
    expect(afterAttempt!.windows.some((w) => w.day_of_week === 'monday')).toBe(true);

    await pool.query(`DELETE FROM sessions WHERE id = $1`, [conflictingSessionId]);
  });

  it('allows a write that still covers a future confirmed session', async () => {
    await upsertLifterCapacity(getDb(), lifterId, 'UTC', 4);
    const futureMonday = nextUtcDateStrForWeekday(1, 14);
    const { rows } = await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, offering_id, status, topic, scheduled_at)
       VALUES ($1,$2,$3,'ACCEPTED','Still Covered',$4) RETURNING id`,
      [riserId, lifterId, offeringId, `${futureMonday} 10:00:00`],
    );
    const sessionId = rows[0].id as string;

    // Widening the Monday window (still 09:00-12:00 covers the 10:00-11:00 booking)
    // must succeed — no conflict.
    await expect(
      saveAvailability(lifterId, {
        windows: [{ day_of_week: 'monday', start_time: '08:00', end_time: '13:00' }],
        exceptions: [],
      }),
    ).resolves.toBeUndefined();

    await pool.query(`DELETE FROM sessions WHERE id = $1`, [sessionId]);
  });
});
