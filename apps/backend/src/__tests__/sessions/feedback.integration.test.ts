import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  submitFeedback,
  getLifterPublicFeedback,
  getSessionFeedback,
  FEEDBACK_WINDOW_MS,
  SubmissionWindowClosedError,
  AlreadyGaveFeedbackError,
} from '../../services/feedback.service';
import {
  SessionNotFoundError,
  SessionForbiddenError,
  InvalidTransitionError,
} from '../../services/sessions.service';
import { lifterReviewsQuerySchema } from '../../contracts/feedback';
import type { TrajectoryAuthContext } from '../../middleware/trajectory-auth';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterId = '', riserId = '', strangerId = '', offeringId = '';

function ctx(userId: string, userType: 'riser' | 'lifter' | 'both' = 'riser'): TrajectoryAuthContext {
  return { userId, clerkId: `clerk-${userId}`, plan: 'accelerate', userType };
}

const q = (over: Record<string, unknown> = {}) => lifterReviewsQuerySchema.parse(over);

// Insert a session in a chosen status with a chosen end time (ms since epoch).
// Returns the new session id.
async function makeSession(status: string, endedAtMs: number | null): Promise<string> {
  const endedAt = endedAtMs === null ? null : new Date(endedAtMs).toISOString();
  const row = await pool.query(
    `INSERT INTO sessions (riser_id, lifter_id, offering_id, status, topic, scheduled_at, ended_at)
     VALUES ($1,$2,$3,$4,'Mock Interview', now(), $5) RETURNING id`,
    [riserId, lifterId, offeringId, status, endedAt],
  );
  return row.rows[0].id as string;
}

