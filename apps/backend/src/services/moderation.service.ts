import { and, eq, sql } from 'drizzle-orm';
import { config } from '../config';
import { getDb } from '../db';
import { contentReports, postComments, posts } from '../db/schema';
import type { ReportInput } from '../contracts/posts';
import { badRequest, conflict, decodeCursor, encodeCursor, loadVisiblePost, notFound } from './feed-common';
import { notifyUser } from './feed-notify';
import { removeComment } from './comment.service';
import { writeAudit } from './post.service';

type TargetType = 'post' | 'comment';

// ── reporting + auto-hide ─────────────────────────────────────────────────

export async function reportContent(reporterId: string, targetType: TargetType, targetId: string, input: ReportInput) {
  const db = getDb();
  let authorId: string;

  if (targetType === 'post') {
    const post = await loadVisiblePost(targetId, reporterId);
    authorId = post.author_id;
  } else {
    const [c] = await db.select().from(postComments).where(eq(postComments.id, targetId)).limit(1);
    if (!c || c.status !== 'visible') throw notFound('comment_not_found');
    await loadVisiblePost(c.post_id, reporterId);
    authorId = c.user_id;
  }
  if (authorId === reporterId) throw badRequest('cannot_report_own_content');

  const inserted = await db
    .insert(contentReports)
    .values({ target_type: targetType, target_id: targetId, reporter_id: reporterId, reason: input.reason, details: input.details ?? null })
    .onConflictDoNothing()
    .returning({ id: contentReports.id });
  if (inserted.length === 0) throw conflict('already_reported');

  const [{ n }] = (await db
    .select({ n: sql<number>`count(*)::int` })
    .from(contentReports)
    .where(and(eq(contentReports.target_type, targetType), eq(contentReports.target_id, targetId), eq(contentReports.status, 'open')))) as [{ n: number }];

  let autoHidden = false;
  if (targetType === 'post') {
    await db.update(posts).set({ report_count: sql`${posts.report_count} + 1` }).where(eq(posts.id, targetId));
    if (n >= config.FEED_REPORT_HIDE_THRESHOLD) {
      const hid = await db.update(posts).set({ hidden_at: new Date() }).where(and(eq(posts.id, targetId), sql`${posts.hidden_at} IS NULL`)).returning({ id: posts.id });
      autoHidden = hid.length > 0;
    }
  } else if (n >= config.FEED_REPORT_HIDE_THRESHOLD) {
    const hid = await db.update(postComments).set({ status: 'hidden' }).where(and(eq(postComments.id, targetId), eq(postComments.status, 'visible'))).returning({ id: postComments.id, post_id: postComments.post_id });
    autoHidden = hid.length > 0;
    if (autoHidden) await db.update(posts).set({ comment_count: sql`GREATEST(${posts.comment_count} - 1, 0)` }).where(eq(posts.id, hid[0]!.post_id));
  }
  if (autoHidden) await writeAudit(null, 'CONTENT_AUTO_HIDDEN', targetType === 'post' ? 'posts' : 'post_comments', targetId, { open_reports: n, threshold: config.FEED_REPORT_HIDE_THRESHOLD });

  return { reported: true, report_id: inserted[0]!.id };
}

// ── admin review queue ────────────────────────────────────────────────────

