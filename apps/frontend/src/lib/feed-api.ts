import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import {
  MOCK_ANALYTICS,
  MOCK_SAVED_ARTICLES,
  MOCK_TRENDING_ARTICLES,
  MOCK_SUGGESTIONS,
  MOCK_FEED_ITEMS,
  MOCK_ARTICLE_DETAIL,
  MOCK_COMMENTS,
  MOCK_PUBLIC_ARTICLE,
} from './feed-mock-data';

// ==========================================
// Types
// ==========================================

export type PostKind = 'post' | 'article';
export type PostStatus = 'draft' | 'scheduled' | 'published' | 'removed';
export type FeedTab = 'for-you' | 'posts' | 'articles';

export interface AuthorInfo {
  id: string;
  name: string;
  avatar_url: string | null;
  headline: string | null;
  current_role?: string | null;
  current_company?: string | null;
}

export interface PostTag {
  tag: string;
  skill_key: string | null;
}

export interface MediaVariantMap {
  [variant: string]: string;
}

export interface MediaItem {
  id: string;
  media_type: 'image' | 'video';
  url: string | null;
  variants: MediaVariantMap | null;
  width?: number;
  height?: number;
  status: 'pending' | 'ready' | 'rejected';
}

export interface PollOption {
  id: string;
  label: string;
  vote_count: number;
}

export interface PollData {
  id: string;
  ends_at: string | null;
  closed: boolean;
  total_votes: number;
  my_vote_option_id: string | null;
  options: PollOption[];
}

export interface PostCounts {
  likes: number;
  comments: number;
  shares: number;
  bookmarks: number;
  impressions?: number;
}

export interface ViewerState {
  liked: boolean;
  bookmarked: boolean;
  is_author: boolean;
}

export interface PostView {
  id: string;
  kind: PostKind;
  status: PostStatus;
  title: string | null;
  subtitle: string | null;
  slug: string | null;
  body: string;
  body_html?: string | null;
  body_json?: Record<string, unknown> | null;
  excerpt: string | null;
  cover_url: string | null;
  read_time_minutes: number | null;
  published_at: string | null;
  scheduled_at: string | null;
  created_at: string;
  updated_at: string;
  author: AuthorInfo;
  tags: PostTag[];
  media: MediaItem[];
  poll: PollData | null;
  counts: PostCounts;
  viewer: ViewerState;
}

export interface CommentViewerState {
  liked: boolean;
  is_author: boolean;
}

export interface CommentView {
  id: string;
  post_id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  author: AuthorInfo;
  like_count: number;
  reply_count: number;
  viewer: CommentViewerState;
  replies?: CommentView[];
}

export interface FeedPageResponse {
  items: PostView[];
  next_cursor: string | null;
}

export interface CommentsResponse {
  items: CommentView[];
  next_cursor: string | null;
}

export interface FeedAnalytics {
  impressions: number;
  posts: number;
  articles: number;
  comments: number;
  likes: number;
  saves: number;
}

export interface TrendingArticle {
  id: string;
  slug: string | null;
  title: string | null;
  read_time_minutes: number | null;
  likes: number;
  cover_url: string | null;
  author: { id: string; name: string };
  engagement_7d: number;
}

export interface TrendingResponse {
  range: string;
  items: TrendingArticle[];
}

export interface RiserSuggestion {
  id: string;
  name: string;
  avatar_url: string | null;
  headline: string | null;
  match_score: number | null;
  connect_status: 'none' | 'pending_sent' | 'pending_received' | 'connected';
}

export interface LifterSuggestion {
  id: string;
  name: string;
  avatar_url: string | null;
  headline: string | null;
  match_score: number | null;
}

export interface FeedSuggestions {
  risers: RiserSuggestion[];
  lifters: LifterSuggestion[];
}

export interface PublicArticleView {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  excerpt: string | null;
  cover_url: string | null;
  body_html: string;
  read_time_minutes: number | null;
  published_at: string;
  updated_at: string;
  author: {
    id: string;
    name: string;
    avatar_url: string | null;
    headline: string | null;
  };
  tags: PostTag[];
  counts: { likes: number; comments: number; shares: number };
  canonical_url: string;
  og: {
    type: string;
    site_name: string;
    title: string;
    description: string;
    image: string | null;
    url: string;
    published_time: string;
    author: string;
  };
}

