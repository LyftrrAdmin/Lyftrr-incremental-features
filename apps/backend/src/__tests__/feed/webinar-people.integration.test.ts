import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';

import { webinarsRouter } from '../../routes/webinars';
import type { NetworkPerson, WebinarPeopleResult } from '../../services/webinar-people.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const RUN = `${Date.now().toString(36)}p`;

let pool: import('pg').Pool;
const ids: Record<string, string> = {};

const app = express();
app.use(express.json());
app.use('/api/webinars', webinarsRouter);

const people = async (user: string, query = '?limit=20') => {
  const res = await request(app).get(`/api/webinars/people${query}`).set('x-lyftrr-test-user-id', ids[user]!);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as WebinarPeopleResult;
};

/** Only this run's users: a shared test database may hold other people. */
const mineOnly = (list: NetworkPerson[]) => list.filter((p) => Object.values(ids).includes(p.id));
const find = (list: NetworkPerson[], key: string) => list.find((p) => p.id === ids[key]);

async function mkUser(key: string, type: 'riser' | 'lifter', profile?: { role?: string; company?: string; skills?: string[]; industry?: string; target?: string }) {
  const r = await pool.query(
    `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4) RETURNING id`,
    [`it-ppl-${RUN}-${key}`, `it-ppl-${RUN}-${key}@x.com`, `People ${key}`, type],
  );
  ids[key] = r.rows[0].id;
  if (profile) {
    await pool.query(
      `INSERT INTO profiles (user_id, "current_role", current_company, skills, industry, target_role) VALUES ($1,$2,$3,$4,$5,$6)`,
      [ids[key], profile.role ?? null, profile.company ?? null, JSON.stringify(profile.skills ?? []), profile.industry ?? null, profile.target ?? null],
    );
  }
}

async function mkWebinar(key: string, host: string, attendees: string[], status = 'published') {
  const r = await pool.query(
    `INSERT INTO webinars (host_id, title, slug, description, starts_at, duration_minutes, status)
     VALUES ($1,$2,$3,'A session used by the people tests.', now() + interval '2 days', 60, $4) RETURNING id`,
    [ids[host], `${key} ${RUN}`, status === 'draft' ? null : `${key}-${RUN}`, status],
  );
  for (const a of attendees) {
    await pool.query(
      `INSERT INTO webinar_registrations (webinar_id, user_id, email, name, join_token) VALUES ($1,$2,$3,$4,$5)`,
      [r.rows[0].id, ids[a], `${a}-${key}-${RUN}@x.com`, `People ${a}`, `tok-${key}-${a}-${RUN}-0000000000`],
    );
  }
  // A guest (no account) must never be suggested.
  await pool.query(
    `INSERT INTO webinar_registrations (webinar_id, email, name, join_token) VALUES ($1,$2,'Guest',$3)`,
    [r.rows[0].id, `guest-${key}-${RUN}@x.com`, `tok-${key}-guest-${RUN}-0000000000`],
  );
}

const connect = (from: string, to: string, status: 'pending' | 'accepted' | 'declined') =>
  pool.query(`INSERT INTO peer_connect_requests (requester_id, recipient_id, status) VALUES ($1,$2,$3)`, [ids[from], ids[to], status]);

