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

    const mk = async (clerk: string, type: string) =>
      (await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4) RETURNING id`,
        [clerk, `${clerk}@x.com`, clerk, type],
      )).rows[0].id as string;

    lifterId = await mk('fb-lifter', 'lifter');
    riserId = await mk('fb-riser', 'riser');
    strangerId = await mk('fb-stranger', 'riser');

    await pool.query(`INSERT INTO verification_status (user_id, status) VALUES ($1,'approved')`, [lifterId]);
    await pool.query(
      `INSERT INTO profiles (user_id, "current_role", current_company) VALUES ($1,'Engineer','BigCo')`,
      [lifterId],
    );
    offeringId = (await pool.query(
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
    await submitFeedback(ctx(lifterId, 'lifter'), sid, 'lifter', { rating: 4 });

    // The lifter is the *subject* of no public review here; they authored private feedback.
    const reviewsAboutRiser = await getLifterPublicFeedback(riserId, q());
    expect(reviewsAboutRiser.total).toBe(0); // author_role='lifter' is filtered out
    const reviewsAboutLifter = await getLifterPublicFeedback(lifterId, q());
    expect(reviewsAboutLifter.total).toBe(0);
  });

  it('both sides may leave feedback on the same session (one row each)', async () => {
    const sid = await makeSession('COMPLETED', Date.now() - 60_000);
    await submitFeedback(ctx(riserId), sid, 'riser', { rating: 5 });
    await submitFeedback(ctx(lifterId, 'lifter'), sid, 'lifter', { rating: 5 });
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
    await submitFeedback(ctx(lifterId, 'lifter'), sid, 'lifter', { rating: 4, comment: 'lifter→riser' });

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
});