export interface UploadUrlResponse {
  media_id: string;
  upload_url: string;
  method: string;
  headers: Record<string, string>;
  expires_in: number;
  max_bytes: number;
}

export interface MediaStatusResponse {
  media_id: string;
  status: 'pending' | 'ready' | 'rejected';
  url: string | null;
  variants: MediaVariantMap | null;
  width: number | null;
  height: number | null;
}

export interface CreatePostPayload {
  body: string;
  media_ids?: string[];
  poll?: {
    options: string[];
    ends_at?: string;
  };
  scheduled_at?: string | null;
  save_as_draft?: boolean;
}

export interface CreateArticlePayload {
  title: string;
  subtitle?: string;
  body_json: Record<string, unknown>;
  body_html: string;
  cover_media_id?: string;
  tags?: string[];
}

export interface ShareResponse {
  ref_code: string;
  share_url: string;
  share_count: number;
}

export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'misinformation'
  | 'inappropriate'
  | 'off_topic'
  | 'other';

/** Plain-language text for the anti-spam / restriction rules the server can answer with (null = not one of them). */
const FEED_RULE_MESSAGES: Record<string, string> = {
  feed_restricted: 'Your posting is currently restricted for violating community guidelines.',
  links_not_allowed: 'You cannot add links right now.',
  blocked_link: 'This links to a website that is not allowed (shortened or blocked link).',
  too_many_links: 'Too many links. Please keep it to 3 links or fewer.',
  new_account_links_blocked: 'Links are available once your account is a few days old. Please post without links for now.',
  new_account_post_limit: 'New accounts can publish a limited number of posts per day. Please try again tomorrow.',
};
export function feedRuleMessage(err: unknown): string | null {
  const code = (err as { code?: string } | null)?.code;
  return (code && FEED_RULE_MESSAGES[code]) || null;
}

export class FeedApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'FeedApiError';
  }
}

// ==========================================
// Base Client Helper
// ==========================================

export type FeedMockSection =
  | 'feed' | 'posts' | 'engagement' | 'comments' | 'analytics' | 'trending'
  | 'suggestions' | 'saved' | 'media' | 'articles' | 'public';

/**
 * Mock switch. NEXT_PUBLIC_FEED_MOCK=true  -> everything is fake (original behaviour).
 * NEXT_PUBLIC_FEED_MOCK=false + NEXT_PUBLIC_FEED_MOCK_SECTIONS=analytics,trending,...
 * -> only the listed sections stay fake while the rest use the real API. This lets the real backend be
 * wired in one section at a time; removing a name from the list switches that section to real, adding
 * it back restores the fake data instantly (the mock code is never deleted).
 */
const MOCK_SECTIONS: ReadonlySet<string> = new Set(
  (config.NEXT_PUBLIC_FEED_MOCK_SECTIONS ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean),
);

const isMock = (section: FeedMockSection) =>
  Boolean(config.NEXT_PUBLIC_FEED_MOCK) || MOCK_SECTIONS.has(section);

/**
 * Demo filler (fake saved/trending/suggestion/article cards padded into the real lists).
 * Only on when NEXT_PUBLIC_FEED_MOCK=true. With NEXT_PUBLIC_FEED_MOCK=false the screens show real database content only.
 */
export const DEMO_FILL_ENABLED = Boolean(config.NEXT_PUBLIC_FEED_MOCK);

async function parseResponse<T>(res: Response): Promise<T> {
  if (res.status === 204) {
    return null as unknown as T;
  }

  let json: Record<string, unknown> | null = null;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    const errorCode = typeof json?.error === 'string' ? json.error : (json?.error as { code?: string })?.code;
    const errorMessage =
      (json?.error as { message?: string })?.message ||
      (typeof json?.error === 'string' ? json.error : `Request failed with status ${res.status}`);
    const retryAfter = res.headers.get('Retry-After');
    const retrySeconds = retryAfter ? parseInt(retryAfter, 10) : undefined;

    throw new FeedApiError(errorMessage, res.status, errorCode, retrySeconds);
  }

  return json as unknown as T;
}

// ==========================================
// Feed Endpoints
// ==========================================

