import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { recommendRisersForLifter, getRecommendedRisersForLifter } from '../../services/riser-match.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterId = '';
let matchingRiserId = '';
let partialMatchRiserId = '';
let noOverlapRiserId = '';
let alreadySessionedRiserId = '';

d('riser-match (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });

    const mkUser = async (clerk: string, type: string) =>
      (await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4)
         ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type RETURNING id`,
        [clerk, `${clerk}@x.com`, clerk, type],
      )).rows[0].id as string;

    lifterId = await mkUser('rm-lifter', 'lifter');
    matchingRiserId = await mkUser('rm-riser-full', 'riser');
    partialMatchRiserId = await mkUser('rm-riser-partial', 'riser');
    noOverlapRiserId = await mkUser('rm-riser-none', 'riser');
    alreadySessionedRiserId = await mkUser('rm-riser-existing', 'riser');

    await pool.query(
      `INSERT INTO skills (key, label, category) VALUES ('sql','SQL','tech'), ('python','Python','tech'), ('excel','Excel','tech'), ('figma','Figma','tech')
       ON CONFLICT (key) DO NOTHING`,
    );
    await pool.query(
      `INSERT INTO lifter_skills (lifter_id, skill_key) VALUES ($1, 'sql'), ($1, 'python')`,
      [lifterId],
    );

    const mkProfile = async (userId: string, skills: string[], ambition: string | null) =>
      pool.query(
        `INSERT INTO profiles (user_id, skills, career_ambition, "current_role", current_company)
         VALUES ($1, $2::jsonb, $3, 'Analyst', 'Acme')
         ON CONFLICT (user_id) DO UPDATE SET skills = EXCLUDED.skills, career_ambition = EXCLUDED.career_ambition`,
        [userId, JSON.stringify(skills), ambition],
      );

    await mkProfile(matchingRiserId, ['sql', 'python'], 'Become a data lead');
    await mkProfile(partialMatchRiserId, ['sql', 'excel'], null);
    await mkProfile(noOverlapRiserId, ['excel', 'figma'], null);
    await mkProfile(alreadySessionedRiserId, ['sql', 'python'], null);

    await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
       VALUES ($1, $2, 'COMPLETED', 'Prior session', now() - interval '10 days')`,
      [alreadySessionedRiserId, lifterId],
    );

    await pool.query(
      `INSERT INTO peer_connect_requests (requester_id, recipient_id, status)
       VALUES ($1, $2, 'accepted')`,
      [matchingRiserId, partialMatchRiserId],
    );
  });

  afterAll(async () => {
    if (pool) {
      const ids = [lifterId, matchingRiserId, partialMatchRiserId, noOverlapRiserId, alreadySessionedRiserId];
      await pool.query(`DELETE FROM peer_connect_requests WHERE requester_id = ANY($1) OR recipient_id = ANY($1)`, [ids]);
      await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM lifter_skills WHERE lifter_id = $1`, [lifterId]);
      await pool.query(`DELETE FROM profiles WHERE user_id = ANY($1)`, [ids]);
      await pool.query(`DELETE FROM users WHERE id = ANY($1)`, [ids]);
      // Not deleting the skills catalog rows: 'sql'/'python'/'excel'/'figma'
      // are shared reference data (the insert above already tolerates them
      // pre-existing via ON CONFLICT DO NOTHING), and other tests' leftover
      // user_skills rows referencing these keys can block this delete with
      // an FK violation. Deleting global catalog rows from a per-test
      // cleanup was never this test's data to own.
      await pool.end();
    }
  });

  it('scores candidates by skill coverage, excluding zero-overlap and already-sessioned risers', async () => {
    const result = await recommendRisersForLifter(lifterId, 10);
    const riserIds = result.map((r) => r.riserId);

    expect(riserIds).toContain(matchingRiserId);
    expect(riserIds).toContain(partialMatchRiserId);
    expect(riserIds).not.toContain(noOverlapRiserId);
    expect(riserIds).not.toContain(alreadySessionedRiserId);
  });

  it('ranks full skill coverage above partial coverage', async () => {
    const result = await recommendRisersForLifter(lifterId, 10);
    const fullIdx = result.findIndex((r) => r.riserId === matchingRiserId);
    const partialIdx = result.findIndex((r) => r.riserId === partialMatchRiserId);
    expect(fullIdx).toBeLessThan(partialIdx);
    expect(result[fullIdx]!.coveredCount).toBe(2);
    expect(result[partialIdx]!.coveredCount).toBe(1);
  });

  it('returns [] when the Lifter has no skills of their own', async () => {
    const bareLifterId = (await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('rm-lifter-bare','rm-lifter-bare@x.com','rm-lifter-bare','lifter') RETURNING id`,
    )).rows[0].id as string;
    const result = await recommendRisersForLifter(bareLifterId, 10);
    expect(result).toEqual([]);
    await pool.query(`DELETE FROM users WHERE id = $1`, [bareLifterId]);
  });

  it('getRecommendedRisersForLifter hydrates cards with real bio and accepted-connection counts', async () => {
    const cards = await getRecommendedRisersForLifter(lifterId, 10);
    const full = cards.find((c) => c.riser_id === matchingRiserId);
    const partial = cards.find((c) => c.riser_id === partialMatchRiserId);

    expect(full?.bio).toBe('Become a data lead');
    expect(partial?.bio).toBe('Analyst at Acme');
    expect(full?.connections_count).toBe(1);
    expect(partial?.connections_count).toBe(1);
  });
});
