import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';

// bookSession now creates a Razorpay order as part of booking. Stub it so these
// DB-level tests don't need Razorpay credentials. We deliberately do NOT insert a
// session_payments row, so booked sessions stay visible in listSessions (the
// payment-visibility gate only hides sessions that have a `created` payment row).
// refundSessionPayment is a no-op here too — these bookings have no
// session_payments row (status effectively absent), which the real function
// already treats as "nothing to refund", but stubbing keeps these tests
// independent of that internal detail and Razorpay-credential-free.
// handleSessionCompleted (escrow start on manual completion, transitionSession's
// COMPLETED branch) is stubbed for the same reason — no session_payments row
// exists here, so there's nothing real for it to act on.
vi.mock('../../services/session-payment', () => ({
  createSessionOrder: vi.fn(async (sessionId: string) => ({
    orderId: `order_test_${sessionId}`,
    amount: 100_000,
    currency: 'INR',
    sessionPaymentId: '00000000-0000-0000-0000-000000000000',
  })),
  refundSessionPayment: vi.fn(async () => undefined),
  handleSessionCompleted: vi.fn(async () => undefined),
}));
// respondToReschedule's accept path creates a real 100ms video room
// (video.service.ts's ensureVideoRoom -> createHmsRoom, a real fetch() call) —
// stub it so these tests don't need live HMS credentials. terminateSessionRoomIfActive
// is a no-op here too, matching the real function's own behavior when a session
// has no video_room_id (every other path in this file never sets one).
vi.mock('../../services/video.service', () => ({
  ensureVideoRoom: vi.fn(async (row: { id: string }) => `room_test_${row.id}`),
  terminateSessionRoomIfActive: vi.fn(async () => undefined),
}));
// hasFeature/canBookAnotherSession (lib/plan-features.ts) read gates from the
// `plans` DB table, populated only by seed-plans.ts (a manual script hitting
// live Razorpay) — never run as part of test setup, so a fresh test DB has no
// plan rows and every tier resolves to the fail-closed SAFE_DEFAULT (all
// gates false, session_limit 0). This file is about session booking's state
// machine, not plan-gating, and already stubs session-payment for the same
// reason — mock plan-features the same way, but tier-aware: this file has its
// own explicit "rejects non-Accelerate tier with 403" test that depends on
// discover genuinely being denied, so this isn't a blanket allow. Matches the
// real gates (only accelerate has lifterBooking today, per DRIFT-066 in the
// real plans table) without depending on that table being seeded.
vi.mock('../../lib/plan-features', () => ({
  hasFeature: vi.fn(async (tier: string) => tier === 'accelerate'),
  canBookAnotherSession: vi.fn(async () => true),
}));
import {
  bookSession,
  listSessions,
  getSessionForUser,
  transitionSession,
  declineSession,
  rescheduleSession,
  respondToReschedule,
  runSessionResponseExpirySweep,
  getLifterSessionRequests,
  weekRangeUtc,
  TierForbiddenError,
  SlotUnavailableError,
  WeeklyCapReachedError,
  AlreadyRequestedError,
  InvalidTransitionError,
  SessionNotFoundError,
  SessionForbiddenError,
  BookingValidationError,
} from '../../services/sessions.service';
import { saveAvailability, upsertLifterCapacity } from '../../services/availability.service';
import { listSessionsQuerySchema } from '../../contracts/sessions';
import { getDb } from '../../db';
import type { TrajectoryAuthContext } from '../../middleware/trajectory-auth';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterAId = '', lifterBId = '', riserAccId = '', riserFreeId = '', offeringAId = '';

function ctx(userId: string, plan = 'accelerate', userType: 'riser' | 'lifter' | 'both' = 'riser'): TrajectoryAuthContext {
  return { userId, clerkId: `clerk-${userId}`, plan, userType };
}

// Build a parsed list query the way the route does (applies page/limit defaults).
const q = (over: Record<string, unknown> = {}) => listSessionsQuerySchema.parse(over);

// Mondays/Wednesdays in the same ISO week for cap testing, computed relative to
// the actual test-run date (at least a week out) rather than a fixed calendar
// date — a hardcoded date eventually lands in the past and every `bookSession`
// call in this suite starts failing with `proposed_time_in_past`. These are true
// UTC instants (what the client sends as slot.start_utc); lifterA's tz is
// Asia/Kolkata (UTC+5:30), so the in-window slots map: 09:00 IST = 03:30Z,
// 14:00 IST = 08:30Z.
function nextUtcDateStrForWeekday(targetUtcDay: number, minDaysAhead: number): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + minDaysAhead);
  while (d.getUTCDay() !== targetUtcDay) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