export async function fetchFeed(params: {
  tab?: FeedTab;
  cursor?: string | null;
  limit?: number;
}): Promise<FeedPageResponse> {
  if (isMock('feed')) {
    const tab = params.tab ?? 'for-you';
    let filtered = MOCK_FEED_ITEMS;
    if (tab === 'posts') filtered = MOCK_FEED_ITEMS.filter((i) => i.kind === 'post');
    if (tab === 'articles') filtered = MOCK_FEED_ITEMS.filter((i) => i.kind === 'article');
    return { items: filtered, next_cursor: null };
  }

  const query = new URLSearchParams();
  if (params.tab) query.set('tab', params.tab);
  if (params.cursor) query.set('cursor', params.cursor);
  if (params.limit) query.set('limit', String(params.limit));

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/feed?${query.toString()}`);
  return parseResponse<FeedPageResponse>(res);
}

export interface FeedPermissions {
  can_write_articles: boolean;
}

export async function fetchFeedPermissions(): Promise<FeedPermissions> {
  if (isMock('articles')) return { can_write_articles: true };
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/feed/permissions`);
  return parseResponse<FeedPermissions>(res);
}

export async function fetchMyAnalytics(): Promise<FeedAnalytics> {
  if (isMock('analytics')) return MOCK_ANALYTICS;
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/feed/analytics/me`);
  return parseResponse<FeedAnalytics>(res);
}

export async function fetchTrendingArticles(limit = 5): Promise<TrendingResponse> {
  if (isMock('trending')) return { range: '7d', items: MOCK_TRENDING_ARTICLES };
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/feed/trending?type=articles&range=7d&limit=${limit}`,
  );
  return parseResponse<TrendingResponse>(res);
}

export async function fetchSuggestions(limit = 3): Promise<FeedSuggestions> {
  if (isMock('suggestions')) return MOCK_SUGGESTIONS;
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/feed/suggestions?limit=${limit}`);
  return parseResponse<FeedSuggestions>(res);
}

export async function recordImpressions(postIds: string[]): Promise<{ recorded: number }> {
  if (isMock('feed')) return { recorded: postIds.length };
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/feed/impressions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ post_ids: postIds }),
  });
  return parseResponse<{ recorded: number }>(res);
}

export async function fetchSavedArticles(params?: {
  cursor?: string | null;
  limit?: number;
}): Promise<FeedPageResponse> {
  if (isMock('saved')) return { items: MOCK_SAVED_ARTICLES, next_cursor: null };
  const query = new URLSearchParams({ type: 'article' });
  if (params?.cursor) query.set('cursor', params.cursor);
  if (params?.limit) query.set('limit', String(params.limit));
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/bookmarks?${query.toString()}`);
  return parseResponse<FeedPageResponse>(res);
}

// ==========================================
// Posts Endpoints
// ==========================================

export async function createPost(payload: CreatePostPayload): Promise<PostView> {
  if (isMock('posts')) {
    const newPost: PostView = {
      ...MOCK_FEED_ITEMS[0],
      id: `post-${Date.now()}`,
      body: payload.body,
      status: payload.save_as_draft ? 'draft' : 'published',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      counts: { likes: 0, comments: 0, shares: 0, bookmarks: 0 },
      viewer: { liked: false, bookmarked: false, is_author: true },
    };
    return newPost;
  }

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<PostView>(res);
}

export async function fetchMyPosts(params: {
  status?: 'draft' | 'scheduled' | 'published';
  kind?: 'post' | 'article';
  cursor?: string | null;
  limit?: number;
}): Promise<FeedPageResponse> {
  if (isMock('posts')) {
    return {
      items: MOCK_FEED_ITEMS.filter((p) => (params.status ? p.status === params.status : true)),
      next_cursor: null,
    };
  }

  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.kind) query.set('kind', params.kind);
  if (params.cursor) query.set('cursor', params.cursor);
  if (params.limit) query.set('limit', String(params.limit));

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts/mine?${query.toString()}`);
  return parseResponse<FeedPageResponse>(res);
}

export async function fetchPost(id: string): Promise<PostView> {
  if (isMock('posts')) {
    const found = MOCK_FEED_ITEMS.find((p) => p.id === id);
    if (!found) throw new FeedApiError('Post not found', 404, 'post_not_found');
    return found;
  }

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts/${id}`);
  return parseResponse<PostView>(res);
}

export async function updatePost(
  id: string,
  data: Partial<CreatePostPayload> & { publish_now?: boolean },
): Promise<PostView> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return parseResponse<PostView>(res);
}

