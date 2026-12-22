import { getDb } from '../db';
import { inAppNotifications } from '../db/schema';
import { shouldDeliverNotification } from './user-settings.service';
import { publishNotification } from './notification-redis';
import { getNotificationDispatchQueue } from '../workers/notification-dispatch.queue';
import { isEmailEventEnabled } from '../lib/email/event-registry';
import type { NotificationCategory } from '../contracts/user-settings';

/**
 * Every notification type the platform can send, mapped to the channel-
 * preference category it's checked against (`user_settings.notification_prefs`)
 * and the title used for push/email. Adding a new notification type means
 * adding one entry here — never a raw `db.insert(inAppNotifications)` at the
 * call site (see dispatchNotification below).
 */
export const NOTIFICATION_TYPES = {
  trajectory_updated: {
    category: 'trajectoryUpdates' as NotificationCategory,
    title:    'Your trajectory was updated',
  },
  session_request_expired: {
    category: 'sessionReminders' as NotificationCategory,
    title:    'Session request expired',
  },
  fund_account_required: {
    category: 'systemAlerts' as NotificationCategory,
    title:    'Action needed: add a payout account',
  },
  payout_reversed: {
    category: 'systemAlerts' as NotificationCategory,
    title:    'Payout reversed',
  },
  payout_paid_manually: {
    category: 'systemAlerts' as NotificationCategory,
    title:    'Your payout was sent',
  },
  peer_connect_request_received: {
    category: 'communityActivity' as NotificationCategory,
    title:    'New connect request',
  },
  peer_connect_request_accepted: {
    category: 'communityActivity' as NotificationCategory,
    title:    'Connect request accepted',
  },
  peer_message_received: {
    category: 'communityActivity' as NotificationCategory,
    title:    'New message',
  },
  feed_post_liked: {
    category: 'communityActivity' as NotificationCategory,
    title:    'New likes on your post',
  },
  feed_post_commented: {
    category: 'communityActivity' as NotificationCategory,
    title:    'New comment on your post',
  },
  feed_comment_replied: {
    category: 'communityActivity' as NotificationCategory,
    title:    'New reply to your comment',
  },
  feed_comment_liked: {
    category: 'communityActivity' as NotificationCategory,
    title:    'Someone liked your comment',
  },
  feed_post_shared: {
    category: 'communityActivity' as NotificationCategory,
    title:    'Your post was shared',
  },
  feed_post_published: {
    category: 'communityActivity' as NotificationCategory,
    title:    'Your post is live',
  },
  feed_report_outcome: {
    category: 'systemAlerts' as NotificationCategory,
    title:    'Update on your report',
  },
  webinar_registered: {
    category: 'communityActivity' as NotificationCategory,
    title:    "You're registered",
  },
  webinar_reminder: {
    category: 'communityActivity' as NotificationCategory,
    title:    'Webinar reminder',
  },
  webinar_update: {
    category: 'systemAlerts' as NotificationCategory,
    title:    'Webinar update',
  },
  webinar_followup: {
    category: 'communityActivity' as NotificationCategory,
    title:    'Thanks for joining',
  },
  verification_rejected: {
    category: 'systemAlerts' as NotificationCategory,
    title:    'Your Lyftrr Lifter application was not approved',
  },
  verification_request_changes: {
    category: 'systemAlerts' as NotificationCategory,
    title:    'Action needed on your Lyftrr Lifter application',
  },
  session_booking_requested: {
    category: 'sessionReminders' as NotificationCategory,
    title:    'New session request',
  },
  session_booking_confirmed: {
    category: 'sessionReminders' as NotificationCategory,
    title:    'Your session is confirmed',
  },
  session_cancelled: {
    category: 'sessionReminders' as NotificationCategory,
    title:    'Your session was cancelled',
  },
  session_reschedule_confirmed: {
    category: 'sessionReminders' as NotificationCategory,
    title:    'Your proposed time was accepted',
  },
  session_feedback_requested: {
    category: 'sessionReminders' as NotificationCategory,
    title:    'How was your session?',
  },
  session_reminder_24h: {
    category: 'sessionReminders' as NotificationCategory,
    title:    'Your session is tomorrow',
  },
  session_reminder_1h: {
    category: 'sessionReminders' as NotificationCategory,
    title:    'Your session starts in 1 hour',
  },
  session_reminder_15m: {
    category: 'sessionReminders' as NotificationCategory,
    title:    'Your session starts in 15 minutes',
  },
} as const;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;

