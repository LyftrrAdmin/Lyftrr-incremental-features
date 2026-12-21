import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import sharp from 'sharp';

vi.hoisted(() => {
  process.env['GCS_BUCKET'] = 'test-public';
  process.env['GCS_PRIVATE_BUCKET'] = 'test-private';
  process.env['FEED_MODERATION_ENABLED'] = 'true';
  process.env['FEED_MAX_LINKS_PER_POST'] = '50'; // the link cap is covered in feed-moderation.integration.test.ts; this file tests the worker screen
  process.env['FEED_NEW_ACCOUNT_DAYS'] = '0'; // anti-spam new-account rules are covered in feed-moderation.integration.test.ts
});

vi.mock('../../lib/gcs-feed', () => ({
  isFeedStorageConfigured: () => true,
  createSignedUploadUrl: vi.fn(async (o: { key: string; contentType: string; maxBytes: number }) => ({
    url: `https://signed.test/${o.key}`,
    headers: { 'Content-Type': o.contentType, 'x-goog-content-length-range': `1,${o.maxBytes}` },
  })),
  downloadPrivateObject: vi.fn(),
  publicFeedUrl: (k: string) => `https://storage.googleapis.com/test-public/${k}`,
}));
vi.mock('../../lib/gcs', async (orig) => ({
  ...((await orig()) as object),
  uploadPublicObject: vi.fn(async ({ key }: { key: string }) => `https://storage.googleapis.com/test-public/${key}`),
  deletePrivateObject: vi.fn(async () => undefined),
  deleteObject: vi.fn(async () => undefined),
}));

import { feedRouter } from '../../routes/feed';
import { postsRouter } from '../../routes/posts';
import { commentsRouter } from '../../routes/comments';
import { bookmarksRouter } from '../../routes/bookmarks';
import { articlesRouter } from '../../routes/articles';
import { mediaRouter } from '../../routes/media';
import { resetContentLimiters } from '../../middleware/content-rate-limit';
import { publishDueScheduledPosts } from '../../services/post.service';
import { adminResolveReport, handleAccountDeletion, screenPost } from '../../services/moderation.service';
import { processMedia } from '../../services/media.service';
import { recordShareVisit } from '../../services/share.service';
import { downloadPrivateObject } from '../../lib/gcs-feed';

const HAS_DB = Boolean(process.env['DATABASE_URL']);
const RUN = Date.now().toString(36);

let pool: import('pg').Pool;
const ids: Record<string, string> = {};

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/feed', feedRouter);
  app.use('/api/posts', postsRouter);
  app.use('/api/comments', commentsRouter);
  app.use('/api/bookmarks', bookmarksRouter);
  app.use('/api/articles', articlesRouter);
  app.use('/api/media', mediaRouter);
  return app;
}
const app = buildApp();

const as = (user: string) => ({
  get: (url: string) => request(app).get(url).set('x-lyftrr-test-user-id', ids[user]!),
  post: (url: string, body?: object) => request(app).post(url).set('x-lyftrr-test-user-id', ids[user]!).send(body ?? {}),
  patch: (url: string, body?: object) => request(app).patch(url).set('x-lyftrr-test-user-id', ids[user]!).send(body ?? {}),
  del: (url: string) => request(app).delete(url).set('x-lyftrr-test-user-id', ids[user]!),
});

async function mkUser(key: string, type: 'riser' | 'lifter' | 'both', name: string) {
  const r = await pool.query(
    `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1,$2,$3,$4) RETURNING id`,
    [`it-feed-${RUN}-${key}`, `it-feed-${RUN}-${key}@x.com`, name, type],
  );
  ids[key] = r.rows[0].id;
}

