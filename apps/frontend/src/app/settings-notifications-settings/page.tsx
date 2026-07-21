'use client';

import Link from 'next/link';
import { Fragment, useEffect, useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';
import {
  fetchUserSettings,
  patchUserSettings,
  type NotificationCategory,
  type NotificationPrefs,
} from '@/lib/user-settings';

const ALL_CATEGORIES: NotificationCategory[] = [
  'sessionReminders',
  'trajectoryUpdates',
  'communityActivity',
  'systemAlerts',
];

type NotificationItem = {
  id: string;
  title: string;
  body: string;
  time: string;
  unread?: boolean;
  link?: { label: string; href?: string; action?: 'session-cancelled' };
};

// This feed has no backend of its own yet — `in-app-notifications` exists as a DB
// schema table but no route exposes it (DRIFT-018). Kept as mock, delete-only,
// same as before this page was wired.
const MOCK_NOTIFICATIONS: NotificationItem[] = [
  {
    id: '1',
    title: 'Booking Confirmed',
    body: 'Your session with Arun Kumar has been confirmed for July 20, 2:00 pm.',
    time: '15m ago',
    unread: true,
  },
  {
    id: '2',
    title: 'Reminder: Booking Upcoming',
    body: 'Your booking is scheduled for today, in next 2 hours',
    time: '1d ago',
  },
  {
    id: '3',
    title: 'Refund Initiation',
    body: 'Your refund of ₹1,799 has been initiated and will be reflected on your account within 3 business days',
    time: '2d ago',
  },
  {
    id: '4',
    title: 'Booking Cancelled!',
    body: 'Your session with Swati Sharma has been cancelled.',
    time: '2d ago',
    link: { label: 'Click here to view details', action: 'session-cancelled' },
  },
  {
    id: '5',
    title: 'Session Rescheduled!',
    body: 'Your session has been rescheduled for July 30, 3:00 pm.',
    time: '2d ago',
  },
];

const NOTIFICATION_ITEM_LINK_CLASS =
  'inline cursor-pointer border-0 bg-transparent p-0 font-outfit font-light text-brand-green underline underline-offset-2 transition-opacity hover:opacity-80';

function ToggleSwitch({
  enabled,
  onChange,
  label,
  description,
  disabled = false,
}: {
  enabled: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex w-full items-center justify-between gap-4">
      <div className="flex flex-col gap-1.5">
        <p className="font-urbanist text-sm font-medium text-white">{label}</p>
        <p className="font-urbanist text-sm font-medium text-dash-toggle-desc">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!enabled)}
        className={`relative h-6 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${
          enabled ? 'bg-dash-toggle-on-bg' : 'bg-dash-track-bg'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            enabled ? 'left-[26px]' : 'left-0.5'
          }`}
        />
      </button>
    </div>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="h-[22px] w-[22px] shrink-0">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
      />
    </svg>
  );
}

