import type { Request, Response } from 'express';
import type { ZodType } from 'zod';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '../db';
import {
  posts, postTags, postMedia, postReactions, postBookmarks, polls, pollOptions, pollVotes, users, profiles,
} from '../db/schema';
import { authenticateTrajectoryRequest, type TrajectoryAuthContext } from '../middleware/trajectory-auth';

// ── Errors ────────────────────────────────────────────────────────────────

/** Domain error carrying the HTTP status and the machine code returned as `{ error: code }`. */
export class FeedError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

export const notFound = (what = 'not_found') => new FeedError(404, what);
export const forbidden = (code = 'forbidden') => new FeedError(403, code);
export const badRequest = (code: string, extra: Record<string, unknown> = {}) => new FeedError(400, code, extra);
export const conflict = (code: string) => new FeedError(409, code);

/** Same envelope the rest of the API uses: `{ error: '<code>' }` (+ `issues` for validation). */
export function sendError(res: Response, err: unknown): void {
  if (res.headersSent) return;
  if (err instanceof FeedError) {
    res.status(err.status).json({ error: err.code, ...err.extra });
    return;
  }
  console.error('[feed] unhandled error', err);
  res.status(500).json({ error: 'internal_error' });
}

export async function authOr401(req: Request, res: Response): Promise<TrajectoryAuthContext | null> {
  const ctx = await authenticateTrajectoryRequest(req);
  if (!ctx) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return ctx;
}

export function parseOr400<T>(schema: ZodType<T>, data: unknown, res: Response, kind: 'body' | 'query' = 'body'): T | null {
  const parsed = schema.safeParse(data ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: kind === 'query' ? 'invalid_query' : 'invalid_body', issues: parsed.error.issues });
    return null;
  }
  return parsed.data;
}

// ── Cursors ───────────────────────────────────────────────────────────────

export function encodeCursor(value: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function decodeCursor<T extends Record<string, unknown>>(cursor: string | undefined): T | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    throw badRequest('invalid_cursor');
  }
}

// ── Views ─────────────────────────────────────────────────────────────────

export interface AuthorView {
  id: string;
  name: string;
  avatar_url: string | null;
  headline: string | null;
  current_role: string | null;
  current_company: string | null;
}

