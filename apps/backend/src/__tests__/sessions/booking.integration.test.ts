import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  bookSession,
  transitionSession,
  declineSession,
  rescheduleSession,
  weekRangeUtc,
  TierForbiddenError,
  SlotUnavailableError,
  WeeklyCapReachedError,
  AlreadyRequestedError,
  InvalidTransitionError,
  SessionForbiddenError,
  BookingValidationError,
} from '../../services/sessions.service';
import { saveAvailability, upsertLifterCapacity } from '../../services/availability.service';
import { getDb } from '../../db';
import type { TrajectoryAuthContext } from '../../middleware/trajectory-auth';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterAId = '', lifterBId = '', riserAccId = '', riserFreeId = '', offeringAId = '';

function ctx(userId: string, plan = 'accelerate', userType: 'riser' | 'lifter' | 'both' = 'riser'): TrajectoryAuthContext {
  return { userId, clerkId: `clerk-${userId}`, plan, userType };
}

// Mondays/Wednesdays in the same ISO week for cap testing.
const MON = '2026-07-06T09:00:00Z';   // within lifterA Mon 09:00–12:00
const WED = '2026-07-08T14:00:00Z';   // within lifterA Wed 14:00–17:00
const OUTSIDE = '2026-07-06T20:00:00Z'; // outside any window

