'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { config } from '@/config';
import { clerkBearer } from '@/lib/clerk-token';
import { fetchSse } from '@/lib/fetch-sse';
import {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  notificationHref,
  notificationMessage,
  type NotificationView,
} from '@/lib/notifications';

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Shared notification bell for every topbar (Riser DashboardTopBar, Lifter
 * LifterTopBar) — one implementation, one place to fix. Fetches the recent
 * list + unread count on mount, then stays live via SSE (falls back to
 * whatever was fetched on mount if the connection drops; no polling backstop
 * since a missed live event just means the badge is stale until next open).
 */
export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationView[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchNotifications({ limit: 20 }, signal);
      setNotifications(result.notifications);
      setUnreadCount(result.unread_count);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    void load(ac.signal);
    return () => ac.abort();
  }, [load]);

  // Live updates: a new dispatched notification (only ever published when
  // in-app delivery is actually enabled for its category — see
  // dispatchNotification()) is prepended immediately, no refetch needed.
  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      try {
        const token = await clerkBearer();
        if (!token) return;
        await fetchSse(
          `${config.NEXT_PUBLIC_API_URL}/api/notifications/events`,
          token,
          (raw) => {
            let msg: NotificationView;
            try { msg = JSON.parse(raw) as NotificationView; }
            catch { return; }
            if (!msg.id) return; // keep-alive pings have no payload
            setNotifications((prev) => [msg, ...prev].slice(0, 20));
            setUnreadCount((prev) => prev + 1);
          },
          ac.signal,
        );
      } catch (err) {
        // A dropped/failed SSE connection is a documented, expected fallback
        // case (see this effect's comment above) — the bell just keeps
        // showing whatever `load()` fetched on mount. Log for visibility,
        // never let it surface as an unhandled rejection / crash the page.
        // console.warn (not error): Next's dev overlay pops a red crash screen on console.error.
        console.warn('[NotificationBell] SSE connection failed', err);
      }
    })();
    return () => ac.abort();
  }, []);

  async function handleMarkRead(id: string) {
    const target = notifications.find((n) => n.id === id);
    if (!target || target.read_at) return;
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await markNotificationRead(id);
    } catch {
      // Best-effort UI optimism — a failed mark-read just means it'll still
      // show as unread next time the list is refetched, not worth a toast.
    }
  }

  // Marks it read and, for notification types with a destination (e.g. a
  // connect request -> Connect > Risers > Requests), opens that page.
  function handleClick(n: NotificationView) {
    void handleMarkRead(n.id);
    const href = notificationHref(n);
    if (href) {
      setOpen(false);
      router.push(href);
    }
  }

  async function handleMarkAllRead() {
    const previousNotifications = notifications;
    const previousUnread = unreadCount;
    setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })));
    setUnreadCount(0);
    try {
      await markAllNotificationsRead();
    } catch {
      setNotifications(previousNotifications);
      setUnreadCount(previousUnread);
    }
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        aria-expanded={open}
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full sm:h-10 sm:w-10 border border-white/20 bg-elevated/80 text-text-primary shadow-[inset_0_1px_2px_rgba(255,255,255,0.12)] transition-colors hover:bg-surface"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-[18px] w-[18px]">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2c0 .53-.21 1.04-.59 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-dash-badge-red px-1 font-outfit text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        // Phones: pinned to the screen edges, since a 360px panel hung off the bell runs off the left side.
        <div className="fixed inset-x-3 top-[68px] z-50 rounded-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[360px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
          <div className="flex items-center justify-between border-b border-dash-card-divider px-4 py-3">
            <p className="font-outfit text-sm font-semibold text-white">Notifications</p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="font-outfit text-xs text-dash-link-teal transition-colors hover:text-white"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[400px] overflow-y-auto">
            {loading ? (
              <p className="px-4 py-6 text-center font-outfit text-xs text-dash-text-quiet">Loading…</p>
            ) : error ? (
              <p className="px-4 py-6 text-center font-outfit text-xs text-dash-badge-red">{error}</p>
            ) : notifications.length === 0 ? (
              <p className="px-4 py-6 text-center font-outfit text-xs text-dash-text-quiet">You&apos;re all caught up.</p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleClick(n)}
                  className={`flex w-full items-start gap-2 border-b border-dash-card-divider px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-dash-card-bg ${
                    n.read_at ? '' : 'bg-dash-tag-blue-bg/20'
                  }`}
                >
                  {!n.read_at && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-cyan" aria-hidden />}
                  <div className={`min-w-0 flex-1 ${n.read_at ? 'pl-3.5' : ''}`}>
                    <p className="font-urbanist text-sm text-dash-text-body">{notificationMessage(n)}</p>
                    <p className="mt-0.5 font-outfit text-[11px] text-dash-text-faint">{timeAgo(n.created_at)}</p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
