import { assertContentAllowed, assertNewAccountPostCap, isMuted } from './feed-guard';
import { and, desc, eq, gt, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { config } from '../config';
import { getDb } from '../db';
import { auditLogs, polls, pollOptions, postMedia, posts, postTags, profiles, type RoleResolutionMeta } from '../db/schema';
import { contentHash, extractHashtags, makeExcerpt, tagMatchKey } from '../lib/feed-text';
import type { CreatePostInput, UpdatePostInput } from '../contracts/posts';
import { cancelPostPublish, schedulePostPublish } from '../workers/scheduled-post-publish.queue';
import { enqueueModeration } from '../workers/content-moderation.queue';
import {
  FeedError, badRequest, conflict, sqlArray, decodeCursor, encodeCursor, forbidden, hydratePosts, loadVisiblePost, notFound, type PostView,
} from './feed-common';
import { notifyUser } from './feed-notify';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const MIN_SCHEDULE_LEAD_MS = 60_000;
const MAX_SCHEDULE_DAYS = 90;

// ── shared helpers (also used by article.service) ─────────────────────────

export async function authorTrackId(userId: string): Promise<string | null> {
  const [p] = await getDb().select({ meta: profiles.role_resolution_meta }).from(profiles).where(eq(profiles.user_id, userId)).limit(1);
  const meta = p?.meta as RoleResolutionMeta | null | undefined;
  return meta?.current?.trackId ?? meta?.target?.trackId ?? null;
}

/** Maps normalised hashtags to catalogue skills where the tag equals a skill key or label (ignoring case and punctuation). */
export async function mapTagsToSkills(db: Db | Tx, tags: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (tags.length === 0) return out;
  const keys = tags.map(tagMatchKey);
  const result = await db.execute(sql`
    SELECT key, label FROM skills
    WHERE regexp_replace(lower(label), '[^a-z0-9]', '', 'g') = ANY(${sqlArray(keys)})
       OR regexp_replace(lower(key),   '[^a-z0-9]', '', 'g') = ANY(${sqlArray(keys)})
  `);
  const byNorm = new Map<string, string>();
  for (const r of result.rows as Array<{ key: string; label: string }>) {
    byNorm.set(tagMatchKey(r.label), r.key);
    byNorm.set(tagMatchKey(r.key), r.key);
  }
  for (const t of tags) {
    const k = byNorm.get(tagMatchKey(t));
    if (k) out.set(t, k);
  }
  return out;
}

export async function syncTags(tx: Tx, postId: string, tags: string[]): Promise<void> {
  const clean = [...new Set(tags.map((t) => t.replace(/^#/, '').trim().toLowerCase()).filter(Boolean))].slice(0, 10);
  await tx.delete(postTags).where(eq(postTags.post_id, postId));
  if (clean.length === 0) return;
  const skillMap = await mapTagsToSkills(tx, clean);
  await tx.insert(postTags).values(clean.map((tag) => ({ post_id: postId, tag, skill_key: skillMap.get(tag) ?? null })));
}

export async function writeAudit(
  actorId: string | null,
  action: (typeof auditLogs.$inferInsert)['action'],
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
  tx: Db | Tx = getDb(),
): Promise<void> {
  await tx.insert(auditLogs).values({ actor_user_id: actorId, action, entity_type: entityType, entity_id: entityId, metadata });
}

/** Enforces the hourly cap and the 24h duplicate-text rule. Drafts are exempt. */
export async function assertCanPublishNow(userId: string, hash: string | null): Promise<void> {
  const db = getDb();
  const [{ n }] = (await db
    .select({ n: sql<number>`count(*)::int` })
    .from(posts)
    .where(and(eq(posts.author_id, userId), inArray(posts.status, ['published', 'scheduled']), gt(posts.created_at, sql`now() - interval '1 hour'`)))) as [{ n: number }];
  if (n >= config.FEED_POSTS_PER_HOUR) throw new FeedError(429, 'hourly_post_limit');
  if (hash) {
    const [dup] = await db
      .select({ id: posts.id })
      .from(posts)
      .where(and(eq(posts.author_id, userId), eq(posts.content_hash, hash), inArray(posts.status, ['published', 'scheduled']), gt(posts.created_at, sql`now() - interval '24 hours'`)))
      .limit(1);
    if (dup) throw conflict('duplicate_content');
  }
}

function parseSchedule(iso: string): Date {
  const when = new Date(iso);
  const now = Date.now();
  if (Number.isNaN(when.getTime()) || when.getTime() < now + MIN_SCHEDULE_LEAD_MS || when.getTime() > now + MAX_SCHEDULE_DAYS * 86_400_000) {
    throw badRequest('invalid_schedule_time');
  }
  return when;
}

async function validateMedia(userId: string, mediaIds: string[], postId: string | null) {
  if (mediaIds.length === 0) return;
  if (mediaIds.length > config.FEED_MAX_IMAGES_PER_POST) throw badRequest('too_many_images', { max: config.FEED_MAX_IMAGES_PER_POST });
  const rows = await getDb().select().from(postMedia).where(inArray(postMedia.id, mediaIds));
  const ok =
    rows.length === new Set(mediaIds).size &&
    rows.every((r) => r.owner_id === userId && r.media_type === 'image' && r.status !== 'rejected' && (r.post_id === null || r.post_id === postId));
  if (!ok) throw badRequest('invalid_media');
}

async function attachMedia(tx: Tx, postId: string, userId: string, mediaIds: string[]) {
  await tx.update(postMedia).set({ post_id: null }).where(and(eq(postMedia.post_id, postId), eq(postMedia.owner_id, userId)));
  for (const [i, id] of mediaIds.entries()) {
    await tx.update(postMedia).set({ post_id: postId, position: i }).where(and(eq(postMedia.id, id), eq(postMedia.owner_id, userId)));
  }
}

async function replacePoll(tx: Tx, postId: string, poll: { options: string[]; ends_at?: string | undefined } | null) {
  await tx.delete(polls).where(eq(polls.post_id, postId));
  if (!poll) return;
  const labels = poll.options.map((o) => o.trim());
  if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) throw badRequest('duplicate_poll_options');
  const endsAt = poll.ends_at ? new Date(poll.ends_at) : null;
  if (endsAt && endsAt.getTime() <= Date.now()) throw badRequest('invalid_poll_end');
  const [row] = await tx.insert(polls).values({ post_id: postId, ends_at: endsAt }).returning({ id: polls.id });
  await tx.insert(pollOptions).values(labels.map((label, position) => ({ poll_id: row!.id, label, position })));
}

// ── create / update / delete ──────────────────────────────────────────────

export async function createPost(userId: string, input: CreatePostInput): Promise<PostView> {
  const body = input.body.trim();
  if (!body && input.media_ids.length === 0 && !input.poll) throw badRequest('empty_post');

  const scheduledAt = input.scheduled_at ? parseSchedule(input.scheduled_at) : null;
  const status = input.save_as_draft ? 'draft' : scheduledAt ? 'scheduled' : 'published';
  const hash = body ? contentHash(body) : null;
  if (status !== 'draft') {
    await assertContentAllowed(userId, [body, ...(input.poll?.options ?? [])].join('\n'), 'post');
    await assertCanPublishNow(userId, hash);
    await assertNewAccountPostCap(userId);
  }
  await validateMedia(userId, input.media_ids, null);

  const trackId = await authorTrackId(userId);
  const db = getDb();
  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(posts)
      .values({
        author_id: userId,
        kind: 'post',
        status,
        body_text: body,
        excerpt: body ? makeExcerpt(body) : null,
        content_hash: hash,
        role_track_id: trackId,
        scheduled_at: scheduledAt,
        published_at: status === 'published' ? new Date() : null,
      })
      .returning({ id: posts.id });
    const postId = row!.id;
    await syncTags(tx, postId, extractHashtags(body));
    await attachMedia(tx, postId, userId, input.media_ids);
    if (input.poll) await replacePoll(tx, postId, input.poll);
    return postId;
  });

  if (status === 'scheduled' && scheduledAt) await schedulePostPublish(id, scheduledAt);
  if (status === 'published') await enqueueModeration(id);
  const [view] = await hydratePosts([id], userId, { includePendingMedia: true });
  return view!;
}

export async function updatePost(userId: string, postId: string, input: UpdatePostInput): Promise<PostView> {
  const db = getDb();
  const [existing] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
  if (!existing || existing.status === 'removed' || existing.kind !== 'post') throw notFound('post_not_found');
  if (existing.author_id !== userId) throw forbidden();

  const isPublished = existing.status === 'published';
  const structural = input.media_ids !== undefined || input.poll !== undefined || input.scheduled_at !== undefined || input.publish_now;
  if (isPublished && structural) throw conflict('post_already_published');

  const body = input.body !== undefined ? input.body.trim() : existing.body_text;
  const hash = body ? contentHash(body) : null;
  const scheduledAt = input.scheduled_at ? parseSchedule(input.scheduled_at) : null;
  if (input.media_ids) await validateMedia(userId, input.media_ids, postId);

  let nextStatus = existing.status;
  if (input.publish_now) nextStatus = 'published';
  else if (input.scheduled_at === null) nextStatus = 'draft';
  else if (scheduledAt) nextStatus = 'scheduled';

  if (nextStatus !== 'draft' && (nextStatus !== existing.status || body !== existing.body_text)) {
    await assertContentAllowed(userId, body, 'post');
    if (!isPublished && nextStatus !== existing.status) await assertNewAccountPostCap(userId);
  }

  if (!isPublished && nextStatus !== 'draft' && (nextStatus !== existing.status || hash !== existing.content_hash)) {
    // Publishing/scheduling path: apply the same caps as create, excluding this very post from the duplicate check.
    await assertCanPublishNow(userId, hash && hash !== existing.content_hash ? hash : null);
  }

  await db.transaction(async (tx) => {
    if (input.media_ids) await attachMedia(tx, postId, userId, input.media_ids);
    if (input.poll !== undefined) await replacePoll(tx, postId, input.poll);
    if (input.body !== undefined) await syncTags(tx, postId, extractHashtags(body));

    const [mediaCount] = await tx.select({ n: sql<number>`count(*)::int` }).from(postMedia).where(eq(postMedia.post_id, postId));
    const [pollCount] = await tx.select({ n: sql<number>`count(*)::int` }).from(polls).where(eq(polls.post_id, postId));
    if (!body && !(mediaCount?.n) && !(pollCount?.n)) throw badRequest('empty_post');

    await tx
      .update(posts)
      .set({
        body_text: body,
        excerpt: body ? makeExcerpt(body) : null,
        content_hash: hash,
        status: nextStatus,
        scheduled_at: nextStatus === 'scheduled' ? scheduledAt ?? existing.scheduled_at : nextStatus === 'published' ? null : null,
        published_at: nextStatus === 'published' && !isPublished ? new Date() : existing.published_at,
        updated_at: new Date(),
      })
      .where(eq(posts.id, postId));
  });

  if (nextStatus === 'scheduled' && scheduledAt) await schedulePostPublish(postId, scheduledAt);
  else if (existing.status === 'scheduled') await cancelPostPublish(postId);
  if (nextStatus === 'published' && !isPublished) await enqueueModeration(postId);

  const [view] = await hydratePosts([postId], userId, { includePendingMedia: true });
  return view!;
}

/** Soft delete: the row stays (reports and audit refer to it) but disappears from every query. */
export async function deletePost(actorId: string, postId: string, asAdmin: boolean): Promise<void> {
  const db = getDb();
  const [p] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
  if (!p || p.status === 'removed') throw notFound('post_not_found');
  const own = p.author_id === actorId;
  if (!own && !asAdmin) throw forbidden();

  await db
    .update(posts)
    .set({ status: 'removed', removed_reason: own ? 'deleted_by_author' : 'removed_by_admin', updated_at: new Date() })
    .where(eq(posts.id, postId));
  if (p.status === 'scheduled') await cancelPostPublish(postId);
  if (!own) await writeAudit(actorId, 'CONTENT_REMOVED', 'posts', postId, { source: 'admin_delete' });
}

export async function getPost(viewerId: string, postId: string, isAdmin: boolean): Promise<PostView> {
  const p = await loadVisiblePost(postId, viewerId, isAdmin);
  const [view] = await hydratePosts([p.id], viewerId, { includeHtml: true, includePendingMedia: p.author_id === viewerId });
  return view!;
}

export async function listMine(
  userId: string,
  q: { status?: 'draft' | 'scheduled' | 'published' | undefined; kind?: 'post' | 'article' | undefined; cursor?: string | undefined; limit: number },
): Promise<{ items: PostView[]; next_cursor: string | null }> {
  const cur = decodeCursor<{ t: string; id: string }>(q.cursor);
  const rows = await getDb()
    .select({ id: posts.id, t: posts.updated_at })
    .from(posts)
    .where(
      and(
        eq(posts.author_id, userId),
        q.status ? eq(posts.status, q.status) : sql`${posts.status} <> 'removed'`,
        q.kind ? eq(posts.kind, q.kind) : undefined,
        cur ? or(lt(posts.updated_at, new Date(cur.t)), and(eq(posts.updated_at, new Date(cur.t)), lt(posts.id, cur.id))) : undefined,
      ),
    )
    .orderBy(desc(posts.updated_at), desc(posts.id))
    .limit(q.limit + 1);
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    items: await hydratePosts(page.map((r) => r.id), userId, { includePendingMedia: true }),
    next_cursor: rows.length > q.limit && last ? encodeCursor({ t: last.t.toISOString(), id: last.id }) : null,
  };
}

// ── scheduled publishing (queue job + sweep; the database is the source of truth) ─

export async function publishDuePost(postId: string): Promise<boolean> {
  // A user muted after scheduling must not slip content out: send it back to drafts instead of publishing.
  const [pending] = await getDb().select({ author_id: posts.author_id }).from(posts).where(and(eq(posts.id, postId), eq(posts.status, 'scheduled'))).limit(1);
  if (pending && (await isMuted(pending.author_id))) {
    await getDb().update(posts).set({ status: 'draft', scheduled_at: null, updated_at: new Date() }).where(eq(posts.id, postId));
    return false;
  }
  const [row] = await getDb()
    .update(posts)
    .set({ status: 'published', published_at: new Date(), updated_at: new Date() })
    .where(and(eq(posts.id, postId), eq(posts.status, 'scheduled'), sql`${posts.scheduled_at} <= now()`, isNull(posts.hidden_at)))
    .returning({ id: posts.id, author_id: posts.author_id, kind: posts.kind });
  if (!row) return false;
  await enqueueModeration(row.id);
  void notifyUser(row.author_id, 'feed_post_published', `Your scheduled ${row.kind} is now live`, { post_id: row.id });
  return true;
}

export async function publishDueScheduledPosts(limit = 100): Promise<number> {
  const due = await getDb()
    .select({ id: posts.id })
    .from(posts)
    .where(and(eq(posts.status, 'scheduled'), sql`${posts.scheduled_at} <= now()`))
    .orderBy(posts.scheduled_at)
    .limit(limit);
  let n = 0;
  for (const d of due) if (await publishDuePost(d.id)) n += 1;
  return n;
}