export function buildHeadline(role: string | null | undefined, company: string | null | undefined): string | null {
  const parts = [role?.trim(), company?.trim()].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

export interface PostView {
  id: string;
  kind: 'post' | 'article';
  status: string;
  title: string | null;
  subtitle: string | null;
  slug: string | null;
  body: string;
  body_html?: string | null;
  excerpt: string | null;
  cover_url: string | null;
  read_time_minutes: number | null;
  published_at: string | null;
  scheduled_at: string | null;
  created_at: string;
  updated_at: string;
  author: AuthorView;
  tags: Array<{ tag: string; skill_key: string | null }>;
  media: Array<{
    id: string;
    media_type: string;
    url: string | null;
    variants: Record<string, string> | null;
    width: number | null;
    height: number | null;
    status: string;
  }>;
  poll: {
    id: string;
    ends_at: string | null;
    closed: boolean;
    total_votes: number;
    my_vote_option_id: string | null;
    options: Array<{ id: string; label: string; vote_count: number }>;
  } | null;
  counts: { likes: number; comments: number; shares: number; bookmarks: number; impressions?: number };
  viewer: { liked: boolean; bookmarked: boolean; is_author: boolean };
}

export interface HydrateOptions {
  /** Include sanitised article `body_html` (detail/preview views only). */
  includeHtml?: boolean;
  /** Author views show media that is still being scanned; public views only show `ready`. */
  includePendingMedia?: boolean;
}

/** Loads full views for `ids`, preserving the given order. Visibility is the CALLER's responsibility. */
export async function hydratePosts(
  ids: string[],
  viewerId: string | null,
  opts: HydrateOptions = {},
): Promise<PostView[]> {
  if (ids.length === 0) return [];
  const db = getDb();

  const rows = await db
    .select({
      p: posts,
      author_name: users.name,
      author_avatar: users.avatar_url,
      current_role: profiles.current_role,
      current_company: profiles.current_company,
    })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.author_id))
    .leftJoin(profiles, eq(profiles.user_id, posts.author_id))
    .where(inArray(posts.id, ids));

  const [tagRows, mediaRows, pollRows, likedRows, savedRows] = await Promise.all([
    db.select().from(postTags).where(inArray(postTags.post_id, ids)),
    db
      .select()
      .from(postMedia)
      .where(
        and(
          inArray(postMedia.post_id, ids),
          opts.includePendingMedia ? sql`${postMedia.status} <> 'rejected'` : eq(postMedia.status, 'ready'),
        ),
      )
      .orderBy(asc(postMedia.position)),
    db.select().from(polls).where(inArray(polls.post_id, ids)),
    viewerId
      ? db.select({ post_id: postReactions.post_id }).from(postReactions).where(and(eq(postReactions.user_id, viewerId), inArray(postReactions.post_id, ids)))
      : Promise.resolve([]),
    viewerId
      ? db.select({ post_id: postBookmarks.post_id }).from(postBookmarks).where(and(eq(postBookmarks.user_id, viewerId), inArray(postBookmarks.post_id, ids)))
      : Promise.resolve([]),
  ]);

  const pollIds = pollRows.map((p) => p.id);
  const [optionRows, voteRows] = pollIds.length
    ? await Promise.all([
        db.select().from(pollOptions).where(inArray(pollOptions.poll_id, pollIds)).orderBy(asc(pollOptions.position)),
        viewerId
          ? db.select().from(pollVotes).where(and(eq(pollVotes.user_id, viewerId), inArray(pollVotes.poll_id, pollIds)))
          : Promise.resolve([]),
      ])
    : [[], []];

  const liked = new Set(likedRows.map((r) => r.post_id));
  const saved = new Set(savedRows.map((r) => r.post_id));
  const byId = new Map(rows.map((r) => [r.p.id, r]));

  const views: PostView[] = [];
  for (const id of ids) {
    const r = byId.get(id);
    if (!r) continue;
    const p = r.p;
    const poll = pollRows.find((x) => x.post_id === id);
    const options = poll ? optionRows.filter((o) => o.poll_id === poll.id) : [];
    const myVote = poll ? voteRows.find((v) => v.poll_id === poll.id) : undefined;
    const isAuthor = viewerId === p.author_id;
    views.push({
      id: p.id,
      kind: p.kind as 'post' | 'article',
      status: p.status,
      title: p.title,
      subtitle: p.subtitle,
      slug: p.slug,
      body: p.kind === 'post' ? p.body_text : '',
      ...(opts.includeHtml && p.kind === 'article' ? { body_html: p.body_html } : {}),
      excerpt: p.excerpt,
      cover_url: p.cover_url,
      read_time_minutes: p.read_time_minutes,
      published_at: p.published_at?.toISOString() ?? null,
      scheduled_at: p.scheduled_at?.toISOString() ?? null,
      created_at: p.created_at.toISOString(),
      updated_at: p.updated_at.toISOString(),
      author: {
        id: p.author_id,
        name: r.author_name,
        avatar_url: r.author_avatar,
        headline: buildHeadline(r.current_role, r.current_company),
        current_role: r.current_role ?? null,
        current_company: r.current_company ?? null,
      },
      tags: tagRows.filter((t) => t.post_id === id).map((t) => ({ tag: t.tag, skill_key: t.skill_key })),
      media: mediaRows
        .filter((m) => m.post_id === id)
        .map((m) => ({
          id: m.id,
          media_type: m.media_type,
          url: m.url,
          variants: m.variants,
          width: m.width,
          height: m.height,
          status: m.status,
        })),
      poll: poll
        ? {
            id: poll.id,
            ends_at: poll.ends_at?.toISOString() ?? null,
            closed: Boolean(poll.ends_at && poll.ends_at.getTime() <= Date.now()),
            total_votes: options.reduce((n, o) => n + o.vote_count, 0),
            my_vote_option_id: myVote?.option_id ?? null,
            options: options.map((o) => ({ id: o.id, label: o.label, vote_count: o.vote_count })),
          }
        : null,
      counts: {
        likes: p.like_count,
        comments: p.comment_count,
        shares: p.share_count,
        bookmarks: p.bookmark_count,
        ...(isAuthor ? { impressions: p.impression_count } : {}),
      },
      viewer: { liked: liked.has(id), bookmarked: saved.has(id), is_author: isAuthor },
    });
  }
  return views;
}

/** Publicly visible = published, not hidden by moderation, author account active. */
export const PUBLIC_POST_SQL = sql`p.status = 'published' AND p.hidden_at IS NULL AND u.account_status = 'active'`;

/**
 * Loads a post row the viewer may see, or throws 404 (never reveals existence of hidden content).
 * Authors always see their own non-removed content; admins see everything.
 */
export async function loadVisiblePost(postId: string, viewerId: string | null, isAdmin = false) {
  const db = getDb();
  const [row] = await db
    .select({ p: posts, account_status: users.account_status })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.author_id))
    .where(eq(posts.id, postId))
    .limit(1);
  if (!row) throw notFound('post_not_found');
  const p = row.p;
  if (isAdmin) return p;
  if (viewerId && viewerId === p.author_id) {
    if (p.status === 'removed') throw notFound('post_not_found');
    return p;
  }
  if (p.status !== 'published' || p.hidden_at || row.account_status !== 'active') throw notFound('post_not_found');
  return p;
}

/** `ARRAY['a','b']::text[]` - drizzle expands a bare JS array into a record, which `ANY()` cannot use. */
export function sqlArray(values: string[], cast: 'text' | 'uuid' = 'text') {
  return values.length
    ? sql`ARRAY[${sql.join(values.map((v) => sql`${v}`), sql`, `)}]::${sql.raw(cast)}[]`
    : sql`ARRAY[]::${sql.raw(cast)}[]`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `router.param('id', uuidParam)` - a malformed id can never match anything, so answer 404 instead of a 500. */
export function uuidParam(_req: Request, res: Response, next: () => void, id: string): void {
  if (UUID_RE.test(id)) next();
  else res.status(404).json({ error: 'not_found' });
}

/** Real visitor IP: Cloudflare's header first, then Express' trust-proxy-aware `req.ip` (same order as the global limiter). */
export function clientIp(req: Request): string {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  return req.ip || 'anonymous';
}

export async function getUserName(userId: string): Promise<string> {
  const [row] = await getDb().select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.name ?? 'Someone';
}