function SessionCancelledModal({
  open,
  onClose,
  onInitiateRefund,
}: {
  open: boolean;
  onClose: () => void;
  onInitiateRefund: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    window.scrollTo(0, 0);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-cancelled-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-[611px] overflow-y-auto rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-9"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="session-cancelled-modal-title" className="font-outfit text-2xl font-semibold text-auth-text">
          Session Cancelled
        </h2>
        <p className="mt-2 font-outfit text-sm text-dash-modal-subtitle">This session has been called by the lifter</p>

        <div className="relative mt-6 overflow-hidden rounded-[20px] bg-dash-calendar-bg p-5">
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-outfit text-lg font-medium text-auth-text">SQLs for PMs Bootcamp</h3>
            <div className="flex h-7 shrink-0 items-center gap-1 rounded-md bg-dash-insight-tag-bg px-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/rating-star-icon.png" alt="" className="h-3.5 w-3.5 object-contain" aria-hidden />
              <span className="brand-gradient-text font-outfit text-[16px]">4.8</span>
            </div>
          </div>
          <span className="mt-3 inline-flex h-[25px] items-center justify-center rounded-md bg-dash-tag-teal-bg px-3 font-outfit text-xs text-dash-tag-teal-text">
            Skill Building
          </span>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5 font-outfit text-sm text-dash-modal-subtitle">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/clock-icon.png" alt="" className="h-[13px] w-[13px] object-contain" aria-hidden />
                60 mins
              </span>
              <span className="flex items-center gap-1.5 font-outfit text-sm text-dash-modal-subtitle">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/video-camera-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
                Video Meet
              </span>
            </div>
            <p className="font-outfit text-lg text-white">Rs. 1500</p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-[10px] bg-dash-insight-tag-bg p-4">
            <div className="flex items-center gap-3">
              <div className="relative h-10 w-10 shrink-0 rounded-full bg-dash-icon-circle-bg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/card-refund-icon.png"
                  alt=""
                  className="absolute left-1/2 top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 object-contain"
                  aria-hidden
                />
              </div>
              <p className="font-outfit text-sm text-dash-modal-text-light">Receive Refund</p>
            </div>
            <p className="font-outfit text-xs text-dash-modal-subtitle">
              Get the complete amount refunded for this cancelled session
            </p>
            <button
              type="button"
              onClick={onInitiateRefund}
              className="dash-edit-btn-gradient-border mt-auto flex h-[44px] items-center justify-center rounded-[10px] font-outfit text-[16px] text-dash-view-profile-text transition-opacity hover:opacity-90"
            >
              Refund Amount
            </button>
          </div>

          <div className="dash-highlight-card-gradient-border flex flex-col gap-3 rounded-[10px] p-4 shadow-[0px_0px_15px_0px_rgba(206,206,206,0.25)]">
            <div className="flex items-center gap-3">
              <div className="relative h-10 w-10 shrink-0 rounded-full bg-dash-icon-circle-bg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/calendar-invite-icon.png"
                  alt=""
                  className="absolute left-1/2 top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 object-contain"
                  aria-hidden
                />
              </div>
              <p className="font-outfit text-sm text-dash-modal-text-light">View Other Available Slots</p>
            </div>
            <p className="font-outfit text-xs text-dash-modal-subtitle">
              Pick New date &amp; time as per availability with the same lifter
            </p>
            <Link
              href="/sessions-upcoming?overlay=reschedule"
              onClick={onClose}
              className="mt-auto flex h-[44px] items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
            >
              View Slots
            </Link>
          </div>
        </div>

        <Link
          href="/connect-lifter"
          onClick={onClose}
          className="mt-6 flex h-[48px] items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
        >
          Explore other lifters
        </Link>
      </div>
    </div>
  );
}

function InitiateRefundModal({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="initiate-refund-modal-title"
      onClick={onClose}
    >
      <div
        className="relative flex w-full max-w-[438px] flex-col items-center rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-8 pb-8 pt-9 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-5 top-5 flex h-[22px] w-[22px] items-center justify-center text-dash-modal-subtitle transition-colors hover:text-white"
        >
          <svg viewBox="0 0 24 24" fill="none" className="h-[22px] w-[22px]" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
        <div className="flex flex-col items-center gap-5 text-center">
          <h2 id="initiate-refund-modal-title" className="font-outfit text-lg font-medium text-white">
            Initiate Refund
          </h2>
          <p className="font-outfit text-[16px] font-light text-dash-modal-subtitle-alt">
            Your refund will be initiated within 24 hours
          </p>
        </div>
        <div className="mt-8 flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
            className="dash-edit-btn-gradient-border flex h-[44px] items-center justify-center rounded-[10px] px-6 font-outfit text-[16px] text-dash-view-profile-text transition-opacity hover:opacity-90"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onConfirm();
            }}
            className="flex h-[44px] items-center justify-center rounded-[10px] bg-auth-btn px-6 font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
          >
            Yes, initiate refund
          </button>
        </div>
      </div>
    </div>
  );
}

function RefundInitiatedModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="refund-initiated-modal-title"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-[438px] flex-col items-center gap-2 rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-8 text-center shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="refund-initiated-modal-title" className="font-outfit text-lg font-semibold text-auth-text">
          Refund Initiated!
        </h2>
        <p className="font-outfit text-sm font-light text-dash-filter-label">
          Your refund has been initiated and will be credited to your source account within 7 business days
        </p>
      </div>
    </div>
  );
}

