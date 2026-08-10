import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getLifterRisers } from '../../services/sessions.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;
let lifterId = '';
let riserAId = '';
let riserBId = '';

d('my risers (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    const mk = async (clerk: string, type: string) =>
      (await pool.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4)
         ON CONFLICT (clerk_id) DO UPDATE SET user_type = EXCLUDED.user_type RETURNING id`,
        [clerk, `${clerk}@x.com`, clerk, type],
      )).rows[0].id as string;

    lifterId = await mk('myrisers-lifter', 'lifter');
    riserAId = await mk('myrisers-riserA', 'riser'); // 2 completed sessions + a trajectory (1/2 milestones done)
    riserBId = await mk('myrisers-riserB', 'riser'); // 1 completed session, no trajectory at all

    for (let i = 0; i < 2; i++) {
      await pool.query(
        `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
         VALUES ($1,$2,'COMPLETED','Mock Interview', now() - interval '${i + 1} days')`,
        [riserAId, lifterId],
      );
    }
    await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
       VALUES ($1,$2,'COMPLETED','Resume Review', now() - interval '5 days')`,
      [riserBId, lifterId],
    );
    // A pending (non-completed) session for riserB must not affect the completed session_count.
    await pool.query(
      `INSERT INTO sessions (riser_id, lifter_id, status, topic, scheduled_at)
       VALUES ($1,$2,'PENDING','Follow-up',now() + interval '7 days')`,
      [riserBId, lifterId],
    );

    const traj = await pool.query(
      `INSERT INTO user_trajectories (user_id, status) VALUES ($1,'ready') RETURNING id`,
      [riserAId],
    );
    const trajectoryId = traj.rows[0].id;
    const stage = await pool.query(
      `INSERT INTO trajectory_stages (trajectory_id, stage_number, name, timeline_label, milestone_count)
       VALUES ($1,1,'Stage 1','0-3 months',2) RETURNING id`,
      [trajectoryId],
    );
    const stageId = stage.rows[0].id;
    await pool.query(
      `INSERT INTO trajectory_milestones (stage_id, trajectory_id, milestone_order, name, rationale, career_value_inr, status)
       VALUES ($1,$2,1,'Milestone 1','because',100000,'done')`,
      [stageId, trajectoryId],
    );
    await pool.query(
      `INSERT INTO trajectory_milestones (stage_id, trajectory_id, milestone_order, name, rationale, career_value_inr, status)
       VALUES ($1,$2,2,'Milestone 2','because',100000,'not_started')`,
      [stageId, trajectoryId],
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM trajectory_milestones WHERE trajectory_id IN (SELECT id FROM user_trajectories WHERE user_id = $1)`, [riserAId]);
      await pool.query(`DELETE FROM trajectory_stages WHERE trajectory_id IN (SELECT id FROM user_trajectories WHERE user_id = $1)`, [riserAId]);
      await pool.query(`DELETE FROM user_trajectories WHERE user_id = $1`, [riserAId]);
      await pool.query(`DELETE FROM sessions WHERE lifter_id = $1`, [lifterId]);
      await pool.end();
    }
  });

  it('lists distinct risers with >=1 completed session, most recent session first', async () => {
    const result = await getLifterRisers(lifterId, { page: 1, limit: 20 });
    expect(result.total).toBe(2);
    expect(result.risers.map((r) => r.riser_id)).toEqual([riserAId, riserBId]);
  });

  it('counts only COMPLETED sessions toward session_count', async () => {
    const result = await getLifterRisers(lifterId, { page: 1, limit: 20 });
    const riserB = result.risers.find((r) => r.riser_id === riserBId);
    expect(riserB?.session_count).toBe(1); // the PENDING follow-up doesn't count
    const riserA = result.risers.find((r) => r.riser_id === riserAId);
    expect(riserA?.session_count).toBe(2);
  });

  it("reports each Riser's current milestone completion, null when no trajectory exists", async () => {
    const result = await getLifterRisers(lifterId, { page: 1, limit: 20 });
    const riserA = result.risers.find((r) => r.riser_id === riserAId);
    expect(riserA?.milestones_done).toBe(1);
    expect(riserA?.milestones_total).toBe(2);

    const riserB = result.risers.find((r) => r.riser_id === riserBId);
    expect(riserB?.milestones_done).toBeNull();
    expect(riserB?.milestones_total).toBeNull();
  });

  it('paginates', async () => {
    const page1 = await getLifterRisers(lifterId, { page: 1, limit: 1 });
    expect(page1.risers).toHaveLength(1);
    expect(page1.totalPages).toBe(2);

    const page2 = await getLifterRisers(lifterId, { page: 2, limit: 1 });
    expect(page2.risers).toHaveLength(1);
    expect(page1.risers[0]?.riser_id).not.toBe(page2.risers[0]?.riser_id);
  });

  it('returns an empty list for a lifter with no completed sessions', async () => {
    const result = await getLifterRisers('00000000-0000-0000-0000-000000000000', { page: 1, limit: 20 });
    expect(result.risers).toEqual([]);
    expect(result.total).toBe(0);
  });
});
