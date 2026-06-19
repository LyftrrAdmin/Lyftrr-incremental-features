'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import {
  experienceLabel,
  fetchUserProfile,
  patchUserProfile,
  resetMyAccount,
  type ExperienceBand,
  type UserProfile,
} from '@/lib/user-profile';
import { config } from '@/config';

const EXPERIENCE_OPTIONS: ExperienceBand[] = ['0-2', '3-5', '6-10', '10-15', '15+'];

const inputClass =
  'w-full rounded-md border border-white/[0.08] bg-surface-2 px-3 py-2 text-sm text-text-primary outline-none transition-colors placeholder:text-text-muted focus:border-accent-cyan disabled:opacity-50';

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-text-muted">{label}</label>
      {children}
    </div>
  );
}

export default function AccountSettingsPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [draft, setDraft] = useState<UserProfile | null>(null);
  const [skillsText, setSkillsText] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    fetchUserProfile(ac.signal)
      .then((data) => {
        setProfile(data);
        setDraft(data);
        setSkillsText(data.skills.join(', '));
      })
      .catch(() => {
        if (!ac.signal.aborted) setError('Could not load account details.');
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const save = useCallback(async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    const skills = skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const updated = await patchUserProfile({
        name: draft.name.trim(),
        bio: draft.bio?.trim() || null,
        currentRole: draft.currentRole?.trim() || null,
        currentCompany: draft.currentCompany?.trim() || null,
        yearsExperience: draft.yearsExperience,
        industry: draft.industry?.trim() || null,
        function: draft.function?.trim() || null,
        targetRole: draft.targetRole?.trim() || null,
        careerAmbition: draft.careerAmbition?.trim() || null,
        skills,
      });
      setProfile(updated);
      setDraft(updated);
      setSkillsText(updated.skills.join(', '));
      setSaved(true);
    } catch {
      setError('Could not save changes.');
    } finally {
      setSaving(false);
    }
  }, [draft, skillsText]);

  const handleReset = useCallback(async () => {
    setResetting(true);
    setResetError(null);
    try {
      await resetMyAccount();
      // Hard navigation so Clerk re-fetches the session token with onboardingComplete cleared.
      window.location.replace('/onboarding');
    } catch {
      setResetError('Reset failed. Please try again.');
      setResetting(false);
      setConfirmReset(false);
    }
  }, []);

  if (!isLoaded || (isSignedIn && loading && !profile)) {
    return (
      <div className="flex h-full items-center justify-center px-8 py-8">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-full items-center justify-center px-8 py-8">
        <p className="text-sm text-text-secondary">Sign in to manage your account.</p>
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="flex h-full items-center justify-center px-8 py-8">
        <p className="text-sm text-accent-red" role="alert">
          {error ?? 'Could not load account details.'}
        </p>
      </div>
    );
  }

  return (
    <div className="px-8 py-8">
      <header className="mb-8">
        <h1 className="font-display text-2xl font-bold text-text-primary">Account</h1>
        <p className="mt-1 text-sm text-text-secondary">Manage your profile and account details</p>
      </header>

      {error && (
        <p className="mb-4 text-sm text-accent-red" role="alert">
          {error}
        </p>
      )}

      {saved && !error && (
        <p className="mb-4 text-sm text-accent-cyan">Changes saved.</p>
      )}

      <section className="max-w-xl space-y-4 rounded-card border border-white/[0.08] bg-surface p-5">
        <Field label="Full name">
          <input
            type="text"
            value={draft.name}
            disabled={saving}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className={inputClass}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Current role">
            <input
              type="text"
              value={draft.currentRole ?? ''}
              disabled={saving}
              onChange={(e) => setDraft({ ...draft, currentRole: e.target.value || null })}
              className={inputClass}
            />
          </Field>
          <Field label="Company">
            <input
              type="text"
              value={draft.currentCompany ?? ''}
              disabled={saving}
              onChange={(e) => setDraft({ ...draft, currentCompany: e.target.value || null })}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Experience">
          <select
            value={draft.yearsExperience ?? ''}
            disabled={saving}
            onChange={(e) =>
              setDraft({
                ...draft,
                yearsExperience: (e.target.value as ExperienceBand) || null,
              })
            }
            className={inputClass}
          >
            <option value="">Not set</option>
            {EXPERIENCE_OPTIONS.map((band) => (
              <option key={band} value={band}>
                {experienceLabel(band)}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Bio">
          <textarea
            value={draft.bio ?? ''}
            disabled={saving}
            rows={3}
            onChange={(e) => setDraft({ ...draft, bio: e.target.value || null })}
            className={`${inputClass} resize-none`}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Industry">
            <input
              type="text"
              value={draft.industry ?? ''}
              disabled={saving}
              onChange={(e) => setDraft({ ...draft, industry: e.target.value || null })}
              className={inputClass}
            />
          </Field>
          <Field label="Function">
            <input
              type="text"
              value={draft.function ?? ''}
              disabled={saving}
              onChange={(e) => setDraft({ ...draft, function: e.target.value || null })}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Target role">
          <input
            type="text"
            value={draft.targetRole ?? ''}
            disabled={saving}
            onChange={(e) => setDraft({ ...draft, targetRole: e.target.value || null })}
            className={inputClass}
          />
        </Field>

        <Field label="Career goal">
          <textarea
            value={draft.careerAmbition ?? ''}
            disabled={saving}
            rows={2}
            onChange={(e) => setDraft({ ...draft, careerAmbition: e.target.value || null })}
            className={`${inputClass} resize-none`}
          />
        </Field>

        <Field label="Skills">
          <input
            type="text"
            value={skillsText}
            disabled={saving}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="react, typescript, nodejs"
            className={inputClass}
          />
          <p className="mt-1 text-xs text-text-muted">Comma-separated</p>
        </Field>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="rounded-lg bg-accent-cyan px-5 py-2 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save changes'}
          </button>
          <Link
            href="/dashboardprofile"
            className="text-sm text-text-secondary transition-colors hover:text-accent-cyan"
          >
            Open full profile editor →
          </Link>
        </div>
      </section>

      <section className="mt-8 max-w-xl rounded-card border border-accent-red/30 bg-surface p-5">
        <div className="mb-1 flex items-center gap-2">
          <h2 className="text-sm font-semibold text-accent-red">Danger zone</h2>
          {config.NODE_ENV !== 'production' && (
            <span className="rounded bg-yellow-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-yellow-400">
              Dev only
            </span>
          )}
        </div>
        <p className="mb-4 text-xs text-text-muted">
          Resets all your career data — trajectories, profile, preferences, and consents. Your login
          and email are preserved. This cannot be undone.
        </p>

        {resetError && (
          <p className="mb-3 text-xs text-accent-red" role="alert">
            {resetError}
          </p>
        )}

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="rounded-lg border border-accent-red/50 px-4 py-2 text-sm font-medium text-accent-red transition-colors hover:bg-accent-red/10"
          >
            Reset account
          </button>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-medium text-accent-red">
              Are you sure? All career data will be permanently deleted.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleReset()}
                className="rounded-lg bg-accent-red px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {resetting ? 'Resetting…' : 'Yes, reset my account'}
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-white/10 px-4 py-2 text-sm text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
