/* eslint-disable no-restricted-syntax -- test reads FEED_CONTRACT_* env directly; it never ships to the browser */
/**
 * CONTRACT TEST: runs the REAL frontend feed client (lib/feed-api.ts) against a REAL backend.
 * Skipped unless FEED_CONTRACT_API is set, e.g.
 *   FEED_CONTRACT_API=http://localhost:3992 FEED_USER_A=<uuid> FEED_USER_B=<uuid> FEED_LIFTER=<uuid> \
 *   npx vitest run src/lib/__tests__/feed-api.contract.test.ts
 * The backend must run with NODE_ENV=test (it then accepts the x-lyftrr-test-user-id header instead of Clerk).
 * FEED_LIFTER must be a verified Lifter (verification_status = approved).
 */
import { describe, it, expect, vi } from 'vitest';

const API = process.env['FEED_CONTRACT_API'] ?? '';
const RUN = Date.now().toString(36);
let currentUser = '';

vi.mock('@/config', () => ({
  config: {
    NEXT_PUBLIC_API_URL: process.env['FEED_CONTRACT_API'] ?? 'http://localhost:3992',
    NEXT_PUBLIC_FEED_MOCK: false,
    NEXT_PUBLIC_FEED_MOCK_SECTIONS: '',
  },
}));
vi.mock('@/lib/authed-fetch', () => ({
  authedFetch: (input: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('x-lyftrr-test-user-id', currentUser);
    return fetch(input, { ...init, headers });
  },
}));

import * as api from '@/lib/feed-api';

const as = (id: string | undefined) => {
  currentUser = id ?? '';
};
const A = process.env['FEED_USER_A'];
const B = process.env['FEED_USER_B'];
const LIFTER = process.env['FEED_LIFTER'];

const strOrNull = (v: unknown) => v === null || typeof v === 'string';

function expectPostShape(p: api.PostView) {
  expect(typeof p.id).toBe('string');
  expect(['post', 'article']).toContain(p.kind);
  expect(typeof p.body).toBe('string');
  expect(strOrNull(p.published_at)).toBe(true);
  expect(typeof p.author.name).toBe('string');
  expect(strOrNull(p.author.avatar_url)).toBe(true);
  expect(strOrNull(p.author.headline)).toBe(true);
  expect(Array.isArray(p.tags)).toBe(true);
  expect(Array.isArray(p.media)).toBe(true);
  expect(typeof p.counts.likes).toBe('number');
  expect(typeof p.counts.comments).toBe('number');
  expect(typeof p.counts.shares).toBe('number');
  expect(typeof p.viewer.liked).toBe('boolean');
  expect(typeof p.viewer.bookmarked).toBe('boolean');
}

