import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.hoisted(() => {
  process.env['FEED_NEW_ACCOUNT_DAYS'] = '0';
  process.env['WEBINAR_MAX_UPCOMING_PER_HOST'] = '12';
  process.env['WEBINAR_JOIN_EARLY_MINUTES'] = '15';
});

import { webinarsRouter } from '../../routes/webinars';
import { resetContentLimiters } from '../../middleware/content-rate-limit';
import { adminActOnWebinar } from '../../services/webinar.service';
import { adminCreateRestriction, adminLiftRestriction } from '../../services/feed-admin.service';
import { sendWebinarFollowups, sendWebinarReminders } from '../../services/webinar-reminders.service';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const RUN = Date.now().toString(36);

let pool: import('pg').Pool;
const ids: Record<string, string> = {};

const app = express();
app.use(express.json());
app.use('/api/webinars', webinarsRouter);

const as = (user: string | null) => {
  const h = (r: request.Test) => (user ? r.set('x-lyftrr-test-user-id', ids[user]!) : r);
  return {
    get: (url: string) => h(request(app).get(url)),
    post: (url: string, body?: object) => h(request(app).post(url)).send(body ?? {}),
    patch: (url: string, body?: object) => h(request(app).patch(url)).send(body ?? {}),
  };
};

async function mkUser(key: string, type: 'riser' | 'lifter', admin = false) {
  const r = await pool.query(
    `INSERT INTO users (clerk_id, email, name, user_type, is_admin) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [`it-web-${RUN}-${key}`, `it-web-${RUN}-${key}@x.com`, `Web ${key}`, type, admin],
  );
  ids[key] = r.rows[0].id;
}

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const body = (over: Record<string, unknown> = {}) => ({
  title: `Intro to SQL window functions ${RUN}`,
  description: 'A practical one hour session on window functions with live examples and Q&A.',
  starts_at: inHours(48),
  duration_minutes: 60,
  join_url: 'https://meet.example.com/abc-defg',
  tags: ['sql'],
  ...over,
});

async function mkPublished(user: string, over: Record<string, unknown> = {}) {
  const c = await as(user).post('/api/webinars', body(over));
  expect(c.status, JSON.stringify(c.body)).toBe(201);
  const p = await as(user).post(`/api/webinars/${c.body.id}/publish`);
  expect(p.status, JSON.stringify(p.body)).toBe(200);
  return p.body as { id: string; slug: string; viewer: { can_join: boolean } };
}

async function waitFor<T>(fn: () => Promise<T | undefined | false>, ms = 3000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe.skipIf(!HAS_DB)('webinars (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    await mkUser('host', 'lifter');
    await mkUser('host2', 'lifter');
    await mkUser('pending', 'lifter');
    await mkUser('riser', 'riser');
    await mkUser('riser2', 'riser');
    await mkUser('riser3', 'riser');
    await mkUser('admin', 'riser', true);
    await pool.query(`INSERT INTO verification_status (user_id, status) VALUES ($1,'approved'),($2,'approved'),($3,'pending')`, [ids['host'], ids['host2'], ids['pending']]);
  });

  beforeEach(() => resetContentLimiters());

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM webinars WHERE host_id = ANY($1)`, [Object.values(ids)]);
      await pool.query(`DELETE FROM verification_status WHERE user_id = ANY($1)`, [Object.values(ids)]);
      await pool.query(`DELETE FROM lifter_match_index WHERE lifter_id = ANY($1)`, [Object.values(ids)]);
      await pool.query(`DELETE FROM users WHERE clerk_id LIKE $1`, [`it-web-${RUN}-%`]);
      await pool.end();
    }
    const { getWebinarSweepQueue } = await import('../../workers/webinar-sweep.queue');
    const { closeRedisClient } = await import('../../lib/redis');
    await Promise.allSettled([getWebinarSweepQueue().close()]);
    await closeRedisClient();
  });

  it('only verified Lifters (and admins) may host', async () => {
    expect((await as('host').get('/api/webinars/permissions')).body).toEqual({ can_host: true, reason: null, teams_link_available: false, lyftrr_video_available: false });
    expect((await as('admin').get('/api/webinars/permissions')).body.can_host).toBe(true);
    for (const [u, reason] of [['riser', 'hosting_lifters_only'], ['pending', 'hosting_requires_verification']] as const) {
      const p = await as(u).get('/api/webinars/permissions');
      expect(p.body).toMatchObject({ can_host: false, reason });
      expect((await as(u).post('/api/webinars', body())).status).toBe(403);
    }
    expect((await as(null).get('/api/webinars/permissions')).status).toBe(401);
    expect((await as(null).post('/api/webinars', body())).status).toBe(401);
  });

  it('validates a new webinar (time, price, link, size)', async () => {
    expect((await as('host').post('/api/webinars', body({ starts_at: inHours(-2) }))).body.error).toBe('invalid_start_time');
    expect((await as('host').post('/api/webinars', body({ price_paise: 49900 }))).body.error).toBe('paid_webinars_unavailable');
    expect((await as('host').post('/api/webinars', body({ join_url: 'http://insecure.example.com' }))).status).toBe(400);
    expect((await as('host').post('/api/webinars', body({ title: 'abc' }))).status).toBe(400);
    expect((await as('host').post('/api/webinars', body({ duration_minutes: 5 }))).status).toBe(400);
    expect((await as('host').post('/api/webinars', body({ unknown_field: 1 }))).status).toBe(400);
    expect((await as('host').post('/api/webinars', body({ join_url: 'https://bit.ly/xyz' }))).body.error).toBe('blocked_link');
  });

  it('publishing needs a join link, makes a slug, and drafts stay private', async () => {
    const draft = await as('host').post('/api/webinars', body({ join_url: undefined }));
    expect(draft.status).toBe(201);
    expect(draft.body.status).toBe('draft');
    expect(draft.body.slug).toBeNull();
    expect((await as('host').post(`/api/webinars/${draft.body.id}/publish`)).body.error).toBe('join_url_required');
    expect((await as('host2').post(`/api/webinars/${draft.body.id}/publish`)).status).toBe(403);
    expect((await as('host2').get(`/api/webinars/${draft.body.id}`)).status).toBe(403);

    await as('host').patch(`/api/webinars/${draft.body.id}`, { join_url: 'https://meet.example.com/xyz' });
    const pub = await as('host').post(`/api/webinars/${draft.body.id}/publish`);
    expect(pub.status).toBe(200);
    expect(pub.body.slug).toMatch(/^intro-to-sql/);
    expect(pub.body.phase).toBe('upcoming');
    // public detail never exposes the join link
    const pubView = await as(null).get(`/api/webinars/s/${pub.body.slug}`);
    expect(pubView.status).toBe(200);
    expect(JSON.stringify(pubView.body)).not.toContain('meet.example.com');
    expect((await as(null).get('/api/webinars/s/does-not-exist')).status).toBe(404);
  });

  it('the public list shows only published, visible webinars, with search and tag filters', async () => {
    const draft = await as('host2').post('/api/webinars', body({ title: `Hidden draft talk ${RUN}` }));
    const w = await mkPublished('host2', { title: `Zebra analytics masterclass ${RUN}`, tags: ['analytics'] });
    const list = await as(null).get('/api/webinars?phase=upcoming&limit=50');
    const listed = (list.body.items as Array<{ id: string }>).map((i) => i.id);
    expect(listed).toContain(w.id);
    expect(listed).not.toContain(draft.body.id);
    expect((await as(null).get('/api/webinars?q=Zebra')).body.items.map((i: { id: string }) => i.id)).toEqual([w.id]);
    expect((await as(null).get('/api/webinars?tag=analytics&limit=50')).body.items.map((i: { id: string }) => i.id)).toContain(w.id);
    expect((await as(null).get('/api/webinars?phase=past&q=Zebra')).body.items).toEqual([]);
    expect((await as(null).get('/api/webinars?limit=0')).status).toBe(400);
  });

  it('shows the host profile on the public list, without contact details', async () => {
    await pool.query(
      `INSERT INTO profiles (user_id, "current_role", current_company, years_experience, industry, bio, skills)
       VALUES ($1,'Data Lead','Acme','6-10','TECH','  I teach SQL.  ',$2)
       ON CONFLICT (user_id) DO UPDATE SET "current_role" = 'Data Lead', current_company = 'Acme',
         years_experience = '6-10', industry = 'TECH', bio = '  I teach SQL.  ', skills = $2`,
      [ids['host'], JSON.stringify(['sql', 'data_analysis'])],
    );
    const { slug } = await mkPublished('host', { title: `Host details ${RUN}` });
    const res = await request(app).get(`/api/webinars/s/${slug}`);
    expect(res.status).toBe(200);
    expect(res.body.host).toEqual({
      id: ids['host'], name: 'Web host', avatar_url: null, headline: 'Data Lead, Acme',
      experience: '6-10', industry: 'TECH', bio: 'I teach SQL.', skills: ['sql', 'data_analysis'],
    });
  });

  it('registers signed-in users and guests, is idempotent, and enforces capacity', async () => {
    const w = await mkPublished('host', { title: `Capacity test session ${RUN}`, capacity: 2 });

    const a = await as('riser').post(`/api/webinars/${w.id}/register`);
    expect(a.status).toBe(201);
    expect(a.body.webinar.viewer.registered).toBe(true);
    const again = await as('riser').post(`/api/webinars/${w.id}/register`);
    expect(again.body.registration.id).toBe(a.body.registration.id);

    const noEmail = await as(null).post(`/api/webinars/${w.id}/register`, { name: 'Guest Gita' });
    expect(noEmail.body.error).toBe('name_and_email_required');
    const g = await as(null).post(`/api/webinars/${w.id}/register`, { name: 'Guest Gita', email: `Gita-${RUN}@Example.com` });
    expect(g.status).toBe(201);
    expect(g.body.registration.is_guest).toBe(true);
    expect(g.body.registration.join_token.length).toBeGreaterThan(20);
    expect(g.body.webinar.seats_left).toBe(0);

    const full = await as('riser2').post(`/api/webinars/${w.id}/register`);
    expect(full.status).toBe(409);
    expect(full.body.error).toBe('webinar_full');

    // leaving frees the seat, and a cancelled person can come back
    expect((await as('riser').post(`/api/webinars/${w.id}/unregister`)).status).toBe(200);
    expect((await as('riser').post(`/api/webinars/${w.id}/unregister`)).status).toBe(404);
    expect((await as('riser2').post(`/api/webinars/${w.id}/register`)).status).toBe(201);
    expect((await as('riser').post(`/api/webinars/${w.id}/register`)).body.error).toBe('webinar_full');
    const [row] = (await pool.query(`SELECT registered_count FROM webinars WHERE id = $1`, [w.id])).rows;
    expect(row.registered_count).toBe(2);
    // the registered_count column matches the real rows
    const real = await pool.query(`SELECT count(*)::int AS n FROM webinar_registrations WHERE webinar_id = $1 AND status = 'registered'`, [w.id]);
    expect(real.rows[0].n).toBe(2);
  });

  it('guest registration can be switched off by the host', async () => {
    const w = await mkPublished('host', { title: `Members only session ${RUN}`, allow_external: false });
    const r = await as(null).post(`/api/webinars/${w.id}/register`, { name: 'Guest', email: `m-${RUN}@example.com` });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe('login_required');
  });

  it('opens the join link only inside the join window and counts attendance once', async () => {
    const w = await mkPublished('host', { title: `Join window session ${RUN}`, starts_at: inHours(5) });
    const reg = await as('riser').post(`/api/webinars/${w.id}/register`);
    const guest = await as(null).post(`/api/webinars/${w.id}/register`, { name: 'Guest Hari', email: `hari-${RUN}@example.com` });

    const early = await as('riser').post(`/api/webinars/${w.id}/join`);
    expect(early.status).toBe(403);
    expect(early.body.error).toBe('join_not_open');
    expect(typeof early.body.opens_at).toBe('string');
    expect(JSON.stringify(early.body)).not.toContain('meet.example.com');

    await pool.query(`UPDATE webinars SET starts_at = now() + interval '5 minutes' WHERE id = $1`, [w.id]);
    expect((await as('riser3').post(`/api/webinars/${w.id}/join`)).body.error).toBe('not_registered');
    expect((await as(null).post(`/api/webinars/${w.id}/join`, { token: 'x'.repeat(30) })).body.error).toBe('not_registered');
    const ok = await as('riser').post(`/api/webinars/${w.id}/join`);
    expect(ok.status).toBe(200);
    expect(ok.body.join_url).toBe('https://meet.example.com/abc-defg');
    await as('riser').post(`/api/webinars/${w.id}/join`); // second click: still works, counted once
    const viaToken = await as(null).post(`/api/webinars/${w.id}/join`, { token: guest.body.registration.join_token });
    expect(viaToken.status).toBe(200);
    expect((await pool.query(`SELECT attended_count FROM webinars WHERE id = $1`, [w.id])).rows[0].attended_count).toBe(2);
    expect((await as('host').post(`/api/webinars/${w.id}/join`)).status).toBe(200); // the host can always open it
    expect(reg.body.registration.status).toBe('registered');

    const byToken = await as(null).get(`/api/webinars/registration/${guest.body.registration.join_token}`);
    expect(byToken.status).toBe(200);
    expect(byToken.body.can_join).toBe(true);
    expect(byToken.body.registration.attended).toBe(true);
    expect((await as(null).get('/api/webinars/registration/not-a-real-token')).status).toBe(404);

    await pool.query(`UPDATE webinars SET starts_at = now() - interval '3 hours' WHERE id = $1`, [w.id]);
    expect((await as('riser').post(`/api/webinars/${w.id}/join`)).body.error).toBe('webinar_ended');
  });

  it('shows the recording only to registered people and the host', async () => {
    const w = await mkPublished('host', { title: `Recording visibility session ${RUN}` });
    await as('riser').post(`/api/webinars/${w.id}/register`);
    await pool.query(`UPDATE webinars SET starts_at = now() - interval '3 hours' WHERE id = $1`, [w.id]);
    expect((await as('host').patch(`/api/webinars/${w.id}`, { recording_url: 'https://youtu.be/recording1' })).status).toBe(200);
    const get = (u: string | null) => as(u).get(`/api/webinars/s/${w.slug}`);
    expect((await get(null)).body.recording_url).toBeNull();
    expect((await get(null)).body.has_recording).toBe(true);
    expect((await get('riser2')).body.recording_url).toBeNull();
    expect((await get('riser')).body.recording_url).toBe('https://youtu.be/recording1');
    expect((await get('host')).body.recording_url).toBe('https://youtu.be/recording1');
    // an ended webinar can no longer be edited except for the recording
    expect((await as('host').patch(`/api/webinars/${w.id}`, { title: 'A new title after it ended' })).body.error).toBe('webinar_ended');
  });

  it('rescheduling and cancelling notify registered people; paid price is locked after publish', async () => {
    const w = await mkPublished('host', { title: `Reschedule test session ${RUN}` });
    await as('riser').post(`/api/webinars/${w.id}/register`);
    await pool.query(`UPDATE webinar_registrations SET reminder_24h_sent_at = now() WHERE webinar_id = $1`, [w.id]);

    const locked = await as('host').patch(`/api/webinars/${w.id}`, { price_paise: 100 });
    expect(locked.status).toBe(409);
    expect(locked.body.error).toBe('price_locked_after_publish');
    expect((await as('host').patch(`/api/webinars/${w.id}`, { capacity: 1 })).status).toBe(200);
    expect((await as('host').patch(`/api/webinars/${w.id}`, { capacity: 0 })).status).toBe(400);

    const moved = await as('host').patch(`/api/webinars/${w.id}`, { starts_at: inHours(72) });
    expect(moved.status).toBe(200);
    expect((await pool.query(`SELECT reminder_24h_sent_at FROM webinar_registrations WHERE webinar_id = $1`, [w.id])).rows[0].reminder_24h_sent_at).toBeNull();
    await waitFor(async () => (await pool.query(`SELECT 1 FROM in_app_notifications WHERE user_id = $1 AND type = 'webinar_update' AND payload->>'message' LIKE '%rescheduled%'`, [ids['riser']])).rows[0]);

    expect((await as('host2').post(`/api/webinars/${w.id}/cancel`, { reason: 'not mine to cancel' })).status).toBe(403);
    const c = await as('host').post(`/api/webinars/${w.id}/cancel`, { reason: 'Host is unwell' });
    expect(c.body.status).toBe('cancelled');
    await waitFor(async () => (await pool.query(`SELECT 1 FROM in_app_notifications WHERE user_id = $1 AND type = 'webinar_update' AND payload->>'message' LIKE '%cancelled%'`, [ids['riser']])).rows[0]);
    expect((await as('riser2').post(`/api/webinars/${w.id}/register`)).body.error).toBe('webinar_cancelled');
    expect((await as(null).get('/api/webinars?limit=50')).body.items.map((i: { id: string }) => i.id)).not.toContain(w.id);
  });

  it('limits upcoming webinars per host and blocks muted hosts', async () => {
    await mkUser('busy', 'lifter');
    await pool.query(`INSERT INTO verification_status (user_id, status) VALUES ($1,'approved')`, [ids['busy']]);
    await pool.query(
      `INSERT INTO webinars (host_id, title, slug, description, starts_at, duration_minutes, status, join_url, published_at)
       SELECT $1, 'Busy ' || g || ' ' || $2, 'busy-' || g || '-' || $2, 'seeded session for the host limit test', now() + interval '3 days', 60, 'published', 'https://meet.example.com/x', now()
       FROM generate_series(1, 12) g`,
      [ids['busy'], RUN],
    );
    const extra = await as('busy').post('/api/webinars', body({ title: `One session too many ${RUN}` }));
    expect(extra.status).toBe(201);
    const blocked = await as('busy').post(`/api/webinars/${extra.body.id}/publish`);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('too_many_upcoming_webinars');

    const r = await adminCreateRestriction(ids['admin']!, { user_id: ids['host2']!, kind: 'muted', reason: 'test' });
    expect((await as('host2').post('/api/webinars', body())).body.error).toBe('feed_restricted');
    await adminLiftRestriction(ids['admin']!, r.id);
  });

  it('sends the 24h and 1h reminders and the follow-up exactly once', async () => {
    const w = await mkPublished('host', { title: `Reminder test session ${RUN}`, starts_at: inHours(72) });
    await as('riser').post(`/api/webinars/${w.id}/register`);
    await as('riser2').post(`/api/webinars/${w.id}/register`);
    await as(null).post(`/api/webinars/${w.id}/register`, { name: 'Guest Isha', email: `isha-${RUN}@example.com` });
    await pool.query(`UPDATE webinar_registrations SET created_at = now() - interval '5 days' WHERE webinar_id = $1`, [w.id]);
    const count = async (type: string, user: string) => (await pool.query(`SELECT count(*)::int AS n FROM in_app_notifications WHERE user_id = $1 AND type = $2 AND payload->>'webinar_id' = $3`, [ids[user], type, w.id])).rows[0].n as number;

    await pool.query(`UPDATE webinars SET starts_at = now() + interval '20 hours' WHERE id = $1`, [w.id]);
    const first = await sendWebinarReminders();
    expect(first.day).toBeGreaterThanOrEqual(2);
    await waitFor(async () => (await count('webinar_reminder', 'riser')) === 1);
    await sendWebinarReminders();
    expect(await count('webinar_reminder', 'riser')).toBe(1); // not twice

    await pool.query(`UPDATE webinars SET starts_at = now() + interval '40 minutes' WHERE id = $1`, [w.id]);
    await sendWebinarReminders();
    await waitFor(async () => (await count('webinar_reminder', 'riser')) === 2);
    await sendWebinarReminders();
    expect(await count('webinar_reminder', 'riser')).toBe(2);

    // someone who registers late (inside 24h) only gets the 1h reminder, never a "tomorrow" one
    await as('riser3').post(`/api/webinars/${w.id}/register`);
    await pool.query(`UPDATE webinars SET starts_at = now() + interval '10 hours' WHERE id = $1`, [w.id]);
    await sendWebinarReminders();
    expect(await count('webinar_reminder', 'riser3')).toBe(0);

    // follow-up: thank attendees once after the webinar ended
    await pool.query(`UPDATE webinar_registrations SET attended_at = now() WHERE webinar_id = $1 AND user_id = $2`, [w.id, ids['riser']]);
    await pool.query(`UPDATE webinars SET starts_at = now() - interval '3 hours', duration_minutes = 60 WHERE id = $1`, [w.id]);
    expect(await sendWebinarFollowups()).toBeGreaterThanOrEqual(1);
    await waitFor(async () => (await count('webinar_followup', 'riser')) === 1);
    expect(await count('webinar_followup', 'riser2')).toBe(0); // did not attend
    await waitFor(async () => (await count('webinar_followup', 'host')) === 1);
    await sendWebinarFollowups();
    expect(await count('webinar_followup', 'riser')).toBe(1);
  });

  it('serves a calendar file and lets admins hide or cancel', async () => {
    const w = await mkPublished('host', { title: `Calendar and admin session ${RUN}` });
    const ics = await as(null).get(`/api/webinars/s/${w.slug}/calendar.ics`);
    expect(ics.status).toBe(200);
    expect(ics.headers['content-type']).toContain('text/calendar');
    expect(ics.text).toContain('BEGIN:VEVENT');
    expect(ics.text).toContain('SUMMARY:Calendar and admin session');
    expect(ics.text).not.toContain('meet.example.com');

    await adminActOnWebinar(ids['admin']!, w.id, 'hide', 'misleading');
    expect((await as(null).get(`/api/webinars/s/${w.slug}`)).status).toBe(404);
    expect((await as('host').get(`/api/webinars/s/${w.slug}`)).status).toBe(200);
    expect((await as(null).get('/api/webinars?limit=50')).body.items.map((i: { id: string }) => i.id)).not.toContain(w.id);
    expect((await as(null).get(`/api/webinars/s/${w.slug}/calendar.ics`)).status).toBe(404);
    await adminActOnWebinar(ids['admin']!, w.id, 'unhide');
    expect((await as(null).get(`/api/webinars/s/${w.slug}`)).status).toBe(200);
    expect(await adminActOnWebinar(ids['admin']!, w.id, 'cancel', 'policy')).toMatchObject({ status: 'cancelled' });
  });

  it('rate-limits guest registrations per visitor', async () => {
    const w = await mkPublished('host2', { title: `Rate limit session ${RUN}` });
    let last = 201;
    for (let i = 0; i < 22; i += 1) {
      const r = await as(null).post(`/api/webinars/${w.id}/register`, { name: 'Bot Person', email: `bot${i}-${RUN}@example.com` });
      last = r.status;
    }
    expect(last).toBe(429);
  });
});