describe.skipIf(!HAS_DB)('webinar people (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    await mkUser('me', 'riser', { role: 'Data Analyst', company: 'Acme', skills: ['python', 'data_analysis'], industry: 'TECH', target: 'Data Scientist' });
    await mkUser('speaker', 'lifter', { role: 'Principal Engineer', company: 'Acme' });
    await mkUser('twin', 'riser', { role: 'Analyst', company: 'Orbit', skills: ['python', 'data_analysis'], industry: 'TECH', target: 'data scientist' });
    await mkUser('fellow', 'riser', { role: 'Designer', company: 'Orbit' });
    await mkUser('pendingOne', 'riser', { role: 'Product Manager' });
    await mkUser('friend', 'riser', { role: 'Developer' });
    await mkUser('declined', 'riser', { role: 'Developer' });
    await mkUser('blank', 'riser');
    await mkUser('outsider', 'riser', { role: 'Accountant' });
    await mkUser('banned', 'riser', { role: 'Developer', skills: ['python'] });
    await pool.query(`UPDATE users SET account_status = 'suspended' WHERE id = $1`, [ids['banned']]);

    await mkWebinar('joined', 'speaker', ['me', 'fellow', 'pendingOne', 'friend', 'declined', 'blank', 'banned']);
    await mkWebinar('draft', 'speaker', ['me', 'outsider'], 'draft');

    await connect('me', 'pendingOne', 'pending');
    await connect('me', 'friend', 'accepted');
    await connect('declined', 'me', 'declined');
    await connect('friend', 'fellow', 'accepted');

    const { getRedisClient } = await import('../../lib/redis');
    await getRedisClient().del(`riser:${ids['me']}:peer_scores`);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM webinars WHERE host_id = ANY($1)`, [Object.values(ids)]);
      await pool.query(`DELETE FROM peer_connect_requests WHERE requester_id = ANY($1) OR recipient_id = ANY($1)`, [Object.values(ids)]);
      await pool.query(`DELETE FROM users WHERE clerk_id LIKE $1`, [`it-ppl-${RUN}-%`]);
      await pool.end();
    }
    const { getRedisClient, closeRedisClient } = await import('../../lib/redis');
    await getRedisClient().del(`riser:${ids['me']}:peer_scores`);
    const { getPeerMatchCacheQueue } = await import('../../workers/peer-match-cache.queue');
    await Promise.allSettled([getPeerMatchCacheQueue().close()]);
    await closeRedisClient();
  });

  it('requires sign-in and a sane limit', async () => {
    expect((await request(app).get('/api/webinars/people')).status).toBe(401);
    const res = await request(app).get('/api/webinars/people?limit=500').set('x-lyftrr-test-user-id', ids['me']!);
    expect(res.status).toBe(400);
  });

  it('lists the host and fellow registrants, leaving out connected, declined, guests and drafts', async () => {
    const { webinar_people: list } = await people('me');
    expect(mineOnly(list).map((p) => p.name).sort()).toEqual(['People blank', 'People fellow', 'People pendingOne', 'People speaker']);
    expect(list.some((p) => p.name === 'Guest')).toBe(false);
    expect(find(list, 'speaker')!.webinar).toMatchObject({ kind: 'your_host', webinar_slug: `joined-${RUN}` });
    expect(find(list, 'fellow')!.webinar!.kind).toBe('co_attendee');
  });

  it('returns card details and the right actions, and never contact details', async () => {
    const { webinar_people: list } = await people('me');
    expect(find(list, 'fellow')).toMatchObject({
      current_role: 'Designer', current_company: 'Orbit', connections_count: 1, connect_status: 'none', can_connect: true,
    });
    expect(find(list, 'pendingOne')!.connect_status).toBe('pending_sent');
    expect(find(list, 'speaker')!.can_connect).toBe(false);
    for (const p of list) expect(Object.keys(p)).not.toContain('email');
  });

  it('suggests similar journeys once, only for people with an occupation', async () => {
    const res = await people('me');
    const journey = res.journey_people;
    expect(find(journey, 'twin')).toMatchObject({ shared_skills: ['python', 'data_analysis'], same_industry: true, shared_target_role: 'data scientist' });
    expect(find(journey, 'twin')!.match_score).toBeGreaterThan(find(journey, 'outsider')?.match_score ?? 0);
    expect(find(journey, 'friend')).toBeUndefined();
    expect(find(journey, 'declined')).toBeUndefined();
    expect(find(journey, 'blank')).toBeUndefined();
    const shown = new Set(res.webinar_people.map((p) => p.id));
    expect(journey.filter((p) => shown.has(p.id))).toEqual([]);
  });

  it('never suggests a suspended account', async () => {
    const res = await people('me');
    expect(find(res.webinar_people, 'banned')).toBeUndefined();
    expect(find(res.journey_people, 'banned')).toBeUndefined();
  });

  it('tells a host who registered, and gives a Lifter no journey list', async () => {
    const res = await people('speaker');
    expect(find(res.webinar_people, 'fellow')!.webinar!.kind).toBe('registered_for_yours');
    expect(res.journey_people).toEqual([]);
  });
});