export async function deletePost(id: string): Promise<void> {
  if (isMock('posts')) return;
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts/${id}`, {
    method: 'DELETE',
  });
  await parseResponse<void>(res);
}

export async function toggleLikePost(id: string): Promise<{ liked: boolean; like_count: number }> {
  if (isMock('engagement')) return { liked: true, like_count: 101 };
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts/${id}/like`, {
    method: 'POST',
  });
  return parseResponse<{ liked: boolean; like_count: number }>(res);
}

export async function toggleBookmarkPost(
  id: string,
): Promise<{ bookmarked: boolean; bookmark_count: number }> {
  if (isMock('engagement')) return { bookmarked: true, bookmark_count: 5 };
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts/${id}/bookmark`, {
    method: 'POST',
  });
  return parseResponse<{ bookmarked: boolean; bookmark_count: number }>(res);
}

export async function sharePost(
  id: string,
  channel: 'linkedin' | 'x' | 'whatsapp' | 'facebook' | 'email' | 'copy_link' | 'other',
): Promise<ShareResponse> {
  if (isMock('engagement')) {
    return {
      ref_code: 'mock_ref_123',
      share_url: `https://lyftrr.com/feeds/posts/${id}?ref=mock_ref_123`,
      share_count: 11,
    };
  }

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts/${id}/share`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel }),
  });
  return parseResponse<ShareResponse>(res);
}

export async function votePoll(id: string, optionId: string): Promise<{ poll: PollData }> {
  if (isMock('engagement')) {
    return {
      poll: {
        id: 'poll-1',
        ends_at: null,
        closed: false,
        total_votes: 1,
        my_vote_option_id: optionId,
        options: [
          { id: optionId, label: 'Selected Option', vote_count: 1 },
          { id: 'opt-2', label: 'Other Option', vote_count: 0 },
        ],
      },
    };
  }

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts/${id}/poll/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ option_id: optionId }),
  });
  return parseResponse<{ poll: PollData }>(res);
}

export async function reportPost(
  id: string,
  reason: ReportReason,
  details?: string,
): Promise<{ reported: boolean; report_id: string }> {
  if (isMock('engagement')) return { reported: true, report_id: 'mock-report-id' };
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts/${id}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason, details: details || undefined }),
  });
  return parseResponse<{ reported: boolean; report_id: string }>(res);
}

// ==========================================
// Comments Endpoints
// ==========================================

export async function fetchComments(
  postId: string,
  cursor?: string | null,
  limit = 20,
): Promise<CommentsResponse> {
  if (isMock('comments')) return { items: MOCK_COMMENTS, next_cursor: null };

  const query = new URLSearchParams({ limit: String(limit) });
  if (cursor) query.set('cursor', cursor);

  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/posts/${postId}/comments?${query.toString()}`,
  );
  return parseResponse<CommentsResponse>(res);
}

export async function createComment(postId: string, body: string): Promise<CommentView> {
  if (isMock('comments')) {
    const newComment: CommentView = {
      id: `c-${Date.now()}`,
      post_id: postId,
      parent_id: null,
      body,
      created_at: new Date().toISOString(),
      author: {
        id: 'me',
        name: 'Alan Smith',
        avatar_url: '/images/akash-rai-avatar.png',
        headline: 'Product Designer',
      },
      like_count: 0,
      reply_count: 0,
      viewer: { liked: false, is_author: true },
      replies: [],
    };
    return newComment;
  }

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/posts/${postId}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  return parseResponse<CommentView>(res);
}

export async function fetchReplies(
  commentId: string,
  cursor?: string | null,
  limit = 20,
): Promise<CommentsResponse> {
  if (isMock('comments')) return { items: [], next_cursor: null };

  const query = new URLSearchParams({ limit: String(limit) });
  if (cursor) query.set('cursor', cursor);

  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/comments/${commentId}/replies?${query.toString()}`,
  );
  return parseResponse<CommentsResponse>(res);
}

export async function createReply(commentId: string, body: string): Promise<CommentView> {
  if (isMock('comments')) {
    const newReply: CommentView = {
      id: `rep-${Date.now()}`,
      post_id: 'post-1',
      parent_id: commentId,
      body,
      created_at: new Date().toISOString(),
      author: {
        id: 'me',
        name: 'Alan Smith',
        avatar_url: '/images/akash-rai-avatar.png',
        headline: 'Product Designer',
      },
      like_count: 0,
      reply_count: 0,
      viewer: { liked: false, is_author: true },
    };
    return newReply;
  }

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/comments/${commentId}/replies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  return parseResponse<CommentView>(res);
}

export async function toggleLikeComment(
  commentId: string,
): Promise<{ liked: boolean; like_count: number }> {
  if (isMock('comments')) return { liked: true, like_count: 101 };
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/comments/${commentId}/like`, {
    method: 'POST',
  });
  return parseResponse<{ liked: boolean; like_count: number }>(res);
}

