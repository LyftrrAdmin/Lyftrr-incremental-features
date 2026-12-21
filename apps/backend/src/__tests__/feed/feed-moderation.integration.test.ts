import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.hoisted(() => {
  process.env['GCS_BUCKET'] = 'test-public';
  process.env['FEED_NEW_ACCOUNT_DAYS'] = '3';
  process.env['FEED_NEW_ACCOUNT_POSTS_PER_DAY'] = '2';
  process.env['FEED_MAX_LINKS_PER_POST'] = '3';
});

import { postsRouter } from '../../routes/posts';
import { commentsRouter } from '../../routes/comments';
import { articlesRouter } from '../../routes/articles';
import { adminFeedModerationRouter } from '../../routes/admin/feed-moderation';
import { resetContentLimiters } from '../../middleware/content-rate-limit';
import { publishDueScheduledPosts } from '../../services/post.service';
import {
  adminAddBlockedDomain, adminCreateRestriction, adminLiftRestriction, adminListBlockedDomains, adminListRestrictions,
  adminListSystemHidden, adminRemoveBlockedDomain, adminResolveSystemHidden, adminFeedStats,
} from '../../services/feed-admin.service';
import { adminListReports } from '../../services/moderation.service';
import { extractLinkHosts, normaliseDomain } from '../../lib/feed-links';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const RUN = Date.now().toString(36);

let pool: import('pg').Pool;
const ids: Record<string, string> = {};

const app = express();
app.use(express.json());
app.use('/api/posts', postsRouter);
app.use('/api/comments', commentsRouter);
app.use('/api/articles', articlesRouter);
app.use('/api/admin/feed', adminFeedModerationRouter);

const as = (user: string) => ({
  get: (url: string) => request(app).get(url).set('x-lyftrr-test-user-id', ids[user]!),
  post: (url: string, body?: object) => request(app).post(url).set('x-lyftrr-test-user-id', ids[user]!).send(body ?? {}),
  patch: (url: string, body?: object) => request(app).patch(url).set('x-lyftrr-test-user-id', ids[user]!).send(body ?? {}),
});

async function mkUser(key: string, opts: { ageDays?: number; admin?: boolean; type?: 'riser' | 'lifter' } = {}) {
  const r = await pool.query(
    `INSERT INTO users (clerk_id, email, name, user_type, is_admin, created_at) VALUES ($1,$2,$3,$6,$4, now() - make_interval(days => $5)) RETURNING id`,
    [`it-mod-${RUN}-${key}`, `it-mod-${RUN}-${key}@x.com`, `Mod ${key}`, Boolean(opts.admin), opts.ageDays ?? 0, opts.type ?? 'riser'],
  );
  ids[key] = r.rows[0].id;
}

describe('link helpers', () => {
  it('extracts hosts from text and html, strips www and punctuation', () => {
    expect(extractLinkHosts('see https://www.Example.com/a?x=1, and www.foo.org. <a href="https://bit.ly/abc">x</a>')).toEqual(['example.com', 'foo.org', 'bit.ly']);
    expect(extractLinkHosts('no links here')).toEqual([]);
  });
  it('normalises domains and rejects junk', () => {
    expect(normaliseDomain('https://www.Spam-Site.com/path?x')).toBe('spam-site.com');
    expect(normaliseDomain('not a domain')).toBeNull();
    expect(normaliseDomain('localhost')).toBeNull();
  });
});

