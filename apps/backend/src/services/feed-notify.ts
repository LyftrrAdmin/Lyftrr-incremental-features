import { and, eq, isNull, sql } from 'drizzle-orm';
import { getDb } from '../db';
import { inAppNotifications } from '../db/schema';
import { dispatchNotification, type NotificationType } from './notification-dispatch.service';

/** Notifications are best-effort: a failure here must never fail the action that triggered it. */
async function safely(label: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.warn(`[feed-notify] ${label} failed`, err instanceof Error ? err.message : err);
  }
}

export function notifyUser(
  userId: string,
  type: NotificationType,
  message: string,
  data: Record<string, unknown> = {},
): Promise<void> {
  return safely(type, () => dispatchNotification({ userId, type, payload: { message, ...data } }));
}

/**
 * Likes are grouped: while the author has an UNREAD like-notification for this post, new likes bump
 * its counter instead of creating another row ("Asha and 4 others liked your post").
 */
export function notifyPostLiked(postId: string, authorId: string, actorId: string, actorName: string): Promise<void> {
  if (authorId === actorId) return Promise.resolve();
  return safely('post_liked', async () => {
    const db = getDb();
    const [existing] = await db
      .select({ id: inAppNotifications.id, payload: inAppNotifications.payload })
      .from(inAppNotifications)
      .where(
        and(
          eq(inAppNotifications.user_id, authorId),
          eq(inAppNotifications.type, 'feed_post_liked'),
          isNull(inAppNotifications.read_at),
          sql`${inAppNotifications.payload}->>'post_id' = ${postId}`,
        ),
      )
      .limit(1);

    if (existing) {
      const count = Number(existing.payload['count'] ?? 1) + 1;
      const first = String(existing.payload['first_actor_name'] ?? actorName);
      await db
        .update(inAppNotifications)
        .set({ payload: { ...existing.payload, count, message: `${first} and ${count - 1} other${count - 1 === 1 ? '' : 's'} liked your post` } })
        .where(eq(inAppNotifications.id, existing.id));
      return;
    }
    await dispatchNotification({
      userId: authorId,
      type: 'feed_post_liked',
      payload: { message: `${actorName} liked your post`, post_id: postId, count: 1, first_actor_name: actorName },
    });
  });
}
