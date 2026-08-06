import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '../db';
import { inAppNotifications } from '../db/schema';

export class NotificationNotFoundError extends Error {
  constructor() { super('notification_not_found'); }
}

export interface NotificationView {
  id:         string;
  type:       string;
  category:   string;
  payload:    Record<string, unknown>;
  read_at:    string | null;
  created_at: string;
}

export interface ListNotificationsResult {
  notifications: NotificationView[];
  unread_count:  number;
  total:         number;
  page:          number;
  limit:         number;
  totalPages:    number;
}

function toView(row: {
  id: string;
  type: string;
  category: string;
  payload: Record<string, unknown>;
  read_at: Date | null;
  created_at: Date;
}): NotificationView {
  return {
    id:         row.id,
    type:       row.type,
    category:   row.category,
    payload:    row.payload,
    read_at:    row.read_at?.toISOString() ?? null,
    created_at: row.created_at.toISOString(),
  };
}

export async function listNotifications(
  userId: string,
  params: { page: number; limit: number; unreadOnly: boolean },
): Promise<ListNotificationsResult> {
  const { page, limit, unreadOnly } = params;
  const db = getDb();
  const offset = (page - 1) * limit;

  const where = unreadOnly
    ? and(eq(inAppNotifications.user_id, userId), isNull(inAppNotifications.read_at))
    : eq(inAppNotifications.user_id, userId);

  const [countResult, unreadResult, rows] = await Promise.all([
    db.select({ total: count() }).from(inAppNotifications).where(where),
    db
      .select({ total: count() })
      .from(inAppNotifications)
      .where(and(eq(inAppNotifications.user_id, userId), isNull(inAppNotifications.read_at))),
    db
      .select({
        id:         inAppNotifications.id,
        type:       inAppNotifications.type,
        category:   inAppNotifications.category,
        payload:    inAppNotifications.payload,
        read_at:    inAppNotifications.read_at,
        created_at: inAppNotifications.created_at,
      })
      .from(inAppNotifications)
      .where(where)
      .orderBy(desc(inAppNotifications.created_at))
      .limit(limit)
      .offset(offset),
  ]);

  const total = countResult[0]?.total ?? 0;

  return {
    notifications: rows.map(toView),
    unread_count:  unreadResult[0]?.total ?? 0,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/** Idempotent — marking an already-read notification read again leaves its
 * original read_at untouched rather than bumping it to now(). */
export async function markNotificationRead(userId: string, notificationId: string): Promise<NotificationView> {
  const db = getDb();
  const [row] = await db
    .update(inAppNotifications)
    .set({ read_at: new Date() })
    .where(and(
      eq(inAppNotifications.id, notificationId),
      eq(inAppNotifications.user_id, userId),
      isNull(inAppNotifications.read_at),
    ))
    .returning();

  if (row) return toView(row);

  // Either it doesn't exist, belongs to someone else, or was already read.
  const [existing] = await db
    .select({
      id:         inAppNotifications.id,
      type:       inAppNotifications.type,
      category:   inAppNotifications.category,
      payload:    inAppNotifications.payload,
      read_at:    inAppNotifications.read_at,
      created_at: inAppNotifications.created_at,
    })
    .from(inAppNotifications)
    .where(and(eq(inAppNotifications.id, notificationId), eq(inAppNotifications.user_id, userId)))
    .limit(1);

  if (!existing) throw new NotificationNotFoundError();
  return toView(existing);
}

/** Returns how many were newly marked read. */
export async function markAllNotificationsRead(userId: string): Promise<number> {
  const db = getDb();
  const rows = await db
    .update(inAppNotifications)
    .set({ read_at: new Date() })
    .where(and(eq(inAppNotifications.user_id, userId), isNull(inAppNotifications.read_at)))
    .returning({ id: inAppNotifications.id });
  return rows.length;
}
