'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import {
  fetchUserSettings,
  patchUserSettings,
  VISIBILITY_LABELS,
  type PrivacySettings,
  type ProfileVisibility,
} from '@/lib/user-settings';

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

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 px-5 py-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-text-primary">{title}</p>
        {description && (
          <p className="mt-0.5 text-xs text-text-secondary">{description}</p>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function PrivacySettingsPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [privacy, setPrivacy] = useState<PrivacySettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    fetchUserSettings(ac.signal)
      .then((data) => setPrivacy(data.privacySettings))
      .catch(() => {
        if (!ac.signal.aborted) setError('Could not load privacy settings.');
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const savePatch = useCallback(
    async (patch: Partial<PrivacySettings>, optimistic: PrivacySettings) => {
      const previous = privacy;
      setPrivacy(optimistic);
      setSaving(true);
      setError(null);
      try {
        const updated = await patchUserSettings({ privacySettings: patch });
        setPrivacy(updated.privacySettings);
      } catch {
        if (previous) setPrivacy(previous);
        setError('Could not save changes.');
      } finally {
        setSaving(false);
      }
    },
    [privacy],
  );

  const setVisibility = (value: ProfileVisibility) => {
    if (!privacy) return;
    void savePatch({ profileVisibility: value }, { ...privacy, profileVisibility: value });
  };

  const setBoolean = (key: 'searchableByEmail' | 'showRealName', value: boolean) => {
    if (!privacy) return;
    void savePatch({ [key]: value }, { ...privacy, [key]: value });
  };

  if (!isLoaded || (isSignedIn && loading && !privacy)) {
    return (
      <div className="flex h-full items-center justify-center px-8 py-8">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-full items-center justify-center px-8 py-8">
        <p className="text-sm text-text-secondary">Sign in to manage privacy settings.</p>
      </div>
    );
  }

  return (
    <div className="px-8 py-8">
      <header className="mb-8">
        <h1 className="font-display text-2xl font-bold text-text-primary">Privacy</h1>
        <p className="mt-1 text-sm text-text-secondary">Manage your data and privacy preferences</p>
      </header>

      {error && (
        <p className="mb-4 text-sm text-accent-red" role="alert">
          {error}
        </p>
      )}

      {privacy && (
        <section className="overflow-hidden rounded-card border border-white/[0.08] bg-surface divide-y divide-white/[0.06]">
          <SettingRow
            title="Profile visibility"
            description="Who can see your profile on Lyftrr"
          >
            <select
              value={privacy.profileVisibility}
              disabled={saving}
              onChange={(e) => setVisibility(e.target.value as ProfileVisibility)}
              className="min-w-[220px] rounded-md border border-white/[0.08] bg-surface-2 px-3 py-2 text-sm text-text-primary outline-none transition-colors focus:border-accent-cyan disabled:opacity-50"
            >
              {(Object.keys(VISIBILITY_LABELS) as ProfileVisibility[]).map((key) => (
                <option key={key} value={key}>
                  {VISIBILITY_LABELS[key]}
                </option>
              ))}
            </select>
          </SettingRow>

          <SettingRow
            title="Searchable by email"
            description="Allow others to find you using your email address"
          >
            <Toggle
              checked={privacy.searchableByEmail}
              disabled={saving}
              label="Searchable by email"
              onChange={(v) => setBoolean('searchableByEmail', v)}
            />
          </SettingRow>

          <SettingRow
            title="Show real name"
            description="Display your full name instead of a display alias"
          >
            <Toggle
              checked={privacy.showRealName}
              disabled={saving}
              label="Show real name"
              onChange={(v) => setBoolean('showRealName', v)}
            />
          </SettingRow>
        </section>
      )}

      {saving && (
        <p className="mt-3 text-xs text-text-muted">Saving…</p>
      )}
    </div>
  );
}