export async function adminListReports(q: { status: string; cursor?: string | undefined; limit: number }) {
  const cur = decodeCursor<{ t: string; id: string }>(q.cursor);
  const rows = (
    await getDb().execute(sql`
      SELECT r.id, r.target_type, r.target_id, r.reason, r.details, r.status, r.created_at, r.reviewed_at,
             rep.id AS reporter_id, rep.name AS reporter_name,
             COALESCE(p.kind, 'comment') AS target_kind,
             COALESCE(p.status, c.status) AS target_status,
             (p.hidden_at IS NOT NULL OR c.status = 'hidden') AS target_hidden,
             COALESCE(p.title, left(COALESCE(p.body_text, c.body), 160)) AS snippet,
             au.id AS author_id, au.name AS author_name, au.created_at AS author_created_at, au.account_status AS author_status,
             (SELECT count(*) FROM posts rp WHERE rp.author_id = au.id AND rp.status = 'removed' AND rp.removed_reason = 'moderation')::int AS author_removed_posts,
             (SELECT count(*) FROM content_reports ar WHERE ar.status = 'open' AND ((ar.target_type = 'post' AND ar.target_id IN (SELECT id FROM posts WHERE author_id = au.id)) OR (ar.target_type = 'comment' AND ar.target_id IN (SELECT id FROM post_comments WHERE user_id = au.id))))::int AS author_open_reports,
             EXISTS (SELECT 1 FROM feed_user_restrictions fr WHERE fr.user_id = au.id AND fr.lifted_at IS NULL AND (fr.expires_at IS NULL OR fr.expires_at > now())) AS author_restricted,
             (SELECT count(*) FROM content_reports x WHERE x.target_type = r.target_type AND x.target_id = r.target_id)::int AS total_reports
      FROM content_reports r
      JOIN users rep ON rep.id = r.reporter_id
      LEFT JOIN posts p ON r.target_type = 'post' AND p.id = r.target_id
      LEFT JOIN post_comments c ON r.target_type = 'comment' AND c.id = r.target_id
      LEFT JOIN users au ON au.id = COALESCE(p.author_id, c.user_id)
      WHERE ${q.status === 'all' ? sql`TRUE` : sql`r.status = ${q.status}`}
        ${cur ? sql`AND (r.created_at, r.id) < (${cur.t}::timestamptz, ${cur.id}::uuid)` : sql``}
      ORDER BY r.created_at DESC, r.id DESC
      LIMIT ${q.limit + 1}
    `)
  ).rows as Array<Record<string, unknown>>;

  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({
      id: String(r['id']),
      status: String(r['status']),
      reason: String(r['reason']),
      details: (r['details'] as string | null) ?? null,
      created_at: new Date(r['created_at'] as string).toISOString(),
      reviewed_at: r['reviewed_at'] ? new Date(r['reviewed_at'] as string).toISOString() : null,
      total_reports: Number(r['total_reports']),
      reporter: { id: String(r['reporter_id']), name: String(r['reporter_name']) },
      target: {
        type: String(r['target_type']),
        id: String(r['target_id']),
        kind: String(r['target_kind']),
        status: (r['target_status'] as string | null) ?? null,
        hidden: Boolean(r['target_hidden']),
        snippet: (r['snippet'] as string | null) ?? null,
        author: r['author_id']
          ? {
              id: String(r['author_id']),
              name: String(r['author_name']),
              account_created_at: new Date(r['author_created_at'] as string).toISOString(),
              account_status: String(r['author_status']),
              removed_posts: Number(r['author_removed_posts']),
              open_reports: Number(r['author_open_reports']),
              restricted: Boolean(r['author_restricted']),
            }
          : null,
      },
    })),
    next_cursor: rows.length > q.limit && last ? encodeCursor({ t: new Date(last['created_at'] as string).toISOString(), id: String(last['id']) }) : null,
  };
}

/** Resolves EVERY open report on the same target in one go. `remove` takes the content down; `dismiss` restores auto-hidden content. */
export async function adminResolveReport(adminId: string | null, reportId: string, action: 'remove' | 'dismiss', note?: string) {
  const db = getDb();
  const [report] = await db.select().from(contentReports).where(eq(contentReports.id, reportId)).limit(1);
  if (!report) throw notFound('report_not_found');
  if (report.status !== 'open') throw conflict('report_already_resolved');

  const isPost = report.target_type === 'post';
  const entity = isPost ? 'posts' : 'post_comments';
  const resolvedStatus = action === 'remove' ? 'resolved_removed' : 'resolved_dismissed';

  const open = await db
    .select({ id: contentReports.id, reporter_id: contentReports.reporter_id })
    .from(contentReports)
    .where(and(eq(contentReports.target_type, report.target_type), eq(contentReports.target_id, report.target_id), eq(contentReports.status, 'open')));

  let authorId: string | null = null;
  if (isPost) {
    const [p] = await db.select().from(posts).where(eq(posts.id, report.target_id)).limit(1);
    authorId = p?.author_id ?? null;
    if (action === 'remove') {
      await db.update(posts).set({ status: 'removed', removed_reason: 'moderation', updated_at: new Date() }).where(eq(posts.id, report.target_id));
    } else {
      await db.update(posts).set({ hidden_at: null, report_count: 0 }).where(eq(posts.id, report.target_id));
    }
  } else {
    const [c] = await db.select().from(postComments).where(eq(postComments.id, report.target_id)).limit(1);
    authorId = c?.user_id ?? null;
    if (c && action === 'remove') await removeComment(c).catch(() => undefined);
    if (c && action === 'dismiss' && c.status === 'hidden') {
      await db.update(postComments).set({ status: 'visible' }).where(eq(postComments.id, c.id));
      await db.update(posts).set({ comment_count: sql`${posts.comment_count} + 1` }).where(eq(posts.id, c.post_id));
    }
  }

  await db
    .update(contentReports)
    .set({ status: resolvedStatus, reviewed_by: adminId, reviewed_at: new Date() })
    .where(and(eq(contentReports.target_type, report.target_type), eq(contentReports.target_id, report.target_id), eq(contentReports.status, 'open')));

  await writeAudit(adminId, action === 'remove' ? 'CONTENT_REMOVED' : 'CONTENT_RESTORED', entity, report.target_id, { reports_resolved: open.length, ...(note ? { note } : {}) });
  await writeAudit(adminId, 'CONTENT_REPORT_RESOLVED', entity, report.target_id, { report_id: reportId, outcome: resolvedStatus });

  for (const r of new Set(open.map((o) => o.reporter_id))) {
    void notifyUser(r, 'feed_report_outcome', action === 'remove' ? 'Thanks for your report - the content was removed.' : 'Thanks for your report - we reviewed it and found no violation.', { report_id: reportId });
  }
  if (action === 'remove' && authorId) {
    void notifyUser(authorId, 'feed_report_outcome', 'Your content was removed for violating community guidelines.', { target_type: report.target_type, target_id: report.target_id });
  }
  return { id: reportId, status: resolvedStatus, reports_resolved: open.length };
}