describe.skipIf(!API || !A || !B || !LIFTER)('feed-api client <-> real backend', () => {
  let postId = '';
  let commentId = '';
  let articleId = '';
  let slug = '';

  it('create post (hashtags), list feed on every tab, read one, my posts', async () => {
    as(A);
    const post = await api.createPost({ body: `Contract test post ${RUN} #ProductDesign #AI/ML` });
    expectPostShape(post);
    expect(post.status).toBe('published');
    expect(post.tags.map((t) => t.tag)).toContain('ai/ml');
    postId = post.id;

    as(B);
    for (const tab of ['for-you', 'posts', 'articles'] as const) {
      const page = await api.fetchFeed({ tab, limit: 10 });
      expect(Array.isArray(page.items)).toBe(true);
      expect(strOrNull(page.next_cursor)).toBe(true);
      page.items.forEach(expectPostShape);
    }
    expect((await api.fetchFeed({ tab: 'posts', limit: 30 })).items.map((i) => i.id)).toContain(postId);
    expectPostShape(await api.fetchPost(postId));

    as(A);
    const draft = await api.createPost({ body: `draft ${RUN}`, save_as_draft: true });
    expect(draft.status).toBe('draft');
    expect((await api.fetchMyPosts({ status: 'draft' })).items.map((i) => i.id)).toContain(draft.id);
  });

  it('error mapping: duplicate content, validation, 404 and rate-limit shapes surface as FeedApiError', async () => {
    as(A);
    await expect(api.createPost({ body: `Contract test post ${RUN} #ProductDesign #AI/ML` })).rejects.toMatchObject({
      status: 409,
      code: 'duplicate_content',
    });
    await expect(api.createPost({ body: '   ' })).rejects.toMatchObject({ status: 400, code: 'empty_post' });
    await expect(api.fetchPost('00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({ status: 404 });
    await expect(api.fetchPost('not-a-uuid')).rejects.toMatchObject({ status: 404 });
  });

  it('engagement: like / bookmark / share / poll / report', async () => {
    as(B);
    expect(await api.toggleLikePost(postId)).toEqual({ liked: true, like_count: 1 });
    expect(await api.toggleBookmarkPost(postId)).toEqual({ bookmarked: true, bookmark_count: 1 });
    const share = await api.sharePost(postId, 'linkedin');
    expect(share.ref_code).toMatch(/^li_/);
    expect(share.share_url).toContain(`ref=${share.ref_code}`);
    expect(share.share_count).toBe(1);

    as(A);
    const poll = await api.createPost({ body: `Which? ${RUN}`, poll: { options: ['React', 'Vue'] } });
    expect(poll.poll?.options).toHaveLength(2);
    as(B);
    const voted = await api.votePoll(poll.id, poll.poll!.options[0]!.id);
    expect(voted.poll.total_votes).toBe(1);
    expect(voted.poll.my_vote_option_id).toBe(poll.poll!.options[0]!.id);
    await expect(api.votePoll(poll.id, poll.poll!.options[1]!.id)).rejects.toMatchObject({ code: 'already_voted' });

    expect(await api.reportPost(postId, 'spam', 'contract test')).toMatchObject({ reported: true });
    await expect(api.reportPost(postId, 'spam')).rejects.toMatchObject({ code: 'already_reported' });
  });

  it('comments: create, reply, thread, like, load replies, delete, report', async () => {
    as(B);
    const c = await api.createComment(postId, 'Great post');
    commentId = c.id;
    expect(c.parent_id).toBeNull();
    as(A);
    const reply = await api.createReply(commentId, 'Thanks!');
    expect(reply.parent_id).toBe(commentId);
    const replyToReply = await api.createReply(reply.id, 'Nested');
    expect(replyToReply.parent_id).toBe(commentId); // flattened to the thread root

    const list = await api.fetchComments(postId);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]!.reply_count).toBe(2);
    expect(list.items[0]!.replies?.map((r) => r.id)).toEqual([reply.id, replyToReply.id]);
    expect((await api.fetchReplies(commentId)).items).toHaveLength(2);

    expect(await api.toggleLikeComment(commentId)).toEqual({ liked: true, like_count: 1 });
    as(B);
    expect(await api.reportComment(reply.id, 'spam')).toMatchObject({ reported: true });
    as(A);
    await api.deleteComment(replyToReply.id); // 204 -> resolves
    expect((await api.fetchPost(postId)).counts.comments).toBe(2);
  });

  it('impressions, analytics, saved articles, trending, suggestions, permissions', async () => {
    as(B);
    expect((await api.recordImpressions([postId])).recorded).toBe(1);
    expect((await api.recordImpressions([postId])).recorded).toBe(0);

    as(A);
    const an = await api.fetchMyAnalytics();
    for (const k of ['impressions', 'posts', 'articles', 'comments', 'likes', 'saves'] as const) {
      expect(typeof an[k]).toBe('number');
    }
    expect(an.posts).toBeGreaterThanOrEqual(1);
    expect(an.impressions).toBeGreaterThanOrEqual(1);

    const trending = await api.fetchTrendingArticles(5);
    expect(trending.range).toBe('7d');
    expect(Array.isArray(trending.items)).toBe(true);

    as(B);
    const sug = await api.fetchSuggestions(3);
    expect(Array.isArray(sug.risers)).toBe(true);
    expect(Array.isArray(sug.lifters)).toBe(true);
    sug.risers.forEach((r) => {
      expect(['none', 'pending_sent', 'pending_received', 'connected']).toContain(r.connect_status);
      expect(r.match_score === null || typeof r.match_score === 'number').toBe(true);
    });

    expect((await api.fetchFeedPermissions()).can_write_articles).toBe(false);
    as(LIFTER);
    expect((await api.fetchFeedPermissions()).can_write_articles).toBe(true);
    const saved = await api.fetchSavedArticles({ limit: 5 });
    expect(Array.isArray(saved.items)).toBe(true);
  });

  it('articles: gating, draft, edit, preview, publish, signed-in read, public read, visit beacon, saved list, trending', async () => {
    as(A);
    await expect(api.createArticle({ title: 'Nope', body_html: '<p>x</p>', body_json: {} })).rejects.toMatchObject({
      status: 403,
      code: 'articles_lifters_only',
    });

    as(LIFTER);
    const html = `<h2>Intro</h2><p>${'word '.repeat(450)}<a href="javascript:x">bad</a><script>alert(1)</script></p>`;
    const art = await api.createArticle({ title: `Contract article ${RUN}`, subtitle: 'sub', body_json: { type: 'doc' }, body_html: html, tags: ['ProductDesign'] });
    articleId = art.id;
    expect(art.status).toBe('draft');
    expect(art.body_html).not.toContain('<script');
    expect(art.body_html).not.toContain('javascript:');
    expect(art.read_time_minutes).toBe(3);

    const edited = await api.updateArticle(articleId, { subtitle: undefined, body_html: `<p>${'word '.repeat(700)}</p>` });
    expect(edited.read_time_minutes).toBe(4);
    expect((await api.previewArticle(articleId)).id).toBe(articleId);
    as(B);
    await expect(api.previewArticle(articleId)).rejects.toMatchObject({ status: 403 });

    as(LIFTER);
    const pub = await api.publishArticle(articleId);
    expect(pub.status).toBe('published');
    slug = pub.slug as string;
    expect(slug).toMatch(/^contract-article-[a-z0-9]+-[0-9a-f]{6}$/);

    as(B);
    const read = await api.fetchArticleBySlug(slug);
    expect(read.viewer).toEqual({ liked: false, bookmarked: false, is_author: false });
    expect(read.body_html).toContain('word');
    await api.toggleBookmarkPost(articleId);
    expect((await api.fetchSavedArticles({ limit: 5 })).items.map((i) => i.id)).toContain(articleId);
    await api.toggleLikePost(articleId);
    await api.createComment(articleId, 'nice article');
    const trending = await api.fetchTrendingArticles(5);
    expect(trending.items[0]).toMatchObject({ id: articleId, likes: 1 });
    expect(typeof trending.items[0]!.slug).toBe('string');

    // public page: no auth header at all
    as('');
    const publicView = await api.fetchPublicArticle(slug);
    expect(publicView.canonical_url).toContain(`/a/${slug}`);
    expect(publicView.og.type).toBe('article');
    expect(publicView.author.id).toBe(LIFTER);
    expect(publicView).not.toHaveProperty('body_json');
    await expect(api.recordArticleVisit(slug, 'li_abc123')).resolves.toBeUndefined();
    await expect(api.fetchPublicArticle('does-not-exist')).rejects.toMatchObject({ status: 404 });
  });

  it('media upload without storage configured returns a clear error code (no crash)', async () => {
    as(A);
    await expect(
      api.requestMediaUploadUrl({ content_type: 'image/png', size_bytes: 1000, purpose: 'post' }),
    ).rejects.toMatchObject({ status: 503, code: 'uploads_not_configured' });
  });
});