const MON_DATE = nextUtcDateStrForWeekday(1, 7); // Monday, at least a week out
const WED_DATE = new Date(new Date(`${MON_DATE}T00:00:00Z`).getTime() + 2 * 86_400_000)
  .toISOString()
  .slice(0, 10); // Wednesday of the same week as MON_DATE
const MON = `${MON_DATE}T03:30:00Z`;      // 09:00 IST, within lifterA Mon 09:00–12:00
const WED = `${WED_DATE}T08:30:00Z`;      // 14:00 IST, within lifterA Wed 14:00–17:00
const OUTSIDE = `${MON_DATE}T20:00:00Z`;  // 01:30 IST (next day) — outside any window

d('session booking (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    // Idempotent (ON CONFLICT upsert): this suite assumes a throwaway DB recreated
    // per run, but against a persistent local DB, users this suite creates can
    // become permanently undeletable once they have audit_log rows (the append-only
    // trigger blocks the ON DELETE SET NULL cascade needed to remove them) — so a
    // second run must reuse the same rows rather than collide on the unique
    // clerk_id/re-insert.
    const mk = async (clerk: string, type: string) =>
      (await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4)
         ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type
         RETURNING id`,
        [clerk, `${clerk}@x.com`, clerk, type],
      )).rows[0].id as string;

    lifterAId = await mk('bk-lifterA', 'lifter');
    lifterBId = await mk('bk-lifterB', 'lifter');
    riserAccId = await mk('bk-riserAcc', 'riser');
    riserFreeId = await mk('bk-riserFree', 'riser');

    // Both lifters approved + have a profile + same-category offering (so alternatives can match).
    for (const id of [lifterAId, lifterBId]) {
      await pool.query(
        `INSERT INTO verification_status (user_id, status) VALUES ($1,'approved')
         ON CONFLICT (user_id) DO UPDATE SET status = EXCLUDED.status`, [id],
      );
      await pool.query(
        `INSERT INTO profiles (user_id, "current_role", current_company) VALUES ($1,'Engineer','BigCo')
         ON CONFLICT (user_id) DO UPDATE SET "current_role" = EXCLUDED."current_role"`, [id],
      );
    }
    // approval_status must be set explicitly to 'approved' — the column defaults to
    // 'pending' (migration 0022's one-time backfill to 'approved' only covered rows
    // that existed at that migration's run time, not rows inserted afterward), and
    // bookSession() 404s on anything not 'approved'. Reuse-if-exists (no unique
    // constraint here to ON CONFLICT against) so reruns against a persistent DB
    // don't pile up duplicate offerings for the same lifter — but a row created by
    // an older version of this fixture (or moderated back to 'pending' by some
    // other flow) must still be repaired on reuse (DRIFT-016), not just returned
    // as-is.
    const findOrCreateOffering = async (
      lifterId: string, title: string, priceInr: number,
    ): Promise<string> => {
      const existing = await pool.query(
        `SELECT id FROM service_offerings WHERE lifter_id = $1 AND title = $2`, [lifterId, title],
      );
      if (existing.rows[0]) {
        const id = existing.rows[0].id as string;
        await pool.query(
          `UPDATE service_offerings SET approval_status = 'approved', is_active = true WHERE id = $1`,
          [id],
        );
        return id;
      }
      return (await pool.query(
        `INSERT INTO service_offerings (lifter_id, title, category, duration_minutes, price_inr, description, delivery_format, approval_status)
         VALUES ($1,$2,'mock_interview',60,$3,'d','video_call','approved') RETURNING id`,
        [lifterId, title, priceInr],
      )).rows[0].id as string;
    };
    offeringAId = await findOrCreateOffering(lifterAId, 'Mock Interview', 1000);
    await findOrCreateOffering(lifterBId, 'Mock Interview B', 1200);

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

  it('rejects a Discover-plan Riser with 403 (TierForbiddenError)', async () => {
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

  it('Lifter-proposed reschedule awaits Riser confirmation, does not auto-confirm', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const proposed = await rescheduleSession(ctx(lifterAId, 'discover', 'lifter'), booked.id, { proposed_time: WED });
    expect(proposed.status).toBe('PENDING_RESCHEDULE_CONFIRMATION');
    expect(proposed.proposed_alternative_at).toBe(new Date(WED).toISOString());
    expect(proposed.reschedule_proposed_by).toBe(lifterAId);
    // Original scheduled_at is untouched until the other party actually confirms.
    expect(proposed.scheduled_at).toBe(new Date(MON).toISOString());
  });

  it('Riser-proposed reschedule awaits Lifter confirmation, does not auto-confirm', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const proposed = await rescheduleSession(ctx(riserAccId), booked.id, { proposed_time: WED });
    expect(proposed.status).toBe('PENDING_RESCHEDULE_CONFIRMATION');
    expect(proposed.reschedule_proposed_by).toBe(riserAccId);
    expect(proposed.scheduled_at).toBe(new Date(MON).toISOString());
  });

  it('the other party accepting a proposed alternative time confirms the session', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await rescheduleSession(ctx(lifterAId, 'discover', 'lifter'), booked.id, { proposed_time: WED });
    const result = await respondToReschedule(ctx(riserAccId), booked.id, 'accept');
    expect(result.session.status).toBe('SCHEDULED');
    expect(result.session.scheduled_at).toBe(new Date(WED).toISOString());
    expect(result.session.proposed_alternative_at).toBeNull();
    expect(result.session.reschedule_proposed_by).toBeNull();
    expect(result.session.video_room_id).toBeTruthy();
  });

  it('a Lifter can accept a Riser-proposed alternative time', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await rescheduleSession(ctx(riserAccId), booked.id, { proposed_time: WED });
    const result = await respondToReschedule(ctx(lifterAId, 'discover', 'lifter'), booked.id, 'accept');
    expect(result.session.status).toBe('SCHEDULED');
    expect(result.session.scheduled_at).toBe(new Date(WED).toISOString());
  });

  it('the other party rejecting the proposed alternative time cancels the session and returns alternatives', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await rescheduleSession(ctx(lifterAId, 'discover', 'lifter'), booked.id, { proposed_time: WED });
    const result = await respondToReschedule(ctx(riserAccId), booked.id, 'reject');
    expect(result.session.status).toBe('CANCELLED');
    expect(result.alternatives.map((a) => a.lifter_id)).toContain(lifterBId);
  });

  it('the proposer cannot respond to their own proposed reschedule', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await rescheduleSession(ctx(lifterAId, 'discover', 'lifter'), booked.id, { proposed_time: WED });
    await expect(
      respondToReschedule(ctx(lifterAId, 'discover', 'lifter'), booked.id, 'accept'),
    ).rejects.toBeInstanceOf(SessionForbiddenError);
  });

  it('a non-participant cannot respond to a proposed reschedule', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await rescheduleSession(ctx(lifterAId, 'discover', 'lifter'), booked.id, { proposed_time: WED });
    await expect(
      respondToReschedule(ctx(lifterBId, 'discover', 'lifter'), booked.id, 'accept'),
    ).rejects.toBeInstanceOf(SessionForbiddenError);
  });

  it('response-expiry sweep auto-expires an unanswered PENDING request past its deadline', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    // Force the deadline into the past — bookSession sets it via config, not overridable per-call.
    await pool.query(`UPDATE sessions SET response_deadline = now() - interval '1 hour' WHERE id = $1`, [booked.id]);
    const result = await runSessionResponseExpirySweep();
    expect(result.expired).toBeGreaterThanOrEqual(1);
    const after = await getSessionForUser(ctx(riserAccId), booked.id);
    expect(after.status).toBe('EXPIRED');
  });

  it('response-expiry sweep leaves untouched PENDING requests still within their window', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const result = await runSessionResponseExpirySweep();
    expect(result.expired).toBe(0);
    const after = await getSessionForUser(ctx(riserAccId), booked.id);
    expect(after.status).toBe('PENDING');
  });

  it('getLifterSessionRequests returns pending requests with a Riser snapshot, ordered by response deadline', async () => {
    const first = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const second = await bookSession(ctx(riserFreeId, 'accelerate'), { offering_id: offeringAId, proposed_time: WED });
    // Make `second` due sooner than `first` so ascending response_deadline order is verifiable.
    await pool.query(`UPDATE sessions SET response_deadline = now() + interval '1 hour' WHERE id = $1`, [second.id]);
    await pool.query(`UPDATE sessions SET response_deadline = now() + interval '2 hours' WHERE id = $1`, [first.id]);

    const requests = await getLifterSessionRequests(lifterAId);
    expect(requests.map((r) => r.session_id)).toEqual([second.id, first.id]);
    expect(requests[0]!.riser.user_id).toBe(riserFreeId);
    expect(requests[0]!.riser.name).toBe('bk-riserFree');
    expect(requests[0]!.topic).toBe('Mock Interview');
    // Neither test riser has stated skills/role-resolution data, so no meaningful
    // match score exists — `match: null`, not a fabricated number.
    expect(requests[0]!.match).toBeNull();
  });

  it('getLifterSessionRequests only returns the caller\'s own PENDING requests, empty array when none', async () => {
    const requests = await getLifterSessionRequests(lifterBId);
    expect(requests).toEqual([]);
  });

  it('lists the caller\'s own sessions, newest first', async () => {
    const a = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const b = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: WED });
    const mine = await listSessions(ctx(riserAccId), q());
    const ids = mine.sessions.map((s) => s.id);
    expect(ids).toContain(a.id);
    expect(ids).toContain(b.id);
    expect(mine.total).toBe(2);
    expect(mine.page).toBe(1);
    // Every returned row must involve the caller.
    expect(mine.sessions.every((s) => s.riser_id === riserAccId || s.lifter_id === riserAccId)).toBe(true);
  });

  it('filters the list by status', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await transitionSession('accept', booked.id, ctx(lifterAId, 'discover', 'lifter'));
    await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: WED }); // stays PENDING

    const pending = await listSessions(ctx(riserAccId), q({ status: 'PENDING' }));
    expect(pending.sessions.every((s) => s.status === 'PENDING')).toBe(true);
    expect(pending.sessions.some((s) => s.id === booked.id)).toBe(false);

    const accepted = await listSessions(ctx(riserAccId), q({ status: 'ACCEPTED' }));
    expect(accepted.sessions.map((s) => s.id)).toContain(booked.id);
  });

  it('filters the list by role (lifter sees the same row as the riser)', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    const asLifter = await listSessions(ctx(lifterAId, 'discover', 'lifter'), q({ role: 'lifter' }));
    expect(asLifter.sessions.map((s) => s.id)).toContain(booked.id);
    // The lifter is the lifter on all of their rows.
    expect(asLifter.sessions.every((s) => s.lifter_id === lifterAId)).toBe(true);
  });

  it('paginates: page size caps rows, total reflects the full match', async () => {
    await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: WED });

    const page1 = await listSessions(ctx(riserAccId), q({ page: 1, limit: 1 }));
    expect(page1.sessions).toHaveLength(1);
    expect(page1.total).toBe(2);
    expect(page1.limit).toBe(1);
    expect(page1.total_pages).toBe(2); // ceil(2 / 1)

    const page2 = await listSessions(ctx(riserAccId), q({ page: 2, limit: 1 }));
    expect(page2.sessions).toHaveLength(1);
    // Different row from page 1 (newest-first ordering).
    expect(page2.sessions[0]!.id).not.toBe(page1.sessions[0]!.id);

    const page3 = await listSessions(ctx(riserAccId), q({ page: 3, limit: 1 }));
    expect(page3.sessions).toHaveLength(0);
    expect(page3.total).toBe(2);
  });

  it('computes the other party relative to the caller', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });

    // Riser viewing → other party is the lifter.
    const asRiser = await listSessions(ctx(riserAccId), q({ role: 'riser' }));
    expect(asRiser.sessions[0]!.other_party.user_id).toBe(lifterAId);
    expect(asRiser.sessions[0]!.other_party.role).toBe('lifter');
    expect(asRiser.sessions[0]!.other_party.title).toBe('Engineer, BigCo'); // from the seeded profile

    // Lifter viewing the SAME row → other party is the riser.
    const asLifter = await getSessionForUser(ctx(lifterAId, 'discover', 'lifter'), booked.id);
    expect(asLifter.other_party.user_id).toBe(riserAccId);
    expect(asLifter.other_party.role).toBe('riser');
  });

  it('gets a single session for a participant; 403/404 otherwise', async () => {
    const booked = await bookSession(ctx(riserAccId), { offering_id: offeringAId, proposed_time: MON });
    // Riser (participant) can read it; other party is the lifter.
    const seen = await getSessionForUser(ctx(riserAccId), booked.id);
    expect(seen.id).toBe(booked.id);
    expect(seen.other_party.user_id).toBe(lifterAId);
    // Lifter (participant) can read it.
    expect((await getSessionForUser(ctx(lifterAId, 'discover', 'lifter'), booked.id)).id).toBe(booked.id);
    // A non-participant is forbidden.
    await expect(
      getSessionForUser(ctx(riserFreeId, 'accelerate'), booked.id),
    ).rejects.toBeInstanceOf(SessionForbiddenError);
    // Unknown id is not found.
    await expect(
      getSessionForUser(ctx(riserAccId), '00000000-0000-0000-0000-000000000000'),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('rejects booking your own offering', async () => {
    await expect(
      bookSession(ctx(lifterAId, 'accelerate', 'both'), { offering_id: offeringAId, proposed_time: MON }),
    ).rejects.toBeInstanceOf(BookingValidationError);
  });
});
