import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { recordSkillSearchEvents, getSkillsInDemand } from '../../services/skills-demand.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const d = HAS_DB ? describe : describe.skip;

let pool: import('pg').Pool;

d('skills in demand (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });

    const mkSkill = async (key: string, label: string) =>
      pool.query(
        `INSERT INTO skills (key, label, category) VALUES ($1, $2, 'test')
         ON CONFLICT (key) DO UPDATE SET label = EXCLUDED.label`,
        [key, label],
      );

    await mkSkill('sid_data_analytics', 'Data Analytics');
    await mkSkill('sid_ai_ml', 'AI/ML Products');
    await mkSkill('sid_unused', 'Never Searched');
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(
        `DELETE FROM skill_search_events WHERE skill_key IN ('sid_data_analytics','sid_ai_ml','sid_unused')`,
      );
      await pool.query(`DELETE FROM skills WHERE key IN ('sid_data_analytics','sid_ai_ml','sid_unused')`);
      await pool.end();
    }
  });

  it('does nothing for an empty skill list (no-op, no error)', async () => {
    await expect(recordSkillSearchEvents([])).resolves.toBeUndefined();
  });

  it('records one event per skill key, and getSkillsInDemand ranks by count desc', async () => {
    await recordSkillSearchEvents(['sid_data_analytics', 'sid_ai_ml']);
    await recordSkillSearchEvents(['sid_data_analytics']);
    await recordSkillSearchEvents(['sid_data_analytics']);

    const result = await getSkillsInDemand(10);
    const dataAnalytics = result.find((r) => r.skill_key === 'sid_data_analytics');
    const aiMl = result.find((r) => r.skill_key === 'sid_ai_ml');

    expect(dataAnalytics?.search_count).toBe(3);
    expect(dataAnalytics?.label).toBe('Data Analytics');
    expect(aiMl?.search_count).toBe(1);
    expect(result.findIndex((r) => r.skill_key === 'sid_data_analytics')).toBeLessThan(
      result.findIndex((r) => r.skill_key === 'sid_ai_ml'),
    );
  });

  it('never returns a skill with zero search events', async () => {
    const result = await getSkillsInDemand(10);
    expect(result.find((r) => r.skill_key === 'sid_unused')).toBeUndefined();
  });

  it('respects the limit parameter', async () => {
    const result = await getSkillsInDemand(1);
    expect(result).toHaveLength(1);
  });
});