export default function SettingsNotificationsSettingsPage() {
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [prefsLoading, setPrefsLoading] = useState(true);
  const [savingChannel, setSavingChannel] = useState<'push' | 'inApp' | null>(null);
  const [notifications, setNotifications] = useState(MOCK_NOTIFICATIONS);
  const [sessionCancelledOpen, setSessionCancelledOpen] = useState(false);
  const [initiateRefundOpen, setInitiateRefundOpen] = useState(false);
  const [refundInitiatedOpen, setRefundInitiatedOpen] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    void fetchUserSettings(ac.signal)
      .then((s) => !ac.signal.aborted && setPrefs(s.notificationPrefs))
      .catch(() => {})
      .finally(() => !ac.signal.aborted && setPrefsLoading(false));
    return () => ac.abort();
  }, []);

  // These two switches collapse the real per-category (session reminders,
  // trajectory updates, community activity, system alerts) × channel prefs
  // into one master on/off per channel — "on" means every category has that
  // channel enabled. Toggling flips all 4 categories together.
  const pushEnabled = prefs ? ALL_CATEGORIES.every((c) => prefs[c].push) : true;
  const inAppEnabled = prefs ? ALL_CATEGORIES.every((c) => prefs[c].inApp) : true;

  async function setChannel(channel: 'push' | 'inApp', value: boolean) {
    if (!prefs) return;
    const previous = prefs;
    const next: NotificationPrefs = { ...prefs };
    for (const category of ALL_CATEGORIES) {
      next[category] = { ...next[category], [channel]: value };
    }
    setPrefs(next);
    setSavingChannel(channel);
    try {
      const patch = Object.fromEntries(ALL_CATEGORIES.map((c) => [c, { [channel]: value }]));
      const updated = await patchUserSettings({ notificationPrefs: patch });
      setPrefs(updated.notificationPrefs);
    } catch {
      setPrefs(previous);
    } finally {
      setSavingChannel(null);
    }
  }

  function removeNotification(id: string) {
    setNotifications((items) => items.filter((item) => item.id !== id));
  }

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Account</h1>
            <p className="mt-2 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career.
            </p>
          </div>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <span>Settings</span>
          </p>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <AccountSettingsSidebar className={ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS} />

          <div className="min-w-0 flex-1">
            <section
              aria-label="Notifications"
              className="dash-hero-gradient-bg rounded-[24px] p-5 sm:p-8 lg:rounded-[40px]"
            >
              <h2 className="mb-6 font-outfit text-[20px] font-semibold text-auth-text">Notifications</h2>

              <div className="mb-8 flex flex-col gap-5 rounded-[10px] bg-dash-input-bg p-5">
                <ToggleSwitch
                  label="Push Notifications"
                  description="Receive app notifications"
                  enabled={pushEnabled}
                  disabled={prefsLoading || savingChannel !== null}
                  onChange={(value) => void setChannel('push', value)}
                />
                {/* The real backend has push/in-app channels, not push/email — renamed
                    to match what this toggle actually controls (DRIFT-018). */}
                <ToggleSwitch
                  label="In-App Notifications"
                  description="Receive notifications inside Lyftrr"
                  enabled={inAppEnabled}
                  disabled={prefsLoading || savingChannel !== null}
                  onChange={(value) => void setChannel('inApp', value)}
                />
              </div>

              <ul className="flex flex-col">
                {notifications.map((item, index) => (
                  <Fragment key={item.id}>
                    <li className="relative flex flex-col gap-1 py-3 pr-6">
                      {item.unread && (
                        <span
                          className="absolute right-0 top-3 block h-2 w-2 rounded-full bg-brand-green"
                          aria-label="Unread"
                        />
                      )}
                      <p className="font-outfit text-sm font-semibold text-white">{item.title}</p>
                      <p className="font-outfit text-sm font-light text-dash-notif-body-text">
                        {item.body}
                        {item.link && (
                          <>
                            {' '}
                            {item.link.action === 'session-cancelled' ? (
                              <button
                                type="button"
                                onClick={() => setSessionCancelledOpen(true)}
                                className={NOTIFICATION_ITEM_LINK_CLASS}
                              >
                                {item.link.label}
                              </button>
                            ) : (
                              <Link href={item.link.href ?? '#'} className={NOTIFICATION_ITEM_LINK_CLASS}>
                                {item.link.label}
                              </Link>
                            )}
                          </>
                        )}
                      </p>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="font-outfit text-xs font-medium text-dash-notif-time-text">{item.time}</span>
                        <button
                          type="button"
                          onClick={() => removeNotification(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="text-white/70 transition-colors hover:text-accent-red"
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    </li>
                    {index < notifications.length - 1 && (
                      <li aria-hidden className="list-none">
                        <div className="h-px w-full bg-dash-notif-divider" />
                      </li>
                    )}
                  </Fragment>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </main>

      <SessionCancelledModal
        open={sessionCancelledOpen}
        onClose={() => setSessionCancelledOpen(false)}
        onInitiateRefund={() => {
          setSessionCancelledOpen(false);
          setInitiateRefundOpen(true);
        }}
      />
      <InitiateRefundModal
        open={initiateRefundOpen}
        onClose={() => setInitiateRefundOpen(false)}
        onConfirm={() => {
          setInitiateRefundOpen(false);
          setRefundInitiatedOpen(true);
        }}
      />
      <RefundInitiatedModal open={refundInitiatedOpen} onClose={() => setRefundInitiatedOpen(false)} />
    </div>
  );
}
