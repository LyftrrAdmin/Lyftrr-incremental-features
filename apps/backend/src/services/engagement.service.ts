import { and, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { pollOptions, pollVotes, polls, postBookmarks, postImpressions, postReactions, posts, users } from '../db/schema';
import { conflict, decodeCursor, encodeCursor, hydratePosts, loadVisiblePost, notFound, type PostView } from './feed-common';
import { notifyPostLiked } from './feed-notify';

/** Like toggle. Counters live on the posts row (Postgres, not Redis - Redis Basic does not persist). */
export async function toggleLike(userId: string, userName: string, postId: string) {
  const post = await loadVisiblePost(postId, userId);
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    const inserted = await tx.insert(postReactions).values({ post_id: postId, user_id: userId }).onConflictDoNothing().returning({ id: postReactions.post_id });
    const liked = inserted.length > 0;
    if (!liked) await tx.delete(postReactions).where(and(eq(postReactions.post_id, postId), eq(postReactions.user_id, userId)));
    const [row] = await tx
      .update(posts)
      .set({ like_count: sql`GREATEST(${posts.like_count} + ${liked ? 1 : -1}, 0)` })
      .where(eq(posts.id, postId))
      .returning({ like_count: posts.like_count });
    return { liked, like_count: row?.like_count ?? 0 };
  });
  if (result.liked) void notifyPostLiked(postId, post.author_id, userId, userName);
  return result;
}

export async function toggleBookmark(userId: string, postId: string) {
  await loadVisiblePost(postId, userId);
  return getDb().transaction(async (tx) => {
    const inserted = await tx.insert(postBookmarks).values({ post_id: postId, user_id: userId }).onConflictDoNothing().returning({ id: postBookmarks.post_id });
    const bookmarked = inserted.length > 0;
    if (!bookmarked) await tx.delete(postBookmarks).where(and(eq(postBookmarks.post_id, postId), eq(postBookmarks.user_id, userId)));
    const [row] = await tx
      .update(posts)
      .set({ bookmark_count: sql`GREATEST(${posts.bookmark_count} + ${bookmarked ? 1 : -1}, 0)` })
      .where(eq(posts.id, postId))
      .returning({ bookmark_count: posts.bookmark_count });
    return { bookmarked, bookmark_count: row?.bookmark_count ?? 0 };
  });
}

export async function listBookmarks(
  userId: string,
  q: { type: 'article' | 'post' | 'all'; cursor?: string | undefined; limit: number },
): Promise<{ items: PostView[]; next_cursor: string | null }> {
  const cur = decodeCursor<{ t: string; id: string }>(q.cursor);
  const rows = await getDb()
    .select({ id: postBookmarks.post_id, t: postBookmarks.created_at })
    .from(postBookmarks)
    .innerJoin(posts, eq(posts.id, postBookmarks.post_id))
    .innerJoin(users, eq(users.id, posts.author_id))
    .where(
      and(
        eq(postBookmarks.user_id, userId),
        eq(posts.status, 'published'),
        sql`${posts.hidden_at} IS NULL`,
        eq(users.account_status, 'active'),
        q.type === 'all' ? undefined : eq(posts.kind, q.type),
        cur ? or(lt(postBookmarks.created_at, new Date(cur.t)), and(eq(postBookmarks.created_at, new Date(cur.t)), lt(postBookmarks.post_id, cur.id))) : undefined,
      ),
    )
    .orderBy(desc(postBookmarks.created_at), desc(postBookmarks.post_id))
    .limit(q.limit + 1);
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    items: await hydratePosts(page.map((r) => r.id), userId),
    next_cursor: rows.length > q.limit && last ? encodeCursor({ t: last.t.toISOString(), id: last.id }) : null,
  };
}

/**
 * Batch impressions: one row per (post, viewer, day) - repeats are ignored by the unique index, and a post
 * author viewing their own content never counts. Returns how many NEW impressions were recorded.
 */
export async function recordImpressions(viewerId: string, postIds: string[]): Promise<number> {
  const ids = [...new Set(postIds)];
  const db = getDb();
  return db.transaction(async (tx) => {
    const visible = await tx
      .select({ id: posts.id })
      .from(posts)
      .innerJoin(users, eq(users.id, posts.author_id))
      .where(and(inArray(posts.id, ids), eq(posts.status, 'published'), sql`${posts.hidden_at} IS NULL`, eq(users.account_status, 'active'), sql`${posts.author_id} <> ${viewerId}`));
    if (visible.length === 0) return 0;
    const inserted = await tx
      .insert(postImpressions)
      .values(visible.map((v) => ({ post_id: v.id, viewer_id: viewerId })))
      .onConflictDoNothing()
      .returning({ post_id: postImpressions.post_id });
    if (inserted.length === 0) return 0;
    await tx
      .update(posts)
      .set({ impression_count: sql`${posts.impression_count} + 1` })
      .where(inArray(posts.id, inserted.map((i) => i.post_id)));
    return inserted.length;
  });
}

export async function votePoll(userId: string, postId: string, optionId: string) {
  await loadVisiblePost(postId, userId);
  const db = getDb();
  await db.transaction(async (tx) => {
    const [poll] = await tx.select().from(polls).where(eq(polls.post_id, postId)).limit(1);
    if (!poll) throw notFound('poll_not_found');
    if (poll.ends_at && poll.ends_at.getTime() <= Date.now()) throw conflict('poll_closed');
    const [opt] = await tx.select().from(pollOptions).where(and(eq(pollOptions.id, optionId), eq(pollOptions.poll_id, poll.id))).limit(1);
    if (!opt) throw notFound('option_not_found');
    const inserted = await tx.insert(pollVotes).values({ poll_id: poll.id, user_id: userId, option_id: optionId }).onConflictDoNothing().returning({ id: pollVotes.user_id });
    if (inserted.length === 0) throw conflict('already_voted');
    await tx.update(pollOptions).set({ vote_count: sql`${pollOptions.vote_count} + 1` }).where(eq(pollOptions.id, optionId));
  });
  const [view] = await hydratePosts([postId], userId);
  return view!.poll;
}