export async function deleteComment(commentId: string): Promise<void> {
  if (isMock('comments')) return;
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/comments/${commentId}`, {
    method: 'DELETE',
  });
  await parseResponse<void>(res);
}

export async function reportComment(
  commentId: string,
  reason: ReportReason,
  details?: string,
): Promise<{ reported: boolean; report_id: string }> {
  if (isMock('comments')) return { reported: true, report_id: 'mock-report-id' };
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/comments/${commentId}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason, details: details || undefined }),
  });
  return parseResponse<{ reported: boolean; report_id: string }>(res);
}

// ==========================================
// Media Endpoints
// ==========================================

export async function requestMediaUploadUrl(payload: {
  content_type: string;
  size_bytes: number;
  purpose: 'post' | 'article_cover' | 'article_inline';
}): Promise<UploadUrlResponse> {
  if (isMock('media')) {
    return {
      media_id: `mock-media-${Date.now()}`,
      upload_url: 'https://example.com/mock-upload',
      method: 'PUT',
      headers: { 'Content-Type': payload.content_type },
      expires_in: 600,
      max_bytes: 5242880,
    };
  }

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/media/upload-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<UploadUrlResponse>(res);
}

export async function completeMediaUpload(mediaId: string): Promise<void> {
  if (isMock('media')) return;
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/media/${mediaId}/complete`, {
    method: 'POST',
  });
  await parseResponse<void>(res);
}

export async function checkMediaStatus(mediaId: string): Promise<MediaStatusResponse> {
  if (isMock('media')) {
    return {
      media_id: mediaId,
      status: 'ready',
      url: '/images/feeds-sample-jia.jpg',
      variants: {
        w400: '/images/feeds-sample-jia.jpg',
        w800: '/images/feeds-sample-jia.jpg',
      },
      width: 800,
      height: 500,
    };
  }

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/media/${mediaId}`);
  return parseResponse<MediaStatusResponse>(res);
}

// ==========================================
// Articles Endpoints
// ==========================================

export async function createArticle(payload: CreateArticlePayload): Promise<PostView> {
  if (isMock('articles')) {
    return {
      ...MOCK_ARTICLE_DETAIL,
      id: `art-${Date.now()}`,
      title: payload.title,
      subtitle: payload.subtitle || null,
      body_html: payload.body_html,
      status: 'draft',
    };
  }

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/articles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<PostView>(res);
}

export async function updateArticle(
  id: string,
  payload: Partial<CreateArticlePayload>,
): Promise<PostView> {
  if (isMock('articles')) return MOCK_ARTICLE_DETAIL;
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/articles/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<PostView>(res);
}

export async function publishArticle(id: string): Promise<PostView> {
  if (isMock('articles')) return { ...MOCK_ARTICLE_DETAIL, status: 'published' };
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/articles/${id}/publish`, {
    method: 'POST',
  });
  return parseResponse<PostView>(res);
}

export async function previewArticle(id: string): Promise<PostView> {
  if (isMock('articles')) return MOCK_ARTICLE_DETAIL;
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/articles/${id}/preview`);
  return parseResponse<PostView>(res);
}

export async function fetchArticleBySlug(slug: string): Promise<PostView> {
  if (isMock('articles')) return MOCK_ARTICLE_DETAIL;
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/articles/${slug}`);
  return parseResponse<PostView>(res);
}

export async function fetchPublicArticle(slug: string): Promise<PublicArticleView> {
  if (isMock('public')) return MOCK_PUBLIC_ARTICLE;
  const url = `${config.NEXT_PUBLIC_API_URL}/api/articles/${slug}/public`;
  const res = await fetch(url, {
    next: { revalidate: 60 },
  });
  return parseResponse<PublicArticleView>(res);
}

export async function recordArticleVisit(slug: string, ref: string): Promise<void> {
  if (isMock('public')) return;
  try {
    await fetch(`${config.NEXT_PUBLIC_API_URL}/api/articles/${slug}/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref }),
    });
  } catch {
    // Ignore errors per spec (fire-and-forget)
  }
}