d('session feedback (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    // Upsert, not plain INSERT: these users can't be cleanly deleted between runs
    // (DRIFT-003 — the audit_logs append-only trigger blocks the FK's ON DELETE
    // SET NULL cascade), so this fixture must tolerate already existing from a
    // prior run rather than relying on afterAll cleanup.
    const mk = async (clerk: string, type: string) =>
      (await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4)
         ON CONFLICT (clerk_id) DO UPDATE SET user_type = excluded.user_type RETURNING id`,
        [clerk, `${clerk}@x.com`, clerk, type],
      )).rows[0].id as string;

    lifterId = await mk('fb-lifter', 'lifter');
    riserId = await mk('fb-riser', 'riser');
    strangerId = await mk('fb-stranger', 'riser');

    await pool.query(
      `INSERT INTO verification_status (user_id, status) VALUES ($1,'approved')
       ON CONFLICT (user_id) DO NOTHING`,
      [lifterId],
    );
    await pool.query(
      `INSERT INTO profiles (user_id, "current_role", current_company) VALUES ($1,'Engineer','BigCo')
       ON CONFLICT (user_id) DO NOTHING`,
      [lifterId],
    );
    const existingOffering = await pool.query(
      `SELECT id FROM service_offerings WHERE lifter_id = $1 LIMIT 1`,
      [lifterId],
    );
    offeringId = existingOffering.rows[0]?.id ?? (await pool.query(
      `INSERT INTO service_offerings (lifter_id, title, category, duration_minutes, price_inr, description, delivery_format)
       VALUES ($1,'Mock Interview','mock_interview',60,1000,'d','video_call') RETURNING id`,
      [lifterId],
    )).rows[0].id;
  });

  beforeEach(async () => {
    await pool.query(`DELETE FROM session_feedback WHERE subject_id = ANY($1)`, [[lifterId, riserId]]);
    await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it('riser feedback is stored and appears in the public reviews list', async () => {
    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    const view = await submitFeedback(ctx(riserId), sid, 'riser', {
      rating: 5,
      comment: 'Great session',
      outcome_tags: ['helpful', 'actionable_advice'],
    });
    expect(view.rating).toBe(5);
    expect(view.author_name).toBe('fb-riser');

    const reviews = await getLifterPublicFeedback(lifterId, q());
    expect(reviews.total).toBe(1);
    expect(reviews.reviews[0]!.comment).toBe('Great session');
    expect(reviews.reviews[0]!.outcome_tags).toEqual(['helpful', 'actionable_advice']);
  });

  it('lifter feedback is stored but NEVER appears in the public reviews list', async () => {
    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    await submitFeedback(ctx(lifterId, 'lifter'), sid, 'lifter', { rating: 4, mentee_prepared: true });

    // The lifter is the *subject* of no public review here; they authored private feedback.
    const reviewsAboutRiser = await getLifterPublicFeedback(riserId, q());
    expect(reviewsAboutRiser.total).toBe(0); // author_role='lifter' is filtered out
    const reviewsAboutLifter = await getLifterPublicFeedback(lifterId, q());
    expect(reviewsAboutLifter.total).toBe(0);
  });

  it('both sides may leave feedback on the same session (one row each)', async () => {
    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    await submitFeedback(ctx(riserId), sid, 'riser', { rating: 5 });
    await submitFeedback(ctx(lifterId, 'lifter'), sid, 'lifter', { rating: 5, mentee_prepared: false });
    const reviews = await getLifterPublicFeedback(lifterId, q());
    expect(reviews.total).toBe(1); // only the riser→lifter row is public
  });

  it('rejects feedback on a session that is not COMPLETED', async () => {
    const sid = await makeSession('SCHEDULED', null);
    await expect(
      submitFeedback(ctx(riserId), sid, 'riser', { rating: 5 }),
    ).rejects.toBeInstanceOf(InvalidTransitionError);
  });

  it('rejects a non-participant, and the wrong side for the endpoint', async () => {
    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    // A stranger who is neither the riser nor the lifter.
    await expect(
      submitFeedback(ctx(strangerId), sid, 'riser', { rating: 5 }),
    ).rejects.toBeInstanceOf(SessionForbiddenError);
    // The lifter hitting the riser endpoint (wrong side).
    await expect(
      submitFeedback(ctx(lifterId, 'lifter'), sid, 'riser', { rating: 5 }),
    ).rejects.toBeInstanceOf(SessionForbiddenError);
  });

  it('accepts feedback just inside the 72h window and rejects it just outside', async () => {
    const inside = await makeSession('COMPLETED', Date.now() - (FEEDBACK_WINDOW_MS - 60 * 60 * 1000)); // 71h ago
    const view = await submitFeedback(ctx(riserId), inside, 'riser', { rating: 4 });
    expect(view.rating).toBe(4);

    const outside = await makeSession('COMPLETED', Date.now() - (FEEDBACK_WINDOW_MS + 60 * 60 * 1000)); // 73h ago
    await expect(
      submitFeedback(ctx(riserId), outside, 'riser', { rating: 4 }),
    ).rejects.toBeInstanceOf(SubmissionWindowClosedError);
  });

  it('rejects a second feedback from the same side on the same session', async () => {
    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    await submitFeedback(ctx(riserId), sid, 'riser', { rating: 5 });
    await expect(
      submitFeedback(ctx(riserId), sid, 'riser', { rating: 3 }),
    ).rejects.toBeInstanceOf(AlreadyGaveFeedbackError);
  });

  it('lets each participant see both sides of a session\'s feedback, caller-relative', async () => {
    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    await submitFeedback(ctx(riserId), sid, 'riser', { rating: 5, comment: 'riser→lifter' });
    await submitFeedback(ctx(lifterId, 'lifter'), sid, 'lifter', {
      rating: 4, comment: 'lifter→riser', mentee_prepared: true,
    });

    // Riser: gave the riser→lifter row, received the lifter→riser row.
    const asRiser = await getSessionFeedback(ctx(riserId), sid);
    expect(asRiser.given?.comment).toBe('riser→lifter');
    expect(asRiser.received?.comment).toBe('lifter→riser');

    // Lifter sees the mirror image of the same two rows.
    const asLifter = await getSessionFeedback(ctx(lifterId, 'lifter'), sid);
    expect(asLifter.given?.comment).toBe('lifter→riser');
    expect(asLifter.received?.comment).toBe('riser→lifter');
  });

  it('returns null sides when a party has not left feedback yet', async () => {
    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    await submitFeedback(ctx(riserId), sid, 'riser', { rating: 5 });
    const asRiser = await getSessionFeedback(ctx(riserId), sid);
    expect(asRiser.given).not.toBeNull();
    expect(asRiser.received).toBeNull(); // lifter hasn't left feedback
  });

  it('forbids a non-participant from viewing session feedback, 404 for unknown', async () => {
    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    await expect(
      getSessionFeedback(ctx(strangerId), sid),
    ).rejects.toBeInstanceOf(SessionForbiddenError);
    await expect(
      getSessionFeedback(ctx(riserId), '00000000-0000-0000-0000-000000000000'),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it('paginates the reviews list, newest first', async () => {
    // Three completed sessions, each with one riser review.
    for (let i = 0; i < 3; i++) {
      const sid = await makeSession('COMPLETED', Date.now() - 60_000);
      await submitFeedback(ctx(riserId), sid, 'riser', { rating: (i % 5) + 1, comment: `r${i}` });
    }
    const page1 = await getLifterPublicFeedback(lifterId, q({ page: 1, limit: 2 }));
    expect(page1.reviews).toHaveLength(2);
    expect(page1.total).toBe(3);
    expect(page1.total_pages).toBe(2);

    const page2 = await getLifterPublicFeedback(lifterId, q({ page: 2, limit: 2 }));
    expect(page2.reviews).toHaveLength(1);
  });

  it('persists result_tags on riser feedback and mentee_prepared on lifter feedback', async () => {
    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    const riserView = await submitFeedback(ctx(riserId), sid, 'riser', {
      rating: 5,
      result_tags: ['got_job_offer', 'gained_clarity'],
    });
    expect(riserView.result_tags).toEqual(['got_job_offer', 'gained_clarity']);
    expect(riserView.mentee_prepared).toBeNull();

    const lifterView = await submitFeedback(ctx(lifterId, 'lifter'), sid, 'lifter', {
      rating: 4,
      mentee_prepared: true,
    });
    expect(lifterView.mentee_prepared).toBe(true);
    expect(lifterView.result_tags).toEqual([]);

    const reviews = await getLifterPublicFeedback(lifterId, q());
    expect(reviews.reviews[0]!.result_tags).toEqual(['got_job_offer', 'gained_clarity']);
  });

  it('recomputes the Lifter\'s rating_avg/rating_count from riser reviews only', async () => {
    const rating1 = async (rating: number) => {
      const sid = await makeSession('COMPLETED', Date.now() - 60_000);
      await submitFeedback(ctx(riserId), sid, 'riser', { rating });
      return sid;
    };

    await rating1(4);
    let profile = await pool.query(`SELECT rating_avg, rating_count FROM profiles WHERE user_id = $1`, [lifterId]);
    expect(Number(profile.rows[0].rating_avg)).toBe(4);
    expect(profile.rows[0].rating_count).toBe(1);

    const sid2 = await makeSession('COMPLETED', Date.now() - 60_000);
    await submitFeedback(ctx(riserId), sid2, 'riser', { rating: 2 });
    profile = await pool.query(`SELECT rating_avg, rating_count FROM profiles WHERE user_id = $1`, [lifterId]);
    expect(Number(profile.rows[0].rating_avg)).toBe(3); // (4+2)/2
    expect(profile.rows[0].rating_count).toBe(2);

    // A lifter-authored review about the riser must NOT move the lifter's own rating.
    const sid3 = await makeSession('COMPLETED', Date.now() - 60_000);
    await submitFeedback(ctx(lifterId, 'lifter'), sid3, 'lifter', { rating: 1, mentee_prepared: false });
    profile = await pool.query(`SELECT rating_avg, rating_count FROM profiles WHERE user_id = $1`, [lifterId]);
    expect(profile.rows[0].rating_count).toBe(2);
  });

  it('anonymizes the public reviewer name to first name only, keeps the full name for participants', async () => {
    const twoWordRiser = (await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,'riser')
       ON CONFLICT (clerk_id) DO UPDATE SET name = excluded.name RETURNING id`,
      ['fb-riser-fullname', 'fb-riser-fullname@x.com', 'Jordan Rivera'],
    )).rows[0].id as string;

    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    await pool.query(`UPDATE sessions SET riser_id = $1 WHERE id = $2`, [twoWordRiser, sid]);

    await submitFeedback(ctx(twoWordRiser), sid, 'riser', { rating: 5 });

    const reviews = await getLifterPublicFeedback(lifterId, q());
    expect(reviews.reviews[0]!.author_name).toBe('Jordan');

    const asRiser = await getSessionFeedback(ctx(twoWordRiser), sid);
    expect(asRiser.given?.author_name).toBe('Jordan Rivera');
  });

  it('includes the session\'s own date, not the feedback row\'s created_at', async () => {
    const endedAtMs = Date.now() - 2 * 60 * 60 * 1000; // 2h ago
    const sid = await makeSession('COMPLETED', endedAtMs);
    const view = await submitFeedback(ctx(riserId), sid, 'riser', { rating: 5 });
    expect(new Date(view.session_date).getTime()).toBe(endedAtMs);
  });
});