/** Upper bound on each Redis step (SSE publish, queue add) in dispatchNotification. */
const REDIS_STEP_TIMEOUT_MS = 3_000;

/**
 * Runs a Redis side effect without letting it hold up the caller. Our Redis
 * clients use `maxRetriesPerRequest: null` (BullMQ's requirement), so while
 * Redis is unreachable a command waits forever instead of failing — and the
 * caller's HTTP request (send message, connect, accept, …) would never get a
 * response even though its DB write already succeeded. The in-app row is the
 * source of truth (the client also polls), so a missed publish or enqueue is
 * logged, not thrown.
 */
async function bestEffort(label: string, step: () => Promise<unknown>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${REDIS_STEP_TIMEOUT_MS}ms`)), REDIS_STEP_TIMEOUT_MS);
  });
  try {
    await Promise.race([step(), timeout]);
  } catch (err) {
    console.warn(`[notification-dispatch] ${label} skipped:`, err instanceof Error ? err.message : err);
  } finally {
    clearTimeout(timer);
  }
}

export interface DispatchNotificationInput {
  userId:  string;
  type:    NotificationType;
  /** Structured data for the notification centre / in-app client. Must include
   * a human-readable `message: string` — it's reused as the push/email body. */
  payload: Record<string, unknown> & { message: string };
  /** Set when the caller is sending a richer version of this notification's
   * email itself (e.g. via the transactional-email queue, for HTML/attachments
   * this pipeline doesn't carry) — dispatchNotification still handles in-app +
   * push normally, it just skips queuing its own plain-text email so the user
   * doesn't get two. */
  skipEmailChannel?: boolean;
}

/**
 * Single entry point for every outbound notification — in-app (DB row + SSE
 * publish, synchronous so the centre and any open SSE connection see it
 * immediately) and push/email (queued, best-effort, never blocks the caller).
 * Each channel is gated by the user's own `notification_prefs` for the type's
 * category; a user who disabled a channel simply never gets dispatched on it.
 */
export async function dispatchNotification(input: DispatchNotificationInput): Promise<void> {
  const { userId, type, payload, skipEmailChannel } = input;
  const { category, title } = NOTIFICATION_TYPES[type];
  const db = getDb();

  const [inAppEnabled, pushEnabled, emailPreferenceEnabled] = await Promise.all([
    shouldDeliverNotification(userId, category, 'inApp'),
    shouldDeliverNotification(userId, category, 'push'),
    shouldDeliverNotification(userId, category, 'email'),
  ]);
  // The user's own preference AND the platform-wide ops switch both have to
  // allow it — the latter is the single, ops-controllable kill switch per
  // email event type (see lib/email/event-registry.ts), independent of and
  // layered on top of per-user opt-out. skipEmailChannel overrides both when
  // the caller is sending a richer version of this email through a different
  // pipeline (see DispatchNotificationInput's doc comment).
  const emailEnabled = !skipEmailChannel && emailPreferenceEnabled && isEmailEventEnabled(type);

  if (inAppEnabled) {
    const [row] = await db
      .insert(inAppNotifications)
      .values({ user_id: userId, type, category, payload })
      .returning();
    if (row) {
      await bestEffort(`publish ${type}`, () =>
        publishNotification(userId, {
          id:         row.id,
          type:       row.type,
          category:   row.category,
          payload:    row.payload,
          created_at: row.created_at.toISOString(),
        }),
      );
    }
  }

  if (pushEnabled || emailEnabled) {
    await bestEffort(`enqueue ${type}`, () =>
      getNotificationDispatchQueue().add('dispatch', {
        userId,
        title,
        message:  payload.message,
        channels: { push: pushEnabled, email: emailEnabled },
      }),
    );
  }
}
