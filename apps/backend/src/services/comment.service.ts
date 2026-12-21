import { assertContentAllowed } from './feed-guard';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { commentReactions, postComments, posts, profiles, users } from '../db/schema';
import {
  buildHeadline, sqlArray, conflict, decodeCursor, encodeCursor, forbidden, loadVisiblePost, notFound, type AuthorView,
} from './feed-common';
import { notifyUser } from './feed-notify';

export interface CommentView {
  id: string;
  post_id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  author: AuthorView;
  like_count: number;
  reply_count: number;
  viewer: { liked: boolean; is_author: boolean };
  replies?: CommentView[];
}

const REPLY_PREVIEW = 3;

async function toViews(rows: Array<typeof postComments.$inferSelect>, viewerId: string): Promise<CommentView[]> {
  if (rows.length === 0) return [];
  const db = getDb();
  const authorIds = [...new Set(rows.map((r) => r.user_id))];
  const [authors, liked] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, avatar_url: users.avatar_url, role: profiles.current_role, company: profiles.current_company })
      .from(users)
      .leftJoin(profiles, eq(profiles.user_id, users.id))
      .where(inArray(users.id, authorIds)),
    db.select({ id: commentReactions.comment_id }).from(commentReactions).where(and(eq(commentReactions.user_id, viewerId), inArray(commentReactions.comment_id, rows.map((r) => r.id)))),
  ]);
  const byId = new Map(authors.map((a) => [a.id, a]));
  const likedSet = new Set(liked.map((l) => l.id));
  return rows.map((r) => {
    const a = byId.get(r.user_id);
    return {
      id: r.id,
      post_id: r.post_id,
      parent_id: r.parent_id,
      body: r.body,
      created_at: r.created_at.toISOString(),
      author: {
        id: r.user_id,
        name: a?.name ?? 'Deleted user',
        avatar_url: a?.avatar_url ?? null,
        headline: buildHeadline(a?.role, a?.company),
        current_role: a?.role ?? null,
        current_company: a?.company ?? null,
      },
      like_count: r.like_count,
      reply_count: r.reply_count,
      viewer: { liked: likedSet.has(r.id), is_author: r.user_id === viewerId },
    };
  });
}

/** Top-level comments, newest first, each with its first few replies (threaded one level). */
export async function listComments(viewerId: string, postId: string, cursor: string | undefined, limit: number) {
  await loadVisiblePost(postId, viewerId);
  const cur = decodeCursor<{ t: string; id: string }>(cursor);
  const db = getDb();
  const result = await db.execute(sql`
    SELECT id FROM post_comments
    WHERE post_id = ${postId} AND parent_id IS NULL AND status = 'visible'
      ${cur ? sql`AND (created_at, id) < (${cur.t}::timestamptz, ${cur.id}::uuid)` : sql``}
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit + 1}
  `);
  const ids = (result.rows as Array<{ id: string }>).map((r) => r.id);
  const pageIds = ids.slice(0, limit);
  const tops = pageIds.length ? await db.select().from(postComments).where(inArray(postComments.id, pageIds)) : [];
  const ordered = pageIds.map((id) => tops.find((t) => t.id === id)!).filter(Boolean);

  const replyRows = pageIds.length
    ? ((await db.execute(sql`
        SELECT * FROM (
          SELECT c.*, row_number() OVER (PARTITION BY c.parent_id ORDER BY c.created_at ASC, c.id ASC) AS rn
          FROM post_comments c WHERE c.parent_id = ANY(${sqlArray(pageIds, 'uuid')}) AND c.status = 'visible'
        ) x WHERE rn <= ${REPLY_PREVIEW} ORDER BY created_at ASC
      `)).rows as Array<Record<string, unknown>>)
    : [];
  const replyIds = replyRows.map((r) => String(r['id']));
  const replyEntities = replyIds.length ? await db.select().from(postComments).where(inArray(postComments.id, replyIds)).orderBy(asc(postComments.created_at)) : [];

  const [topViews, replyViews] = await Promise.all([toViews(ordered, viewerId), toViews(replyEntities, viewerId)]);
  const items = topViews.map((t) => ({ ...t, replies: replyViews.filter((r) => r.parent_id === t.id) }));
  const last = ordered[ordered.length - 1];
  return { items, next_cursor: ids.length > limit && last ? encodeCursor({ t: last.created_at.toISOString(), id: last.id }) : null };
}

