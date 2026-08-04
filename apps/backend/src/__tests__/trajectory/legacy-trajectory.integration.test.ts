import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  getLegacyTrajectory,
  updateLegacyImpactGoal,
  LegacyTrajectoryNotFoundError,
} from '../../services/trajectory.service';
import type { TrajectoryAuthContext } from '../../middleware/trajectory-auth';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterId = '';
let lifterNoRowId = '';

function ctx(userId: string): TrajectoryAuthContext {
  return { userId, clerkId: `clerk-${userId}`, plan: 'discover', userType: 'lifter' };
}

d('legacy trajectory (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const lifter = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-legacy-lifter','it-legacy-lifter@x.com','Legacy Lifter','lifter') RETURNING id`,
    );
    lifterId = lifter.rows[0].id;
    await pool.query(
      `INSERT INTO legacy_trajectories (lifter_id, status, impact_goal, stages)
       VALUES ($1, 'ready', 'Help 100 engineers switch into management', '[]'::jsonb)`,
      [lifterId],
    );

    const lifterNoRow = await pool.query(
      `INSERT INTO users (clerk_id, email, name, user_type) VALUES ('it-legacy-lifter-norow','it-legacy-lifter-norow@x.com','No Row Lifter','lifter') RETURNING id`,
    );
    lifterNoRowId = lifterNoRow.rows[0].id;
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM legacy_trajectories WHERE lifter_id = ANY($1)`, [[lifterId, lifterNoRowId]]);
      await pool.query(`DELETE FROM users WHERE clerk_id IN ('it-legacy-lifter','it-legacy-lifter-norow')`);
      await pool.end();
    }
  });

  it('updates impact_goal and leaves stages untouched', async () => {
    const before = await getLegacyTrajectory(ctx(lifterId));
    expect(before.trajectory?.stages).toEqual([]);

    await updateLegacyImpactGoal(ctx(lifterId), 'Help 500 engineers switch into management');

    const after = await getLegacyTrajectory(ctx(lifterId));
    expect(after.trajectory?.impactGoal).toBe('Help 500 engineers switch into management');
    // Stages remain the AI/Workers-team-generated content — untouched by this write.
    expect(after.trajectory?.stages).toEqual([]);
  });

  it('throws LegacyTrajectoryNotFoundError when no row exists yet (AI worker has not generated one)', async () => {
    await expect(
      updateLegacyImpactGoal(ctx(lifterNoRowId), 'A goal with nothing to attach to'),
    ).rejects.toBeInstanceOf(LegacyTrajectoryNotFoundError);
  });
});