describe.skipIf(!HAS_DB)('feed anti-spam and admin moderation (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    await mkUser('newbie'); // brand-new account
    await mkUser('newbie2');
    await mkUser('old', { ageDays: 30 });
    await mkUser('old2', { ageDays: 30 });
    await mkUser('old3', { ageDays: 30 });
    await mkUser('verified'); // new but an approved Lifter
    await mkUser('admin', { ageDays: 30, admin: true });
    await mkUser('writer', { ageDays: 30, type: 'lifter' });
    await pool.query(`INSERT INTO verification_status (user_id, status) VALUES ($1,'approved'),($2,'approved')`, [ids['verified'], ids['writer']]);
  });

  beforeEach(() => resetContentLimiters());

  afterAll(async () => {
    if (pool) {
      await pool.query(`DELETE FROM feed_blocked_domains WHERE domain LIKE $1`, [`%${RUN}.test`]);
      await pool.query(`DELETE FROM verification_status WHERE user_id = ANY($1)`, [Object.values(ids)]);
      await pool.query(`DELETE FROM lifter_match_index WHERE lifter_id = ANY($1)`, [Object.values(ids)]);
      await pool.query(`DELETE FROM users WHERE clerk_id LIKE $1`, [`it-mod-${RUN}-%`]);
      await pool.end();
    }
    const { getScheduledPublishQueue } = await import('../../workers/scheduled-post-publish.queue');
    const { getContentModerationQueue } = await import('../../workers/content-moderation.queue');
    const { closeRedisClient } = await import('../../lib/redis');
    await Promise.allSettled([getScheduledPublishQueue().close(), getContentModerationQueue().close()]);
    await closeRedisClient();
  });

  it('admin routes reject callers without an admin token', async () => {
    for (const [method, url] of [['get', '/api/admin/feed/stats'], ['get', '/api/admin/feed/restrictions'], ['post', '/api/admin/feed/restrictions'], ['get', '/api/admin/feed/blocked-domains'], ['get', '/api/admin/feed/hidden']] as const) {
      const res = await request(app)[method](url).set('x-lyftrr-test-user-id', ids['old']!);
      expect([401, 403], `${method} ${url}`).toContain(res.status);
    }
  });

  it('new unverified accounts cannot post links; old accounts and approved Lifters can', async () => {
    const blocked = await as('newbie').post('/api/posts', { body: `check https://example.com/${RUN}` });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error).toBe('new_account_links_blocked');
    expect((await as('newbie').post('/api/posts', { body: `plain text from a new account ${RUN}` })).status).toBe(201);
    expect((await as('old').post('/api/posts', { body: `old account with link https://example.com/${RUN}` })).status).toBe(201);
    expect((await as('verified').post('/api/posts', { body: `verified lifter link https://example.com/${RUN}` })).status).toBe(201);
    // a draft is private, so it is not blocked
    expect((await as('newbie').post('/api/posts', { body: `draft with link https://example.com/d${RUN}`, save_as_draft: true })).status).toBe(201);
  });

  it('new accounts have a daily post cap; the cap does not apply to old accounts', async () => {
    expect((await as('newbie2').post('/api/posts', { body: `first ${RUN}` })).status).toBe(201);
    expect((await as('newbie2').post('/api/posts', { body: `second ${RUN}` })).status).toBe(201);
    const third = await as('newbie2').post('/api/posts', { body: `third ${RUN}` });
    expect(third.status).toBe(429);
    expect(third.body.error).toBe('new_account_post_limit');
    for (let i = 0; i < 3; i += 1) expect((await as('old2').post('/api/posts', { body: `old account post ${i} ${RUN}` })).status).toBe(201);
  });

  it('blocks URL shorteners, too many links, and admin-blocked domains (including subdomains)', async () => {
    const short = await as('old3').post('/api/posts', { body: `deal https://bit.ly/${RUN}` });
    expect(short.status).toBe(422);
    expect(short.body.error).toBe('blocked_link');

    const many = await as('old3').post('/api/posts', { body: 'https://a.com/1 https://b.com/2 https://c.com/3 https://d.com/4' });
    expect(many.status).toBe(422);
    expect(many.body.error).toBe('too_many_links');

    const domain = `spam-${RUN}.test`;
    await adminAddBlockedDomain(ids['admin']!, `https://www.${domain}/x`, 'marketing spam');
    await expect(adminAddBlockedDomain(ids['admin']!, domain)).rejects.toMatchObject({ code: 'domain_already_blocked' });
    await expect(adminAddBlockedDomain(ids['admin']!, 'bit.ly')).rejects.toMatchObject({ code: 'domain_already_blocked' });
    await expect(adminAddBlockedDomain(ids['admin']!, 'not a domain')).rejects.toMatchObject({ code: 'invalid_domain' });

    const hit = await as('old3').post('/api/posts', { body: `buy now https://shop.${domain}/offer` });
    expect(hit.status).toBe(422);
    expect(hit.body.error).toBe('blocked_link');
    expect((await adminListBlockedDomains()).items.map((d) => d.domain)).toContain(domain);

    await adminRemoveBlockedDomain(domain);
    await expect(adminRemoveBlockedDomain(domain)).rejects.toMatchObject({ code: 'domain_not_found' });
    expect((await as('old3').post('/api/posts', { body: `now fine https://shop.${domain}/offer` })).status).toBe(201);
  });

  it('comments are guarded the same way', async () => {
    const post = (await as('old').post('/api/posts', { body: `post to comment on ${RUN}` })).body;
    const bad = await as('old2').post(`/api/posts/${post.id}/comments`, { body: 'follow https://tinyurl.com/x' });
    expect(bad.status).toBe(422);
    expect((await as('old2').post(`/api/posts/${post.id}/comments`, { body: 'nice post' })).status).toBe(201);
    const newbieLink = await as('newbie').post(`/api/posts/${post.id}/comments`, { body: 'see https://example.com' });
    expect(newbieLink.status).toBe(403);
  });

  it('a muted user cannot post or comment until the restriction is lifted or expires', async () => {
    const post = (await as('old').post('/api/posts', { body: `another post ${RUN}` })).body;
    const r = await adminCreateRestriction(ids['admin']!, { user_id: ids['old2']!, kind: 'muted', reason: 'repeated spam', days: 7 });
    expect(r.expires_at).not.toBeNull();
    await expect(adminCreateRestriction(ids['admin']!, { user_id: ids['old2']!, kind: 'muted', reason: 'again' })).rejects.toMatchObject({ code: 'restriction_already_active' });
    await expect(adminCreateRestriction(ids['admin']!, { user_id: ids['admin']!, kind: 'muted', reason: 'oops' })).rejects.toMatchObject({ code: 'cannot_restrict_admin' });

    const p = await as('old2').post('/api/posts', { body: `muted post ${RUN}` });
    expect(p.status).toBe(403);
    expect(p.body.error).toBe('feed_restricted');
    expect((await as('old2').post(`/api/posts/${post.id}/comments`, { body: 'muted comment' })).status).toBe(403);
    expect((await as('old2').post(`/api/posts/${post.id}/like`)).status).toBeLessThan(300); // reading and liking stay allowed

    expect((await adminListRestrictions(true, 50)).items.some((i) => i.id === r.id)).toBe(true);
    await adminLiftRestriction(ids['admin']!, r.id);
    await expect(adminLiftRestriction(ids['admin']!, r.id)).rejects.toMatchObject({ code: 'restriction_not_found' });
    expect((await as('old2').post('/api/posts', { body: `unmuted post ${RUN}` })).status).toBe(201);

    const r2 = await adminCreateRestriction(ids['admin']!, { user_id: ids['old2']!, kind: 'muted', reason: 'second strike', days: 1 });
    await pool.query(`UPDATE feed_user_restrictions SET expires_at = now() - interval '1 minute' WHERE id = $1`, [r2.id]);
    expect((await as('old2').post('/api/posts', { body: `after expiry ${RUN}` })).status).toBe(201);
    expect((await adminListRestrictions(true, 50)).items.some((i) => i.id === r2.id)).toBe(false);
  });

  it('a no_links restriction only blocks links', async () => {
    const r = await adminCreateRestriction(ids['admin']!, { user_id: ids['old3']!, kind: 'no_links', reason: 'link spam' });
    const link = await as('old3').post('/api/posts', { body: `https://example.com/${RUN}` });
    expect(link.status).toBe(403);
    expect(link.body.error).toBe('links_not_allowed');
    expect((await as('old3').post('/api/posts', { body: `text only ${RUN}` })).status).toBe(201);
    await adminLiftRestriction(ids['admin']!, r.id);
  });

  it('a scheduled post of a user muted after scheduling goes back to drafts instead of publishing', async () => {
    const when = new Date(Date.now() + 2 * 3600_000).toISOString();
    const sched = (await as('old').post('/api/posts', { body: `scheduled ${RUN}`, scheduled_at: when })).body;
    expect(sched.status).toBe('scheduled');
    const r = await adminCreateRestriction(ids['admin']!, { user_id: ids['old']!, kind: 'muted', reason: 'test' });
    await pool.query(`UPDATE posts SET scheduled_at = now() - interval '1 minute' WHERE id = $1`, [sched.id]);
    await publishDueScheduledPosts();
    const row = await pool.query(`SELECT status FROM posts WHERE id = $1`, [sched.id]);
    expect(row.rows[0].status).toBe('draft');
    await adminLiftRestriction(ids['admin']!, r.id);
  });

  it('system-hidden posts can be reviewed: listed, restored or removed, with an audit trail', async () => {
    const keep = (await as('old3').post('/api/posts', { body: `flagged but fine ${RUN}` })).body;
    const drop = (await as('old3').post('/api/posts', { body: `flagged and bad ${RUN}` })).body;
    await pool.query(`UPDATE posts SET hidden_at = now() WHERE id = ANY($1)`, [[keep.id, drop.id]]);
    const listed = (await adminListSystemHidden(50)).items.map((i) => i.id);
    expect(listed).toEqual(expect.arrayContaining([keep.id, drop.id]));
    expect((await adminFeedStats())['system_hidden']).toBeGreaterThanOrEqual(2);

    expect(await adminResolveSystemHidden(ids['admin']!, keep.id, 'restore')).toMatchObject({ status: 'published' });
    expect(await adminResolveSystemHidden(ids['admin']!, drop.id, 'remove', 'spam')).toMatchObject({ status: 'removed' });
    await expect(adminResolveSystemHidden(ids['admin']!, keep.id, 'remove')).rejects.toMatchObject({ code: 'hidden_post_not_found' });
    expect((await as('old').get(`/api/posts/${keep.id}`)).status).toBe(200);
    expect((await as('old').get(`/api/posts/${drop.id}`)).status).toBe(404);
    const audit = await pool.query(`SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at`, [drop.id]);
    expect(audit.rows.map((r) => r.action)).toEqual(['CONTENT_REMOVED']);
  });

  it('a published article cannot be edited to add blocked links, and a muted Lifter cannot publish', async () => {
    const created = await as('writer').post('/api/articles', { title: `Article ${RUN}`, body_html: '<p>clean body text</p>' });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = created.body.id as string;
    const pub = await as('writer').post(`/api/articles/${id}/publish`);
    expect(pub.status, JSON.stringify(pub.body)).toBe(200);

    const bad = await as('writer').patch(`/api/articles/${id}`, { body_html: '<p>now spam <a href="https://bit.ly/x">click</a></p>' });
    expect(bad.status).toBe(422);
    expect(bad.body.error).toBe('blocked_link');
    expect((await as('writer').patch(`/api/articles/${id}`, { body_html: '<p>an honest edit <a href="https://example.com">link</a></p>' })).status).toBe(200);

    const draft = (await as('writer').post('/api/articles', { title: `Draft ${RUN}`, body_html: '<p>second article</p>' })).body;
    const r = await adminCreateRestriction(ids['admin']!, { user_id: ids['writer']!, kind: 'muted', reason: 'test' });
    const blocked = await as('writer').post(`/api/articles/${draft.id}/publish`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error).toBe('feed_restricted');
    await adminLiftRestriction(ids['admin']!, r.id);
  });

  it('the report queue shows author trust signals', async () => {
    const post = (await as('old3').post('/api/posts', { body: `reported post ${RUN}` })).body;
    await as('old').post(`/api/posts/${post.id}/report`, { reason: 'spam' });
    const res = await adminListReports({ status: 'open', limit: 50 });
    const item = res.items.find((i) => i.target.id === post.id)!;
    expect(item.target.author).toMatchObject({ id: ids['old3'], account_status: 'active', restricted: false, open_reports: 1 });
    expect(typeof item.target.author!.account_created_at).toBe('string');
  });
});