d('session booking (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const mk = async (clerk: string, type: string) =>
      (await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4) RETURNING id`,
        [clerk, `${clerk}@x.com`, clerk, type],
      )).rows[0].id as string;

    lifterAId = await mk('bk-lifterA', 'lifter');
    lifterBId = await mk('bk-lifterB', 'lifter');
    riserAccId = await mk('bk-riserAcc', 'riser');
    riserFreeId = await mk('bk-riserFree', 'riser');

    // Both lifters approved + have a profile + same-category offering (so alternatives can match).
    for (const id of [lifterAId, lifterBId]) {
      await pool.query(
        `INSERT INTO verification_status (user_id, status) VALUES ($1,'approved')`, [id],
      );
      await pool.query(
        `INSERT INTO profiles (user_id, "current_role", current_company) VALUES ($1,'Engineer','BigCo')`, [id],
      );
    }
    offeringAId = (await pool.query(
      `INSERT INTO service_offerings (lifter_id, title, category, duration_minutes, price_inr, description, delivery_format)
       VALUES ($1,'Mock Interview','mock_interview',60,1000,'d','video_call') RETURNING id`, [lifterAId],
    )).rows[0].id;
    await pool.query(
      `INSERT INTO service_offerings (lifter_id, title, category, duration_minutes, price_inr, description, delivery_format)
       VALUES ($1,'Mock Interview B','mock_interview',60,1200,'d','video_call')`, [lifterBId],
    );

    await saveAvailability(lifterAId, {
      windows: [
        { day_of_week: 'monday', start_time: '09:00', end_time: '12:00' },
        { day_of_week: 'wednesday', start_time: '14:00', end_time: '17:00' },
      ],
      exceptions: [],
    });
    await upsertLifterCapacity(getDb(), lifterAId, 'Asia/Kolkata', 5);
  });

  beforeEach(async () => {
    await pool.query(`DELETE FROM sessions WHERE lifter_id = ANY($1)`, [[lifterAId, lifterBId]]);
  });

  afterAll(async () => {
    // No row cleanup: deleting users cascades to audit_logs, which an append-only
    // trigger blocks. The suite runs against a throwaway DB (recreated per run),
    // so just close the pool.
    if (pool) await pool.end();
  });

  it('weekRangeUtc anchors to Monday', () => {
    const { start, endExclusive } = weekRangeUtc(new Date('2026-07-08T14:00:00Z')); // Wednesday
    expect(start.toISOString().slice(0, 10)).toBe('2026-07-06');   // Monday
    expect(endExclusive.toISOString().slice(0, 10)).toBe('2026-07-13');
  });

  it('rejects non-Accelerate tier with 403 (TierForbiddenError)', async () => {
    await expect(
      bookSession(ctx(riserFreeId, 'discover'), { offering_id: offeringAId, proposed_time: MON }),
    ).rejects.toBeInstanceOf(TierForbiddenError);
  });

  it('rejects a time outside any open window', async () => {
    await expect(
      bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: OUTSIDE }),
    ).rejects.toBeInstanceOf(SlotUnavailableError);
  });

  it('rejects the same riser re-booking the same slot (double-click)', async () => {
    await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await expect(
      bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON }),
    ).rejects.toBeInstanceOf(AlreadyRequestedError);
  });

  it('still allows a DIFFERENT riser to request the same slot', async () => {
    await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const other = await bookSession(ctx(riserFreeId, 'accelerate'), { offering_id: offeringAId, proposed_time: MON });
    expect(other.status).toBe('PENDING');
  });

  it('books a valid slot into PENDING', async () => {
    const s = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON, topic_notes: 'help' });
    expect(s.status).toBe('PENDING');
    expect(s.topic).toBe('Mock Interview');
    expect(s.topic_notes).toBe('help');
  });

  it('drives the full state machine PENDING→ACCEPTED→IN_PROGRESS→COMPLETED', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const accepted = await transitionSession('accept', booked.id, ctx(lifterAId, 'discover', 'lifter'));
    expect(accepted.status).toBe('ACCEPTED');
    const started = await transitionSession('start', booked.id, ctx(lifterAId, 'discover', 'lifter'));
    expect(started.status).toBe('IN_PROGRESS');
    const done = await transitionSession('complete', booked.id, ctx(lifterAId, 'discover', 'lifter'));
    expect(done.status).toBe('COMPLETED');
  });

  it('rejects an illegal transition (complete from PENDING)', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await expect(
      transitionSession('complete', booked.id, ctx(lifterAId, 'discover', 'lifter')),
    ).rejects.toBeInstanceOf(InvalidTransitionError);
  });

  it('only the lifter can accept (riser gets forbidden)', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await expect(
      transitionSession('accept', booked.id, ctx(riserAccId)),
    ).rejects.toBeInstanceOf(SessionForbiddenError);
  });

  it('prevents double-booking: an accepted slot is gone from open slots', async () => {
    const first = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await transitionSession('accept', first.id, ctx(lifterAId, 'discover', 'lifter'));
    // The slot is now taken, so a second booking at the same instant is rejected up front.
    await expect(
      bookSession(ctx(riserFreeId, 'accelerate'), { offering_id: offeringAId, proposed_time: MON }),
    ).rejects.toBeInstanceOf(SlotUnavailableError);
  });

  it('accepting a 2nd pending session at the same slot fails cleanly (drizzle-wrapped 23505)', async () => {
    // Two PENDING requests for the same slot are allowed (PENDING does not lock).
    const a = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const b = await bookSession(ctx(riserFreeId, 'accelerate'), { offering_id: offeringAId, proposed_time: MON });
    await transitionSession('accept', a.id, ctx(lifterAId, 'discover', 'lifter')); // a → ACCEPTED, slot taken
    // Accepting b trips the partial unique index; must surface as SlotUnavailableError, not hang.
    await expect(
      transitionSession('accept', b.id, ctx(lifterAId, 'discover', 'lifter')),
    ).rejects.toBeInstanceOf(SlotUnavailableError);
  });

  it('DB partial unique index is the final guard against two active sessions at one instant', async () => {
    await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, offering_id, status, topic, scheduled_at)
       VALUES ($1,$2,$3,'ACCEPTED','t','2026-07-06 09:00:00')`, [riserAccId, lifterAId, offeringAId],
    );
    await expect(
      pool.query(
        `INSERT INTO sessions (riser_id, lifter_id, offering_id, status, topic, scheduled_at)
         VALUES ($1,$2,$3,'ACCEPTED','t','2026-07-06 09:00:00')`, [riserFreeId, lifterAId, offeringAId],
      ),
    ).rejects.toThrow();
  });

  it('enforces max_sessions_per_week at booking', async () => {
    await upsertLifterCapacity(getDb(), lifterAId, 'Asia/Kolkata', 1); // cap = 1
    const first = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await transitionSession('accept', first.id, ctx(lifterAId, 'discover', 'lifter')); // 1 active this week
    await expect(
      bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: WED }),
    ).rejects.toBeInstanceOf(WeeklyCapReachedError);
    await upsertLifterCapacity(getDb(), lifterAId, 'Asia/Kolkata', 5); // restore
  });

  it('decline cancels the session and returns alternative lifters', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const result = await declineSession(ctx(lifterAId, 'discover', 'lifter'), booked.id);
    expect(result.session.status).toBe('CANCELLED');
    // lifterB offers the same category and is approved → should be suggested.
    expect(result.alternatives.map((a) => a.lifter_id)).toContain(lifterBId);
    expect(result.alternatives.every((a) => a.lifter_id !== lifterAId)).toBe(true);
  });

  it('reschedule moves the session to a new validated time and confirms it', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const moved = await rescheduleSession(ctx(lifterAId, 'discover', 'lifter'), booked.id, { proposed_time: WED });
    expect(moved.status).toBe('ACCEPTED');
    expect(moved.scheduled_at).toBe(new Date(WED).toISOString());
  });

  it('rejects booking your own offering', async () => {
    await expect(
      bookSession(ctx(lifterAId, 'accelerate', 'both'), { offering_id: offeringAId, proposed_time: MON }),
    ).rejects.toBeInstanceOf(BookingValidationError);
  });
});
