import { createHash, randomBytes } from 'crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { config } from '../config';
import { getDb } from '../db';
import { posts, shareEvents } from '../db/schema';
import { enqueueShareVisit } from '../workers/share-attribution.queue';
import { loadVisiblePost } from './feed-common';
import { notifyUser } from './feed-notify';

const CHANNEL_PREFIX: Record<string, string> = {
  linkedin: 'li',
  x: 'x',
  whatsapp: 'wa',
  facebook: 'fb',
  email: 'em',
  copy_link: 'cl',
  other: 'ot',
};

export function canonicalUrl(post: { kind: string; slug: string | null; id: string }): string {
  const base = config.FEED_PUBLIC_BASE_URL.replace(/\/+$/, '');
  return post.kind === 'article' && post.slug ? `${base}/a/${post.slug}` : `${base}/feeds/posts/${post.id}`;
}

/** Records that `userId` shared a post and returns the trackable link (`?ref=<channel>_<code>`). */
export async function sharePost(userId: string, userName: string, postId: string, channel: string) {
  const post = await loadVisiblePost(postId, userId);
  const ref = `${CHANNEL_PREFIX[channel] ?? 'ot'}_${randomBytes(4).toString('hex')}`;
  const db = getDb();

  const [updated] = await db.transaction(async (tx) => {
    await tx.insert(shareEvents).values({ post_id: postId, sharer_id: userId, event_type: 'share', channel, ref_code: ref });
    return tx
      .update(posts)
      .set({ share_count: sql`${posts.share_count} + 1` })
      .where(eq(posts.id, postId))
      .returning({ share_count: posts.share_count });
  });

  if (post.author_id !== userId) {
    void notifyUser(post.author_id, 'feed_post_shared', `${userName} shared your ${post.kind}`, { post_id: postId });
  }
  return { ref_code: ref, share_url: `${canonicalUrl(post)}?ref=${ref}`, share_count: updated?.share_count ?? post.share_count + 1 };
}

/** Day-salted hash so visits can be de-duplicated without storing an IP or user agent. */
export function visitorHash(ip: string, userAgent: string, now = new Date()): string {
  return createHash('sha256')
    .update(`${config.FEED_VISITOR_HASH_SALT}|${now.toISOString().slice(0, 10)}|${ip}|${userAgent}`)
    .digest('hex')
    .slice(0, 32);
}

export function trackVisit(postId: string, refCode: string, ip: string, userAgent: string): Promise<void> {
  return enqueueShareVisit({ postId, refCode, visitorHash: visitorHash(ip, userAgent) });
}

/** share-attribution job body. Only refs that were really issued by a share are recorded. */
export async function recordShareVisit(data: { postId: string; refCode: string; visitorHash: string }): Promise<boolean> {
  const db = getDb();
  const [origin] = await db
    .select({ channel: shareEvents.channel })
    .from(shareEvents)
    .where(and(eq(shareEvents.post_id, data.postId), eq(shareEvents.ref_code, data.refCode), eq(shareEvents.event_type, 'share')))
    .limit(1);
  if (!origin) return false;

  const [dup] = await db
    .select({ id: shareEvents.id })
    .from(shareEvents)
    .where(
      and(
        eq(shareEvents.post_id, data.postId),
        eq(shareEvents.ref_code, data.refCode),
        eq(shareEvents.event_type, 'visit'),
        eq(shareEvents.visitor_hash, data.visitorHash),
        gt(shareEvents.created_at, sql`now() - interval '24 hours'`),
      ),
    )
    .limit(1);
  if (dup) return false;

  await db.insert(shareEvents).values({
    post_id: data.postId,
    event_type: 'visit',
    channel: origin.channel,
    ref_code: data.refCode,
    visitor_hash: data.visitorHash,
  });
  return true;
}