async function mkPost(user: string, body: string, extra: object = {}) {
  const res = await as(user).post('/api/posts', { body, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string; status: string; tags: Array<{ tag: string; skill_key: string | null }> };
}

describe.skipIf(!HAS_DB)('feed backend (integration)', () => {
  beforeAll(async () => {
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: process.env['DATABASE_URL'] });
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    await migrate(drizzle(pool), { migrationsFolder: './src/db/migrations' });

    await mkUser('alice', 'riser', 'Alice Riser');
    await mkUser('bob', 'riser', 'Bob Riser');
    await mkUser('carol', 'riser', 'Carol Riser');
    await mkUser('dave', 'riser', 'Dave Riser');
    await mkUser('erin', 'riser', 'Erin Riser');
    await mkUser('lifter', 'lifter', 'Priya Lifter');
    await mkUser('unverified', 'lifter', 'Newbie Lifter');
    await pool.query(`INSERT INTO verification_status (user_id, status) VALUES ($1,'approved'),($2,'pending')`, [ids['lifter'], ids['unverified']]);
    await pool.query(`INSERT INTO profiles (user_id, "current_role", current_company) VALUES ($1,'Product Designer','Swiggy')`, [ids['alice']]);
    await pool.query(
      `INSERT INTO skills (key, label, category) VALUES ($1,$2,'test') ON CONFLICT DO NOTHING`,
      [`it_feed_skill_${RUN}`, `ITFeedSkill${RUN}`],
    );
  });

  beforeEach(() => resetContentLimiters());

  afterAll(async () => {
    if (pool) {
      // audit_logs is append-only (immutability trigger): rows from these runs are intentionally left behind.
      // verification_status has a trigger that maintains lifter_match_index - clear both before the users go.
      await pool.query(`DELETE FROM verification_status WHERE user_id = ANY($1)`, [Object.values(ids)]);
      await pool.query(`DELETE FROM lifter_match_index WHERE lifter_id = ANY($1)`, [Object.values(ids)]);
      await pool.query(`DELETE FROM users WHERE clerk_id LIKE $1`, [`it-feed-${RUN}-%`]);
      await pool.query(`DELETE FROM skills WHERE key = $1`, [`it_feed_skill_${RUN}`]);
      await pool.end();
    }
    const { getScheduledPublishQueue } = await import('../../workers/scheduled-post-publish.queue');
    const { getShareAttributionQueue } = await import('../../workers/share-attribution.queue');
    const { getContentModerationQueue } = await import('../../workers/content-moderation.queue');
    const { getMediaScanQueue } = await import('../../workers/media-scan.queue');
    const { closeRedisClient } = await import('../../lib/redis');
    await Promise.allSettled([getScheduledPublishQueue().close(), getShareAttributionQueue().close(), getContentModerationQueue().close(), getMediaScanQueue().close()]);
    await closeRedisClient();
  });

  // ── auth / validation ──────────────────────────────────────────────────
  it('rejects unauthenticated requests on every authed route', async () => {
    for (const [method, url] of [
      ['get', '/api/feed'],
      ['get', '/api/feed/trending'],
      ['get', '/api/feed/analytics/me'],
      ['get', '/api/feed/suggestions'],
      ['get', '/api/feed/permissions'],
      ['post', '/api/feed/impressions'],
      ['post', '/api/posts'],
      ['get', '/api/posts/mine'],
      ['get', '/api/bookmarks'],
      ['post', '/api/media/upload-url'],
      ['post', '/api/articles'],
    ] as const) {
      const res = await request(app)[method](url);
      expect(res.status, `${method} ${url}`).toBe(401);
      expect(res.body).toEqual({ error: 'unauthorized' });
    }
  });

  it('validates input with the standard error shape', async () => {
    const empty = await as('alice').post('/api/posts', { body: '   ' });
    expect(empty.status).toBe(400);
    expect(empty.body.error).toBe('empty_post');

    const unknownKey = await as('alice').post('/api/posts', { body: 'x', hack: 1 });
    expect(unknownKey.status).toBe(400);
    expect(unknownKey.body.error).toBe('invalid_body');
    expect(Array.isArray(unknownKey.body.issues)).toBe(true);

    expect((await as('alice').get('/api/feed?tab=bogus')).body.error).toBe('invalid_query');
    expect((await as('alice').get('/api/feed?cursor=%%%')).status).toBe(400);
    expect((await as('alice').post('/api/posts', { body: 'x', poll: { options: ['only one'] } })).status).toBe(400);
    expect((await as('alice').post('/api/posts', { body: 'x', save_as_draft: true, scheduled_at: new Date(Date.now() + 3_600_000).toISOString() })).status).toBe(400);
    const past = await as('alice').post('/api/posts', { body: 'past', scheduled_at: new Date(Date.now() - 1000).toISOString() });
    expect(past.body.error).toBe('invalid_schedule_time');
    expect((await as('alice').get('/api/posts/not-a-uuid')).status).toBeGreaterThanOrEqual(400);
  });

  // ── posts, hashtags, drafts, permissions ───────────────────────────────
  it('creates a post, parses hashtags and maps them to skills', async () => {
    const post = await mkPost('alice', `Learning today #ProductDesign #ITFeedSkill${RUN} #AI/ML`);
    expect(post.status).toBe('published');
    expect(post.tags.map((t) => t.tag).sort()).toEqual(['ai/ml', `itfeedskill${RUN}`.toLowerCase(), 'productdesign'].sort());
    expect(post.tags.find((t) => t.tag === `itfeedskill${RUN}`.toLowerCase())?.skill_key).toBe(`it_feed_skill_${RUN}`);
    expect(post.tags.find((t) => t.tag === 'productdesign')?.skill_key).toBeNull();
    ids['p1'] = post.id;

    const got = await as('bob').get(`/api/posts/${post.id}`);
    expect(got.status).toBe(200);
    expect(got.body.author).toMatchObject({ name: 'Alice Riser', headline: 'Product Designer, Swiggy' });
    expect(got.body.counts).toEqual({ likes: 0, comments: 0, shares: 0, bookmarks: 0 });
    expect(got.body.viewer).toEqual({ liked: false, bookmarked: false, is_author: false });
  });

  it('blocks duplicate text from the same author within 24h', async () => {
    const dup = await as('alice').post('/api/posts', { body: `learning today #productdesign #itfeedskill${RUN} #ai/ml` });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toBe('duplicate_content');
  });

  it('drafts are private to the author and never reach feeds', async () => {
    const draft = await mkPost('alice', 'my private draft thoughts', { save_as_draft: true });
    expect(draft.status).toBe('draft');
    expect((await as('bob').get(`/api/posts/${draft.id}`)).status).toBe(404);
    const feed = await as('bob').get('/api/feed?tab=posts&limit=30');
    expect(feed.body.items.map((i: { id: string }) => i.id)).not.toContain(draft.id);
    const mine = await as('alice').get('/api/posts/mine?status=draft');
    expect(mine.body.items.map((i: { id: string }) => i.id)).toContain(draft.id);

    const published = await as('alice').patch(`/api/posts/${draft.id}`, { publish_now: true });
    expect(published.body.status).toBe('published');
    expect((await as('bob').get(`/api/posts/${draft.id}`)).status).toBe(200);
    const again = await as('alice').patch(`/api/posts/${draft.id}`, { scheduled_at: new Date(Date.now() + 3_600_000).toISOString() });
    expect(again.status).toBe(409);
  });

  it('only the author can edit or delete; deleted posts vanish', async () => {
    const post = await mkPost('carol', 'carol owns this post');
    expect((await as('bob').patch(`/api/posts/${post.id}`, { body: 'hijack' })).status).toBe(403);
    expect((await as('bob').del(`/api/posts/${post.id}`)).status).toBeGreaterThanOrEqual(401);
    const edit = await as('carol').patch(`/api/posts/${post.id}`, { body: 'carol edited #newtag' });
    expect(edit.body.body).toBe('carol edited #newtag');
    expect(edit.body.tags.map((t: { tag: string }) => t.tag)).toEqual(['newtag']);
    expect((await as('carol').del(`/api/posts/${post.id}`)).status).toBe(204);
    expect((await as('bob').get(`/api/posts/${post.id}`)).status).toBe(404);
    expect((await as('carol').get(`/api/posts/${post.id}`)).status).toBe(404);
  });

  it('schedules a post, hides it until due, then the sweep publishes it', async () => {
    const when = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const post = await mkPost('dave', 'dave scheduled announcement', { scheduled_at: when });
    expect(post.status).toBe('scheduled');
    expect((await as('bob').get(`/api/posts/${post.id}`)).status).toBe(404);
    expect(await publishDueScheduledPosts()).toBe(0);

    await pool.query(`UPDATE posts SET scheduled_at = now() - interval '1 minute' WHERE id = $1`, [post.id]);
    expect(await publishDueScheduledPosts()).toBeGreaterThanOrEqual(1);
    const got = await as('bob').get(`/api/posts/${post.id}`);
    expect(got.status).toBe(200);
    expect(got.body.status).toBe('published');
    expect(await publishDueScheduledPosts()).toBe(0); // idempotent
  });

  // ── feed tabs + cursor pagination ──────────────────────────────────────
  it('paginates newest-first with a cursor and no duplicates; tabs filter by kind', async () => {
    for (let i = 0; i < 5; i++) await mkPost('erin', `erin pagination post number ${i} ${RUN}`);
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res = await as('bob').get(`/api/feed?tab=posts&limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      expect(res.status).toBe(200);
      expect(res.body.items.every((i: { kind: string }) => i.kind === 'post')).toBe(true);
      seen.push(...res.body.items.map((i: { id: string }) => i.id));
      cursor = res.body.next_cursor;
      pages += 1;
    } while (cursor && pages < 50);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBeGreaterThanOrEqual(5);

    const times = (await as('bob').get('/api/feed?tab=posts&limit=30')).body.items.map((i: { published_at: string }) => Date.parse(i.published_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect((await as('bob').get('/api/feed?tab=articles&limit=30')).body.items.every((i: { kind: string }) => i.kind === 'article')).toBe(true);
  });

  it('For You ranks skill matches above newer unrelated posts and paginates stably', async () => {
    await pool.query(`INSERT INTO user_skills (user_id, skill_key) VALUES ($1,$2)`, [ids['bob'], `it_feed_skill_${RUN}`]);
    const matched = await mkPost('carol', `skill matched older post #ITFeedSkill${RUN} ${RUN}`);
    await mkPost('dave', `unrelated newer post ${RUN} zzz`);
    const res = await as('bob').get('/api/feed?tab=for-you&limit=30');
    expect(res.status).toBe(200);
    const order: string[] = res.body.items.map((i: { id: string }) => i.id);
    const matchedIds = [matched.id, ids['p1']!];
    expect(matchedIds.includes(order[0]!)).toBe(true);

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await as('bob').get(`/api/feed?tab=for-you&limit=3${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...page.body.items.map((i: { id: string }) => i.id));
      cursor = page.body.next_cursor;
      pages += 1;
    } while (cursor && pages < 50);
    expect(new Set(seen).size).toBe(seen.length);
  });

  // ── engagement ─────────────────────────────────────────────────────────
  it('likes and bookmarks toggle and keep counters exact', async () => {
    const post = await mkPost('alice', `engagement target ${RUN}`);
    const like1 = await as('bob').post(`/api/posts/${post.id}/like`);
    expect(like1.body).toEqual({ liked: true, like_count: 1 });
    expect((await as('carol').post(`/api/posts/${post.id}/like`)).body.like_count).toBe(2);
    expect((await as('bob').post(`/api/posts/${post.id}/like`)).body).toEqual({ liked: false, like_count: 1 });

    expect((await as('bob').post(`/api/posts/${post.id}/bookmark`)).body).toEqual({ bookmarked: true, bookmark_count: 1 });
    const saved = await as('bob').get('/api/bookmarks?type=post');
    expect(saved.body.items.map((i: { id: string }) => i.id)).toContain(post.id);
    expect((await as('bob').get('/api/bookmarks?type=article')).body.items).toEqual([]);
    const view = await as('bob').get(`/api/posts/${post.id}`);
    expect(view.body.viewer).toMatchObject({ liked: false, bookmarked: true });
    await as('bob').post(`/api/posts/${post.id}/bookmark`);
    expect((await as('bob').get('/api/bookmarks?type=post')).body.items.map((i: { id: string }) => i.id)).not.toContain(post.id);
  });

  it('threads comments one level deep with correct counts, likes and ownership', async () => {
    const post = await mkPost('alice', `comment thread target ${RUN}`);
    const c1 = (await as('bob').post(`/api/posts/${post.id}/comments`, { body: 'Loved the post' })).body;
    expect(c1.parent_id).toBeNull();
    const r1 = (await as('carol').post(`/api/comments/${c1.id}/replies`, { body: 'Agree' })).body;
    const r2 = (await as('dave').post(`/api/comments/${r1.id}/replies`, { body: 'Reply to a reply' })).body;
    expect(r1.parent_id).toBe(c1.id);
    expect(r2.parent_id).toBe(c1.id); // flattened to the thread root

    expect((await as('erin').post(`/api/comments/${c1.id}/like`)).body).toEqual({ liked: true, like_count: 1 });
    expect((await as('alice').get(`/api/posts/${post.id}`)).body.counts.comments).toBe(3);

    const list = await as('alice').get(`/api/posts/${post.id}/comments`);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ id: c1.id, reply_count: 2, like_count: 1 });
    expect(list.body.items[0].replies.map((r: { id: string }) => r.id)).toEqual([r1.id, r2.id]);
    expect((await as('alice').get(`/api/comments/${c1.id}/replies`)).body.items).toHaveLength(2);

    expect((await as('carol').del(`/api/comments/${c1.id}`)).status).toBe(403);
    expect((await as('carol').del(`/api/comments/${r1.id}`)).status).toBe(204);
    const after = await as('alice').get(`/api/posts/${post.id}`);
    expect(after.body.counts.comments).toBe(2);
    expect((await as('alice').get(`/api/posts/${post.id}/comments`)).body.items[0].reply_count).toBe(1);
    expect((await as('bob').post(`/api/posts/${post.id}/comments`, { body: '' })).status).toBe(400);
  });

  it('polls: validates options, one vote per user, totals add up', async () => {
    expect((await as('alice').post('/api/posts', { body: 'poll', poll: { options: ['A', 'a'] } })).body.error).toBe('duplicate_poll_options');
    const post = await mkPost('alice', `Which framework? ${RUN}`, { poll: { options: ['React', 'Vue', 'Svelte'] } });
    const poll = (await as('bob').get(`/api/posts/${post.id}`)).body.poll;
    expect(poll.options.map((o: { label: string }) => o.label)).toEqual(['React', 'Vue', 'Svelte']);
    const vote = await as('bob').post(`/api/posts/${post.id}/poll/vote`, { option_id: poll.options[0].id });
    expect(vote.body.poll.total_votes).toBe(1);
    expect(vote.body.poll.my_vote_option_id).toBe(poll.options[0].id);
    expect((await as('bob').post(`/api/posts/${post.id}/poll/vote`, { option_id: poll.options[1].id })).body.error).toBe('already_voted');
    expect((await as('carol').post(`/api/posts/${post.id}/poll/vote`, { option_id: poll.options[1].id })).body.poll.total_votes).toBe(2);
  });

  // ── impressions + analytics ────────────────────────────────────────────
  it('impressions are de-duplicated per viewer/post/day and never count the author', async () => {
    const post = await mkPost('erin', `impression target ${RUN}`);
    expect((await as('bob').post('/api/feed/impressions', { post_ids: [post.id, post.id] })).body.recorded).toBe(1);
    expect((await as('bob').post('/api/feed/impressions', { post_ids: [post.id] })).body.recorded).toBe(0);
    expect((await as('carol').post('/api/feed/impressions', { post_ids: [post.id] })).body.recorded).toBe(1);
    expect((await as('erin').post('/api/feed/impressions', { post_ids: [post.id] })).body.recorded).toBe(0);
    expect((await as('erin').get(`/api/posts/${post.id}`)).body.counts.impressions).toBe(2);
    expect((await as('bob').post('/api/feed/impressions', { post_ids: [] })).status).toBe(400);
  });

  it('"My Analytics" reports RECEIVED likes, comments and saves', async () => {
    await mkUser('zed', 'riser', 'Zed Riser');
    const a = await mkPost('zed', `analytics one ${RUN}`);
    const b = await mkPost('zed', `analytics two ${RUN}`);
    await as('bob').post(`/api/posts/${a.id}/like`);
    await as('carol').post(`/api/posts/${a.id}/like`);
    await as('bob').post(`/api/posts/${b.id}/like`);
    await as('bob').post(`/api/posts/${a.id}/comments`, { body: 'nice' });
    await as('carol').post(`/api/posts/${b.id}/bookmark`);
    await as('bob').post('/api/feed/impressions', { post_ids: [a.id, b.id] });
    await as('zed').post(`/api/posts/${a.id}/like`); // own like still counts as a like on the post
    const res = await as('zed').get('/api/feed/analytics/me');
    expect(res.body).toEqual({ impressions: 2, posts: 2, articles: 0, comments: 1, likes: 4, saves: 1 });
  });

  // ── articles: gating, publish, public page, trending ───────────────────
  it('permissions endpoint tells the UI who may write articles (verified Lifters only)', async () => {
    expect((await as('alice').get('/api/feed/permissions')).body).toEqual({ can_write_articles: false });
    expect((await as('unverified').get('/api/feed/permissions')).body).toEqual({ can_write_articles: false });
    expect((await as('lifter').get('/api/feed/permissions')).body).toEqual({ can_write_articles: true });
  });

  it('only verified Lifters can write articles', async () => {
    const body = { title: 'Nope', body_html: '<p>x</p>' };
    expect((await as('alice').post('/api/articles', body)).body.error).toBe('articles_lifters_only');
    expect((await as('unverified').post('/api/articles', body)).body.error).toBe('articles_lifters_only');
    expect((await as('lifter').post('/api/articles', body)).status).toBe(201);
  });

  it('article lifecycle: sanitised draft, preview, publish, slug, public page, trending', async () => {
    const evil = '<h2>Intro</h2><p>Hello <script>alert(1)</script><a href="javascript:x">bad</a> <a href="https://lyftrr.com">ok</a></p><img src="https://evil.test/x.png">';
    const created = await as('lifter').post('/api/articles', { title: '5 PM Interview mistakes (and how to avoid them)', subtitle: 'Read this first', body_html: `${evil}${'<p>word </p>'.repeat(450)}`, tags: ['ProductDesign'] });
    expect(created.status).toBe(201);
    const art = created.body;
    expect(art.status).toBe('draft');
    expect(art.slug).toBeNull();
    expect(art.body_html).not.toContain('<script');
    expect(art.body_html).not.toContain('javascript:');
    expect(art.body_html).not.toContain('evil.test');
    expect(art.body_html).toContain('rel="noopener noreferrer nofollow"');
    expect(art.read_time_minutes).toBe(3);

    expect((await as('lifter').get(`/api/articles/${art.id}/preview`)).status).toBe(200);
    expect((await as('bob').get(`/api/articles/${art.id}/preview`)).status).toBe(403);
    expect((await as('bob').patch(`/api/articles/${art.id}`, { title: 'hijack' })).status).toBe(403);
    expect((await as('bob').get(`/api/posts/${art.id}`)).status).toBe(404);

    const empty = await as('lifter').post('/api/articles', { title: 'Empty', body_html: '' });
    expect((await as('lifter').post(`/api/articles/${empty.body.id}/publish`)).body.error).toBe('article_body_required');

    const edited = await as('lifter').patch(`/api/articles/${art.id}`, { subtitle: null, body_html: `<p>${'word '.repeat(700)}</p>` });
    expect(edited.body.read_time_minutes).toBe(4);
    const published = await as('lifter').post(`/api/articles/${art.id}/publish`);
    expect(published.status).toBe(200);
    expect(published.body.status).toBe('published');
    expect(published.body.slug).toMatch(/^5-pm-interview-mistakes-and-how-to-avoid-them-[0-9a-f]{6}$/);
    const slug = published.body.slug as string;
    const again = await as('lifter').post(`/api/articles/${art.id}/publish`);
    expect(again.body.slug).toBe(slug); // idempotent, slug never changes

    const pub = await request(app).get(`/api/articles/${slug}/public?ref=li_abc123`); // NO auth header
    expect(pub.status).toBe(200);
    expect(pub.body.og).toMatchObject({ type: 'article', site_name: 'Lyftrr', title: published.body.title, url: `https://lyftrr.com/a/${slug}` });
    expect(pub.body.canonical_url).toBe(`https://lyftrr.com/a/${slug}`);
    expect(pub.body.author).toMatchObject({ id: ids['lifter'], name: 'Priya Lifter' });
    expect(pub.body).not.toHaveProperty('body_json');
    expect(pub.body).not.toHaveProperty('author_id');
    expect((await request(app).get('/api/articles/does-not-exist/public')).status).toBe(404);
    // browser-side visit beacon: no auth, validated, 404 for unknown slugs, never errors on unknown refs
    expect((await request(app).post(`/api/articles/${slug}/visit`).send({ ref: 'li_abc123' })).status).toBe(204);
    expect((await request(app).post(`/api/articles/${slug}/visit`).send({ ref: 'bad ref!' })).status).toBe(400);
    expect((await request(app).post('/api/articles/does-not-exist/visit').send({ ref: 'li_abc123' })).status).toBe(404);

    const signedIn = await as('bob').get(`/api/articles/${slug}`);
    expect(signedIn.body.viewer).toEqual({ liked: false, bookmarked: false, is_author: false });
    expect(signedIn.body.body_html).toContain('word');

    // trending: engagement in the last 7 days, articles only
    await as('bob').post(`/api/posts/${art.id}/like`);
    await as('carol').post(`/api/posts/${art.id}/bookmark`);
    await as('dave').post(`/api/posts/${art.id}/comments`, { body: 'great' });
    const trending = await as('bob').get('/api/feed/trending?type=articles&range=7d');
    expect(trending.body.items[0]).toMatchObject({ id: art.id, likes: 1, read_time_minutes: 4, engagement_7d: 5 });
    expect((await as('bob').get('/api/bookmarks?type=article')).body.items).toEqual([]);
    await as('bob').post(`/api/posts/${art.id}/bookmark`);
    expect((await as('bob').get('/api/bookmarks?type=article')).body.items.map((i: { id: string }) => i.id)).toEqual([art.id]);

    // share + attribution: only refs we issued are recorded, visits de-duplicated
    const share = await as('bob').post(`/api/posts/${art.id}/share`, { channel: 'linkedin' });
    expect(share.body.share_url).toMatch(new RegExp(`^https://lyftrr.com/a/${slug}\\?ref=li_[0-9a-f]{8}$`));
    expect(share.body.share_count).toBe(1);
    const ref = share.body.ref_code as string;
    expect(await recordShareVisit({ postId: art.id, refCode: ref, visitorHash: 'v1' })).toBe(true);
    expect(await recordShareVisit({ postId: art.id, refCode: ref, visitorHash: 'v1' })).toBe(false);
    expect(await recordShareVisit({ postId: art.id, refCode: 'li_forged', visitorHash: 'v2' })).toBe(false);
    const visits = await pool.query(`SELECT channel FROM share_events WHERE post_id = $1 AND event_type = 'visit'`, [art.id]);
    expect(visits.rows).toEqual([{ channel: 'linkedin' }]);
    expect((await as('bob').post(`/api/posts/${art.id}/share`, { channel: 'myspace' })).status).toBe(400);

    // unpublished/removed articles are not public
    await as('lifter').del(`/api/posts/${art.id}`);
    expect((await request(app).get(`/api/articles/${slug}/public`)).status).toBe(404);
  });

  // ── reports, auto-hide, admin review, audit ────────────────────────────
  it('auto-hides at the report threshold; admin can dismiss (restore) or remove, with audit rows', async () => {
    const post = await mkPost('alice', `reportable content ${RUN}`);
    expect((await as('alice').post(`/api/posts/${post.id}/report`, { reason: 'spam' })).body.error).toBe('cannot_report_own_content');
    const r1 = await as('bob').post(`/api/posts/${post.id}/report`, { reason: 'spam', details: 'looks off' });
    expect(r1.status).toBe(201);
    expect((await as('bob').post(`/api/posts/${post.id}/report`, { reason: 'spam' })).body.error).toBe('already_reported');
    expect((await as('bob').post(`/api/posts/${post.id}/report`, { reason: 'nonsense' })).status).toBe(400);
    expect((await as('carol').get(`/api/posts/${post.id}`)).status).toBe(200); // below threshold
    await as('carol').post(`/api/posts/${post.id}/report`, { reason: 'spam' });
    await as('dave').post(`/api/posts/${post.id}/report`, { reason: 'harassment' });

    expect((await as('erin').get(`/api/posts/${post.id}`)).status).toBe(404); // auto-hidden
    expect((await as('alice').get(`/api/posts/${post.id}`)).status).toBe(200); // author still sees it
    expect((await as('erin').get('/api/feed?tab=posts&limit=30')).body.items.map((i: { id: string }) => i.id)).not.toContain(post.id);
    const hidden = await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'CONTENT_AUTO_HIDDEN' AND entity_id = $1`, [post.id]);
    expect(hidden.rows[0].n).toBe(1);

    const open = await pool.query(`SELECT id FROM content_reports WHERE target_id = $1 ORDER BY created_at LIMIT 1`, [post.id]);
    const dismissed = await adminResolveReport(null, open.rows[0].id, 'dismiss');
    expect(dismissed).toMatchObject({ status: 'resolved_dismissed', reports_resolved: 3 });
    expect((await as('erin').get(`/api/posts/${post.id}`)).status).toBe(200); // restored
    await expect(adminResolveReport(null, open.rows[0].id, 'remove')).rejects.toMatchObject({ code: 'report_already_resolved' });

    const bad = await mkPost('alice', `really bad content ${RUN}`);
    for (const u of ['bob', 'carol']) await as(u).post(`/api/posts/${bad.id}/report`, { reason: 'inappropriate' });
    const rep = await pool.query(`SELECT id FROM content_reports WHERE target_id = $1 LIMIT 1`, [bad.id]);
    expect(await adminResolveReport(null, rep.rows[0].id, 'remove', 'violates guidelines')).toMatchObject({ status: 'resolved_removed', reports_resolved: 2 });
    expect((await as('alice').get(`/api/posts/${bad.id}`)).status).toBe(404);
    const audit = await pool.query(`SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at`, [bad.id]);
    expect(audit.rows.map((r) => r.action)).toEqual(['CONTENT_REMOVED', 'CONTENT_REPORT_RESOLVED']);
  });

  it('reported comments are hidden at the threshold and keep counts consistent', async () => {
    const post = await mkPost('alice', `comment report target ${RUN}`);
    const c = (await as('bob').post(`/api/posts/${post.id}/comments`, { body: 'spammy comment' })).body;
    for (const u of ['carol', 'dave', 'erin']) expect((await as(u).post(`/api/comments/${c.id}/report`, { reason: 'spam' })).status).toBe(201);
    expect((await as('alice').get(`/api/posts/${post.id}/comments`)).body.items).toEqual([]);
    expect((await as('alice').get(`/api/posts/${post.id}`)).body.counts.comments).toBe(0);
  });

  it('rule-based screen hides link-flooded posts only when enabled', async () => {
    const spam = await mkPost('dave', `spam ${RUN} https://a.test https://b.test https://c.test https://d.test`);
    expect(await screenPost(spam.id)).toBe('flagged');
    expect((await as('erin').get(`/api/posts/${spam.id}`)).status).toBe(404);
    const fine = await mkPost('dave', `perfectly fine post ${RUN}`);
    expect(await screenPost(fine.id)).toBe('clean');
  });

  // ── rate limits (user-keyed) ───────────────────────────────────────────
  it('rate-limits post creation per USER, not per IP', async () => {
    await mkUser('spammer', 'riser', 'Spammer');
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await as('spammer').post('/api/posts', { body: `rate limited post ${i} ${RUN}` })).status);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(201));
    expect(statuses[10]).toBe(429);
    const limited = await as('spammer').post('/api/posts', { body: 'one more' });
    expect(limited.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(limited.headers['retry-after']).toBeDefined();
    // same IP, different user: unaffected
    expect((await as('bob').post('/api/posts', { body: `bob is fine ${RUN}` })).status).toBe(201);
  });

  it('enforces the hourly post cap from the database even when the limiter is reset', async () => {
    await mkUser('capped', 'riser', 'Capped');
    for (let i = 0; i < 10; i++) await mkPost('capped', `capped post ${i} ${RUN}`);
    resetContentLimiters();
    const res = await as('capped').post('/api/posts', { body: `eleventh ${RUN}` });
    expect(res.status).toBe(429);
    expect(res.body.error).toBe('hourly_post_limit');
    // drafts are exempt
    expect((await as('capped').post('/api/posts', { body: 'draft ok', save_as_draft: true })).status).toBe(201);
  });

  // ── media ──────────────────────────────────────────────────────────────
  it('issues signed upload URLs and validates type and size', async () => {
    const ok = await as('alice').post('/api/media/upload-url', { content_type: 'image/png', size_bytes: 1024 });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ method: 'PUT', max_bytes: 5242880 });
    expect(ok.body.upload_url).toContain(`feed/pending/${ids['alice']}/${ok.body.media_id}.png`);
    expect(ok.body.headers['x-goog-content-length-range']).toBe('1,5242880');
    ids['media1'] = ok.body.media_id;

    expect((await as('alice').post('/api/media/upload-url', { content_type: 'image/gif', size_bytes: 10 })).status).toBe(400);
    expect((await as('alice').post('/api/media/upload-url', { content_type: 'image/png', size_bytes: 6 * 1024 * 1024 })).status).toBe(400);
    expect((await as('bob').get(`/api/media/${ids['media1']}`)).status).toBe(403);
    expect((await as('alice').get(`/api/media/${ids['media1']}`)).body.status).toBe('pending');
  });

  it('media-scan re-encodes real images to WebP variants and rejects everything else', async () => {
    const png = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#19c6b0' } }).png().toBuffer();
    vi.mocked(downloadPrivateObject).mockResolvedValueOnce(png);
    expect(await processMedia(ids['media1']!)).toBe('ready');
    const ready = (await as('alice').get(`/api/media/${ids['media1']}`)).body;
    expect(ready).toMatchObject({ status: 'ready', width: 800, height: 533 }); // stored size = largest variant
    expect(Object.keys(ready.variants)).toEqual(['w400', 'w800']); // 1600 skipped: never upscale
    expect(ready.url).toBe(ready.variants.w800);
    expect(ready.variants.w400).toContain(`feed/${ids['alice']}/${ids['media1']}/400.webp`);
    expect(await processMedia(ids['media1']!)).toBe('skipped'); // idempotent

    const notImage = await as('alice').post('/api/media/upload-url', { content_type: 'image/jpeg', size_bytes: 20 });
    vi.mocked(downloadPrivateObject).mockResolvedValueOnce(Buffer.from('<?php echo 1; ?> definitely not a jpeg'));
    expect(await processMedia(notImage.body.media_id)).toBe('rejected');

    const gif = await as('alice').post('/api/media/upload-url', { content_type: 'image/png', size_bytes: 20 });
    vi.mocked(downloadPrivateObject).mockResolvedValueOnce(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).gif().toBuffer());
    expect(await processMedia(gif.body.media_id)).toBe('rejected'); // declared png, real gif

    const late = await as('alice').post('/api/media/upload-url', { content_type: 'image/png', size_bytes: 20 });
    vi.mocked(downloadPrivateObject).mockResolvedValueOnce(null);
    await expect(processMedia(late.body.media_id)).rejects.toThrow('object_not_uploaded_yet'); // BullMQ retries
  });

  it('attaches only the caller\'s own, non-rejected images (max 4) to a post', async () => {
    const mine = (await as('alice').post('/api/media/upload-url', { content_type: 'image/png', size_bytes: 10 })).body.media_id;
    const theirs = (await as('bob').post('/api/media/upload-url', { content_type: 'image/png', size_bytes: 10 })).body.media_id;
    expect((await as('alice').post('/api/posts', { body: 'steal', media_ids: [theirs] })).body.error).toBe('invalid_media');
    expect((await as('alice').post('/api/posts', { body: 'five', media_ids: Array(5).fill(mine) })).status).toBe(400);
    const post = await mkPost('alice', `photo post ${RUN}`, { media_ids: [mine] });
    const author = await as('alice').get(`/api/posts/${post.id}`);
    expect(author.body.media).toHaveLength(1); // author sees it while it is still being scanned
    expect((await as('bob').get(`/api/posts/${post.id}`)).body.media).toEqual([]); // others only see ready media
    expect((await as('alice').post('/api/posts', { body: 'reuse', media_ids: [mine] })).body.error).toBe('invalid_media');
  });

  // ── suggestions, account deletion ──────────────────────────────────────
  it('suggestions respond for risers with the expected shape', async () => {
    const res = await as('bob').get('/api/feed/suggestions?limit=3');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.risers)).toBe(true);
    expect(Array.isArray(res.body.lifters)).toBe(true);
    const lifterView = await as('lifter').get('/api/feed/suggestions');
    expect(lifterView.body).toEqual({ risers: [], lifters: [] });
  });

  it('account deletion takes down content and withdraws reactions so counters stay correct', async () => {
    await mkUser('leaver', 'riser', 'Leaver');
    const target = await mkPost('alice', `deletion target ${RUN}`);
    await as('leaver').post(`/api/posts/${target.id}/like`);
    await as('leaver').post(`/api/posts/${target.id}/bookmark`);
    await as('leaver').post(`/api/posts/${target.id}/comments`, { body: 'bye' });
    const own = await mkPost('leaver', `leaver own post ${RUN}`);
    expect((await as('alice').get(`/api/posts/${target.id}`)).body.counts).toMatchObject({ likes: 1, comments: 1, bookmarks: 1 });

    await handleAccountDeletion(ids['leaver']!);
    expect((await as('alice').get(`/api/posts/${target.id}`)).body.counts).toMatchObject({ likes: 0, comments: 0, bookmarks: 0 });
    expect((await as('bob').get(`/api/posts/${own.id}`)).status).toBe(404);
    expect((await as('alice').get(`/api/posts/${target.id}/comments`)).body.items).toEqual([]);
  });
});