// ── content-moderation worker ─────────────────────────────────────────────

/**
 * Rule-based screen (no external AI call): flags link-stuffed or character-flooded text and hides it
 * for admin review. Only runs when FEED_MODERATION_ENABLED=true and never blocks or fails posting.
 */
export function looksLikeSpam(text: string): boolean {
  const links = (text.match(/https?:\/\//gi) ?? []).length;
  return links >= 4 || /(.)\1{19,}/.test(text);
}

export async function screenPost(postId: string): Promise<'flagged' | 'clean' | 'skipped'> {
  if (!config.FEED_MODERATION_ENABLED) return 'skipped';
  const [p] = await getDb().select().from(posts).where(eq(posts.id, postId)).limit(1);
  if (!p || p.status !== 'published') return 'skipped';
  if (!looksLikeSpam(`${p.title ?? ''} ${p.body_text}`)) return 'clean';
  await getDb().update(posts).set({ hidden_at: new Date() }).where(and(eq(posts.id, postId), sql`${posts.hidden_at} IS NULL`));
  await writeAudit(null, 'CONTENT_AUTO_HIDDEN', 'posts', postId, { source: 'content-moderation' });
  return 'flagged';
}

// ── account deletion ──────────────────────────────────────────────────────

/**
 * Called from the self-serve account deletion. Posts and comments are taken down (the author is gone),
 * and every reaction/bookmark/vote the user made is withdrawn so other people's counters stay correct.
 */
export async function handleAccountDeletion(userId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.update(posts).set({ status: 'removed', removed_reason: 'author_deleted', updated_at: new Date() }).where(and(eq(posts.author_id, userId), sql`${posts.status} <> 'removed'`));

    await tx.execute(sql`
      UPDATE posts SET comment_count = GREATEST(comment_count - s.n, 0)
      FROM (SELECT post_id, count(*)::int AS n FROM post_comments WHERE user_id = ${userId} AND status = 'visible' GROUP BY post_id) s
      WHERE posts.id = s.post_id`);
    await tx.execute(sql`
      UPDATE post_comments SET reply_count = GREATEST(reply_count - s.n, 0)
      FROM (SELECT parent_id, count(*)::int AS n FROM post_comments WHERE user_id = ${userId} AND status = 'visible' AND parent_id IS NOT NULL GROUP BY parent_id) s
      WHERE post_comments.id = s.parent_id`);
    await tx.execute(sql`UPDATE post_comments SET status = 'removed', body = '[deleted]', updated_at = now() WHERE user_id = ${userId} AND status <> 'removed'`);

    await tx.execute(sql`UPDATE posts SET like_count = GREATEST(like_count - 1, 0) WHERE id IN (SELECT post_id FROM post_reactions WHERE user_id = ${userId})`);
    await tx.execute(sql`DELETE FROM post_reactions WHERE user_id = ${userId}`);
    await tx.execute(sql`UPDATE post_comments SET like_count = GREATEST(like_count - 1, 0) WHERE id IN (SELECT comment_id FROM comment_reactions WHERE user_id = ${userId})`);
    await tx.execute(sql`DELETE FROM comment_reactions WHERE user_id = ${userId}`);
    await tx.execute(sql`UPDATE posts SET bookmark_count = GREATEST(bookmark_count - 1, 0) WHERE id IN (SELECT post_id FROM post_bookmarks WHERE user_id = ${userId})`);
    await tx.execute(sql`DELETE FROM post_bookmarks WHERE user_id = ${userId}`);
    await tx.execute(sql`UPDATE poll_options SET vote_count = GREATEST(vote_count - 1, 0) WHERE id IN (SELECT option_id FROM poll_votes WHERE user_id = ${userId})`);
    await tx.execute(sql`DELETE FROM poll_votes WHERE user_id = ${userId}`);
  });
}

