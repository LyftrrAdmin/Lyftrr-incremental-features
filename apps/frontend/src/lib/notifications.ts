import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { riserConnectHref } from '@/lib/peer-connect';

export interface NotificationView {
  id:         string;
  type:       string;
  category:   string;
  payload:    Record<string, unknown> & { message?: string };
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

export async function fetchNotifications(
  params: { unreadOnly?: boolean; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<ListNotificationsResult> {
  const qs = new URLSearchParams();
  if (params.unreadOnly) qs.set('unread', 'true');
  qs.set('page', String(params.page ?? 1));
  qs.set('limit', String(params.limit ?? 20));

  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/notifications?${qs.toString()}`, { signal });
  if (!res.ok) throw new Error(`notifications_${res.status}`);
  return res.json() as Promise<ListNotificationsResult>;
}

export async function markNotificationRead(id: string, signal?: AbortSignal): Promise<NotificationView> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/notifications/${id}/read`, {
    method: 'PATCH',
    signal,
  });
  if (!res.ok) throw new Error(`notification_read_${res.status}`);
  return res.json() as Promise<NotificationView>;
}

export async function markAllNotificationsRead(signal?: AbortSignal): Promise<{ marked_count: number }> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/notifications/read-all`, {
    method: 'PATCH',
    signal,
  });
  if (!res.ok) throw new Error(`notifications_read_all_${res.status}`);
  return res.json() as Promise<{ marked_count: number }>;
}

/** Where clicking a notification should take the user, or null to just mark it read. */
export function notificationHref(n: NotificationView): string | null {
  switch (n.type) {
    case 'peer_connect_request_received':
      return riserConnectHref('requests');
    case 'peer_connect_request_accepted':
      return riserConnectHref('connected');
    default:
      return null;
  }
}

/** Human-readable fallback for a notification's body — every dispatched type
 * includes a `message` in its payload (see notification-dispatch.service.ts),
 * but older/unknown types fall back to a generic label. */
export function notificationMessage(n: NotificationView): string {
  return typeof n.payload.message === 'string' ? n.payload.message : 'You have a new notification.';
}