export async function listReplies(viewerId: string, commentId: string, cursor: string | undefined, limit: number) {
  const [parent] = await getDb().select().from(postComments).where(eq(postComments.id, commentId)).limit(1);
  if (!parent || parent.status !== 'visible') throw notFound('comment_not_found');
  await loadVisiblePost(parent.post_id, viewerId);
  const cur = decodeCursor<{ t: string; id: string }>(cursor);
  const result = await getDb().execute(sql`
    SELECT id FROM post_comments
    WHERE parent_id = ${commentId} AND status = 'visible'
      ${cur ? sql`AND (created_at, id) > (${cur.t}::timestamptz, ${cur.id}::uuid)` : sql``}
    ORDER BY created_at ASC, id ASC LIMIT ${limit + 1}
  `);
  const ids = (result.rows as Array<{ id: string }>).map((r) => r.id);
  const pageIds = ids.slice(0, limit);
  const rows = pageIds.length ? await getDb().select().from(postComments).where(inArray(postComments.id, pageIds)).orderBy(asc(postComments.created_at), asc(postComments.id)) : [];
  const last = rows[rows.length - 1];
  return { items: await toViews(rows, viewerId), next_cursor: ids.length > limit && last ? encodeCursor({ t: last.created_at.toISOString(), id: last.id }) : null };
}

/** Adds a comment or (when `parentId` is set) a reply. Replying to a reply attaches to the thread root. */
export async function addComment(userId: string, userName: string, postId: string, body: string, parentId?: string) {
  const post = await loadVisiblePost(postId, userId);
  await assertContentAllowed(userId, body, 'comment');
  const db = getDb();

  let rootId: string | null = null;
  let parentAuthor: string | null = null;
  if (parentId) {
    const [parent] = await db.select().from(postComments).where(eq(postComments.id, parentId)).limit(1);
    if (!parent || parent.post_id !== postId || parent.status !== 'visible') throw notFound('comment_not_found');
    rootId = parent.parent_id ?? parent.id;
    parentAuthor = parent.user_id;
  }

  const created = await db.transaction(async (tx) => {
    const [row] = await tx.insert(postComments).values({ post_id: postId, user_id: userId, parent_id: rootId, body }).returning();
    await tx.update(posts).set({ comment_count: sql`${posts.comment_count} + 1` }).where(eq(posts.id, postId));
    if (rootId) await tx.update(postComments).set({ reply_count: sql`${postComments.reply_count} + 1` }).where(eq(postComments.id, rootId));
    return row!;
  });

  if (rootId && parentAuthor && parentAuthor !== userId) {
    void notifyUser(parentAuthor, 'feed_comment_replied', `${userName} replied to your comment`, { post_id: postId, comment_id: created.id });
  }
  if (post.author_id !== userId && post.author_id !== parentAuthor) {
    void notifyUser(post.author_id, 'feed_post_commented', `${userName} commented on your ${post.kind}`, { post_id: postId, comment_id: created.id });
  }
  const [view] = await toViews([created], userId);
  return view!;
}

export async function toggleCommentLike(userId: string, userName: string, commentId: string) {
  const [c] = await getDb().select().from(postComments).where(eq(postComments.id, commentId)).limit(1);
  if (!c || c.status !== 'visible') throw notFound('comment_not_found');
  await loadVisiblePost(c.post_id, userId);

  const result = await getDb().transaction(async (tx) => {
    const inserted = await tx.insert(commentReactions).values({ comment_id: commentId, user_id: userId }).onConflictDoNothing().returning({ id: commentReactions.comment_id });
    const liked = inserted.length > 0;
    if (!liked) await tx.delete(commentReactions).where(and(eq(commentReactions.comment_id, commentId), eq(commentReactions.user_id, userId)));
    const [row] = await tx
      .update(postComments)
      .set({ like_count: sql`GREATEST(${postComments.like_count} + ${liked ? 1 : -1}, 0)` })
      .where(eq(postComments.id, commentId))
      .returning({ like_count: postComments.like_count });
    return { liked, like_count: row?.like_count ?? 0 };
  });
  if (result.liked && c.user_id !== userId) {
    void notifyUser(c.user_id, 'feed_comment_liked', `${userName} liked your comment`, { post_id: c.post_id, comment_id: commentId });
  }
  return result;
}

export async function deleteComment(actorId: string, commentId: string, asAdmin: boolean): Promise<void> {
  const db = getDb();
  const [c] = await db.select().from(postComments).where(eq(postComments.id, commentId)).limit(1);
  if (!c || c.status === 'removed') throw notFound('comment_not_found');
  if (c.user_id !== actorId && !asAdmin) throw forbidden();
  await removeComment(c);
}

/** Marks a comment removed and keeps the parent counters honest. Shared with moderation. */
export async function removeComment(c: typeof postComments.$inferSelect): Promise<void> {
  if (c.status === 'removed') throw conflict('already_removed');
  await getDb().transaction(async (tx) => {
    await tx.update(postComments).set({ status: 'removed', updated_at: new Date() }).where(eq(postComments.id, c.id));
    if (c.status === 'visible') {
      await tx.update(posts).set({ comment_count: sql`GREATEST(${posts.comment_count} - 1, 0)` }).where(eq(posts.id, c.post_id));
      if (c.parent_id) await tx.update(postComments).set({ reply_count: sql`GREATEST(${postComments.reply_count} - 1, 0)` }).where(eq(postComments.id, c.parent_id));
    }
  });
}

