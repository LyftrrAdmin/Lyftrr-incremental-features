'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import {
  fetchUserSettings,
  NOTIFICATION_LABELS,
  patchUserSettings,
  type NotificationCategory,
  type NotificationPrefs,
} from '@/lib/user-settings';

const CATEGORIES: NotificationCategory[] = [
  'sessionReminders',
  'trajectoryUpdates',
  'communityActivity',
  'systemAlerts',
];

function Toggle({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        'relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50',
        checked ? 'bg-accent-cyan' : 'bg-divider',
      ].join(' ')}
    >
      <span
        className={[
          'absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform',
          checked ? 'left-[22px]' : 'left-0.5',
        ].join(' ')}
      />
    </button>
  );
}

export default function NotificationsSettingsPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    fetchUserSettings(ac.signal)
      .then((data) => setPrefs(data.notificationPrefs))
      .catch(() => {
        if (!ac.signal.aborted) setError('Could not load notification settings.');
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const updateChannel = useCallback(
    async (category: NotificationCategory, channel: 'push' | 'inApp', value: boolean) => {
      if (!prefs) return;
      const previous = prefs;
      setPrefs({
        ...prefs,
        [category]: { ...prefs[category], [channel]: value },
      });
      setSaving(true);
      setError(null);
      try {
        const updated = await patchUserSettings({
          notificationPrefs: { [category]: { [channel]: value } },
        });
        setPrefs(updated.notificationPrefs);
      } catch {
        setPrefs(previous);
        setError('Could not save changes.');
      } finally {
        setSaving(false);
      }
    },
    [prefs],
  );

  if (!isLoaded || (isSignedIn && loading && !prefs)) {
    return (
      <div className="flex h-full items-center justify-center px-8 py-8">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-full items-center justify-center px-8 py-8">
        <p className="text-sm text-text-secondary">Sign in to manage notifications.</p>
      </div>
    );
  }

  return (
    <div className="px-8 py-8">
      <header className="mb-8">
        <h1 className="font-display text-2xl font-bold text-text-primary">Notifications</h1>
        <p className="mt-1 text-sm text-text-secondary">Control how and when we reach you</p>
      </header>

      {error && (
        <p className="mb-4 text-sm text-accent-red" role="alert">
          {error}
        </p>
      )}

      {prefs && (
        <section className="overflow-hidden rounded-card border border-white/[0.08] bg-surface">
          <div className="grid grid-cols-[1fr_80px_80px] gap-4 border-b border-white/[0.06] px-5 py-3 text-xs font-medium uppercase tracking-wide text-text-muted">
            <span>Category</span>
            <span className="text-center">Push</span>
            <span className="text-center">In-app</span>
          </div>
          <ul className="divide-y divide-white/[0.06]">
            {CATEGORIES.map((category) => (
              <li
                key={category}
                className="grid grid-cols-[1fr_80px_80px] items-center gap-4 px-5 py-4"
              >
                <span className="text-sm text-text-primary">{NOTIFICATION_LABELS[category]}</span>
                <div className="flex justify-center">
                  <Toggle
                    checked={prefs[category].push}
                    disabled={saving}
                    label={`${NOTIFICATION_LABELS[category]} push`}
                    onChange={(v) => void updateChannel(category, 'push', v)}
                  />
                </div>
                <div className="flex justify-center">
                  <Toggle
                    checked={prefs[category].inApp}
                    disabled={saving}
                    label={`${NOTIFICATION_LABELS[category]} in-app`}
                    onChange={(v) => void updateChannel(category, 'inApp', v)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {saving && (
        <p className="mt-3 text-xs text-text-muted">Saving…</p>
      )}
    </div>
  );
}
