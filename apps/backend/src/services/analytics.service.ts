import { sql } from 'drizzle-orm';
import { getDb } from '../db';

export interface FeedAnalytics {
  impressions: number;
  posts: number;
  articles: number;
  /** Comments RECEIVED on the user's own content. */
  comments: number;
  /** Likes RECEIVED on the user's own content. */
  likes: number;
  /** Times the user's own content was saved (bookmarked) by others. */
  saves: number;
}

/** "My Analytics" card: all counters are denormalised on the posts rows, so this is one indexed aggregate. */
export async function getMyAnalytics(userId: string): Promise<FeedAnalytics> {
  const db = getDb();
  const result = await db.execute(sql`
    SELECT
      COALESCE(SUM(impression_count), 0)::int AS impressions,
      COUNT(*) FILTER (WHERE kind = 'post')::int AS posts,
      COUNT(*) FILTER (WHERE kind = 'article')::int AS articles,
      COALESCE(SUM(comment_count), 0)::int AS comments,
      COALESCE(SUM(like_count), 0)::int AS likes,
      COALESCE(SUM(bookmark_count), 0)::int AS saves
    FROM posts
    WHERE author_id = ${userId} AND status = 'published'
  `);
  const row = result.rows[0] as Record<string, number> | undefined;
  return {
    impressions: row?.['impressions'] ?? 0,
    posts: row?.['posts'] ?? 0,
    articles: row?.['articles'] ?? 0,
    comments: row?.['comments'] ?? 0,
    likes: row?.['likes'] ?? 0,
    saves: row?.['saves'] ?? 0,
  };
}
