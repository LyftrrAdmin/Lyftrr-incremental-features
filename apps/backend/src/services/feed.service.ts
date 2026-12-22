import { and, desc, eq, lt, or, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { posts, profiles, users, type RoleResolutionMeta } from '../db/schema';
import type { FeedTab } from '../contracts/feed';
import { decodeCursor, encodeCursor, hydratePosts, PUBLIC_POST_SQL, type PostView } from './feed-common';

export interface FeedPage {
  items: PostView[];
  next_cursor: string | null;
}

async function viewerTrackId(userId: string): Promise<string | null> {
  const [p] = await getDb().select({ meta: profiles.role_resolution_meta }).from(profiles).where(eq(profiles.user_id, userId)).limit(1);
  const meta = p?.meta as RoleResolutionMeta | null | undefined;
  return meta?.target?.trackId ?? meta?.current?.trackId ?? null;
}

/**
 * For You: ONE SQL score, no ML.
 *   score = 3 x tags that are skills in the viewer's skills/trajectory
 *         + 2 x same role track
 *         + 1 x author is an accepted connection or a past session partner
 *         + ln(1 + likes + 2*comments + 2*saves + shares)          (engagement boost)
 *         - min(0.5 x age_in_days, 10)                               (age penalty)
 * Pagination is stable: the cursor carries the first page's `as_of` time so scores do not drift between pages.
 */
async function forYou(userId: string, cursor: string | undefined, limit: number): Promise<FeedPage> {
  const db = getDb();
  const cur = decodeCursor<{ asOf: string; s: number; id: string }>(cursor);
  const asOf = cur?.asOf ? new Date(cur.asOf) : new Date();
  const track = await viewerTrackId(userId);

  const result = await db.execute(sql`
    WITH me_skills AS (
      SELECT skill_key FROM user_skills WHERE user_id = ${userId}
      UNION
      SELECT ts.skill_key FROM trajectory_skills ts
        JOIN user_trajectories ut ON ut.id = ts.trajectory_id
       WHERE ut.user_id = ${userId} AND ut.status = 'ready' AND ts.skill_key IS NOT NULL
    ), me_conn AS (
      SELECT recipient_id AS uid FROM peer_connect_requests WHERE requester_id = ${userId} AND status = 'accepted'
      UNION SELECT requester_id FROM peer_connect_requests WHERE recipient_id = ${userId} AND status = 'accepted'
      UNION SELECT lifter_id FROM sessions WHERE riser_id = ${userId} AND status = 'COMPLETED'
      UNION SELECT riser_id FROM sessions WHERE lifter_id = ${userId} AND status = 'COMPLETED'
    ), scored AS (
      SELECT p.id,
        ROUND((
          3 * (SELECT count(*) FROM post_tags pt WHERE pt.post_id = p.id AND pt.skill_key IN (SELECT skill_key FROM me_skills))
          + CASE WHEN ${track}::text IS NOT NULL AND p.role_track_id = ${track}::text THEN 2 ELSE 0 END
          + CASE WHEN p.author_id IN (SELECT uid FROM me_conn) THEN 1 ELSE 0 END
          + ln(1 + p.like_count + 2 * p.comment_count + 2 * p.bookmark_count + p.share_count)
          - LEAST(EXTRACT(EPOCH FROM (${asOf.toISOString()}::timestamptz - p.published_at)) / 86400 * 0.5, 10)
        )::numeric, 4) AS score
      FROM posts p JOIN users u ON u.id = p.author_id
      WHERE ${PUBLIC_POST_SQL} AND p.published_at <= ${asOf.toISOString()}::timestamptz
    )
    SELECT id, score FROM scored
    WHERE ${cur ? sql`(score < ${cur.s}::numeric OR (score = ${cur.s}::numeric AND id < ${cur.id}::uuid))` : sql`TRUE`}
    ORDER BY score DESC, id DESC
    LIMIT ${limit + 1}
  `);
  const rows = result.rows as Array<{ id: string; score: string }>;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: await hydratePosts(page.map((r) => r.id), userId),
    next_cursor: rows.length > limit && last ? encodeCursor({ asOf: asOf.toISOString(), s: Number(last.score), id: last.id }) : null,
  };
}

async function newestFirst(userId: string, kind: 'post' | 'article', cursor: string | undefined, limit: number): Promise<FeedPage> {
  const cur = decodeCursor<{ p: string; id: string }>(cursor);
  const rows = await getDb()
    .select({ id: posts.id, p: posts.published_at })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.author_id))
    .where(
      and(
        eq(posts.kind, kind),
        eq(posts.status, 'published'),
        sql`${posts.hidden_at} IS NULL`,
        eq(users.account_status, 'active'),
        cur ? or(lt(posts.published_at, new Date(cur.p)), and(eq(posts.published_at, new Date(cur.p)), lt(posts.id, cur.id))) : undefined,
      ),
    )
    .orderBy(desc(posts.published_at), desc(posts.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: await hydratePosts(page.map((r) => r.id), userId),
    next_cursor: rows.length > limit && last?.p ? encodeCursor({ p: last.p.toISOString(), id: last.id }) : null,
  };
}

export function getFeed(userId: string, tab: FeedTab, cursor: string | undefined, limit: number): Promise<FeedPage> {
  if (tab === 'posts') return newestFirst(userId, 'post', cursor, limit);
  if (tab === 'articles') return newestFirst(userId, 'article', cursor, limit);
  return forYou(userId, cursor, limit);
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

/** Articles ranked by engagement EARNED in the last 7 days (likes + 2 x comments + 2 x saves + shares). */
export async function getTrendingArticles(limit: number): Promise<TrendingArticle[]> {
  const result = await getDb().execute(sql`
    SELECT p.id, p.slug, p.title, p.read_time_minutes, p.like_count, p.cover_url, p.author_id, u.name AS author_name,
      (
        (SELECT count(*) FROM post_reactions r WHERE r.post_id = p.id AND r.created_at > now() - interval '7 days')
        + 2 * (SELECT count(*) FROM post_comments c WHERE c.post_id = p.id AND c.status = 'visible' AND c.created_at > now() - interval '7 days')
        + 2 * (SELECT count(*) FROM post_bookmarks b WHERE b.post_id = p.id AND b.created_at > now() - interval '7 days')
        + (SELECT count(*) FROM share_events s WHERE s.post_id = p.id AND s.event_type = 'share' AND s.created_at > now() - interval '7 days')
      )::int AS engagement
    FROM posts p JOIN users u ON u.id = p.author_id
    WHERE p.kind = 'article' AND ${PUBLIC_POST_SQL}
    ORDER BY engagement DESC, p.published_at DESC
    LIMIT ${limit}
  `);
  return (result.rows as Array<Record<string, unknown>>).map((r) => ({
    id: String(r['id']),
    slug: (r['slug'] as string | null) ?? null,
    title: (r['title'] as string | null) ?? null,
    read_time_minutes: (r['read_time_minutes'] as number | null) ?? null,
    likes: Number(r['like_count']),
    cover_url: (r['cover_url'] as string | null) ?? null,
    author: { id: String(r['author_id']), name: String(r['author_name']) },
    engagement_7d: Number(r['engagement']),
  }));
}
