'use client';

import { useCallback, useEffect, useState } from 'react';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import { useUser } from '@/lib/clerk-react';
import { getPostAuthRedirectForUser } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import { SKILLS } from '@lyftrr/constants';
import {
  fetchLifterMe,
  updateLifterOffering,
  type LifterMe,
  type LifterOffering,
} from '@/lib/lifter-me';
import { patchUserProfile } from '@/lib/user-profile';
import {
  fetchMyAvailability,
  saveMyAvailability,
  AvailabilityConflictApiError,
  type AvailabilityWindowInput,
  type AvailabilityExceptionInput,
} from '@/lib/availability';
import {
  fetchLegacyTrajectory,
  updateLegacyImpactGoal,
  legacyOverallProgress,
  type LegacyTrajectoryResponse,
} from '@/lib/legacy-trajectory';
import {
  fetchUserSettings,
  patchUserSettings,
  NOTIFICATION_LABELS,
  CHANNEL_LABELS,
  type UserSettings,
  type NotificationCategory,
  type ChannelPrefs,
} from '@/lib/user-settings';

const NOTIFICATION_CATEGORIES: NotificationCategory[] = [
  'sessionReminders', 'trajectoryUpdates', 'communityActivity', 'systemAlerts',
];
const CHANNELS: (keyof ChannelPrefs)[] = ['push', 'inApp', 'email'];
const DAYS_OF_WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
const DAY_LABEL: Record<(typeof DAYS_OF_WEEK)[number], string> = {
  monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday',
  friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday',
};

const CARD_CLASS = 'rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8';
const SECTION_TITLE_CLASS = 'font-outfit text-lg font-semibold text-auth-text';
const INPUT_CLASS = 'w-full rounded-[10px] border-[0.5px] border-dash-card-border bg-dash-panel-bg px-3 py-2 font-urbanist text-sm text-dash-text-body outline-none focus:border-brand-cyan';
const SAVE_BTN_CLASS = 'brand-gradient-bg rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50';

function SaveStatus({ state }: { state: 'idle' | 'saving' | 'saved' | 'error'; error?: string }) {
  if (state === 'saving') return <span className="font-urbanist text-xs text-dash-text-quiet">Saving…</span>;
  if (state === 'saved') return <span className="font-urbanist text-xs text-dash-success-green">Saved</span>;
  return null;
}

// ─── Bio & Expertise ───────────────────────────────────────────────────────────

function BioExpertiseSection({ data, onSaved }: { data: LifterMe; onSaved: (patch: Partial<LifterMe>) => void }) {
  const [bio, setBio] = useState(data.bio ?? '');
  const [expertise, setExpertise] = useState<string[]>(data.expertise_areas);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const toggleExpertise = (key: string) => {
    setExpertise((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= 5) return prev;
      return [...prev, key];
    });
  };

  async function save() {
    if (expertise.length < 2) {
      setStatus('error');
      setError('Select at least 2 areas of expertise.');
      return;
    }
    setStatus('saving');
    setError(null);
    try {
      await patchUserProfile({ bio: bio.trim() || null, expertiseAreas: expertise });
      onSaved({ bio: bio.trim() || null, expertise_areas: expertise });
      setStatus('saved');
    } catch {
      setStatus('error');
      setError('Could not save. Try again.');
    }
  }

  return (
    <section className={CARD_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>Bio & Expertise</h2>
      <label className="mt-4 block font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">Bio</label>
      <textarea
        value={bio}
        onChange={(e) => setBio(e.target.value)}
        maxLength={500}
        rows={4}
        className={`${INPUT_CLASS} mt-1.5`}
        placeholder="Tell Risers about your experience and how you help them."
      />
      <label className="mt-4 block font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
        Expertise areas ({expertise.length}/5, min 2)
      </label>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {Object.entries(SKILLS as Record<string, { label: string }>).map(([key, meta]) => {
          const selected = expertise.includes(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggleExpertise(key)}
              className={`rounded-full border px-3 py-1.5 font-outfit text-xs transition-colors ${
                selected
                  ? 'border-transparent bg-dash-match-badge-bg text-dash-skill-cyan'
                  : 'border-dash-card-border text-dash-text-quiet hover:text-dash-text-body'
              }`}
            >
              {meta.label}
            </button>
          );
        })}
      </div>
      {error && <p className="mt-2 font-urbanist text-xs text-dash-badge-red">{error}</p>}
      <div className="mt-4 flex items-center gap-3">
        <button type="button" onClick={() => void save()} disabled={status === 'saving'} className={SAVE_BTN_CLASS}>
          {status === 'saving' ? 'Saving…' : 'Save'}
        </button>
        <SaveStatus state={status} />
      </div>
    </section>
  );
}

// ─── Credentials (read-only) ───────────────────────────────────────────────────

function CredentialsSection({ data }: { data: LifterMe }) {
  const badgeClass =
    data.verification.status === 'approved'
      ? 'bg-dash-success-green/15 text-dash-success-green border-dash-success-green/30'
      : data.verification.status === 'rejected'
        ? 'bg-dash-badge-red/15 text-dash-badge-red border-dash-badge-red/30'
        : 'bg-dash-badge-gold/15 text-dash-badge-gold border-dash-badge-gold/30';

  return (
    <section className={CARD_CLASS}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className={SECTION_TITLE_CLASS}>Credentials</h2>
        <span className={`shrink-0 rounded border px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${badgeClass}`}>
          {data.verification.status === 'approved' ? 'Verified' : data.verification.status}
        </span>
      </div>
      <p className="mt-1 font-urbanist text-xs text-dash-text-quiet">
        Read-only — sourced from your verification review. Contact support to update these.
      </p>
      <dl className="mt-4 flex flex-col gap-2.5 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3.5">
        <div>
          <dt className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">Role</dt>
          <dd className="mt-0.5 font-urbanist text-sm text-dash-text-body">
            {[data.current_role, data.current_company].filter(Boolean).join(' · ') || '—'}
          </dd>
        </div>
        <div>
          <dt className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">Years of experience</dt>
          <dd className="mt-0.5 font-urbanist text-sm text-dash-text-body">{data.years_experience ?? '—'}</dd>
        </div>
        <div>
          <dt className="font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">Certifications</dt>
          <dd className="mt-0.5 font-urbanist text-sm text-dash-text-body">
            {data.certifications.length ? data.certifications.map((c) => c.name).join(', ') : 'None on file'}
          </dd>
        </div>
      </dl>
    </section>
  );
}

// ─── Session Value & Format ────────────────────────────────────────────────────

function OfferingRow({ offering }: { offering: LifterOffering }) {
  const [price, setPrice] = useState(String(offering.price_inr));
  const [format, setFormat] = useState(offering.delivery_format);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const priceNum = Number(price);
    if (!Number.isInteger(priceNum) || priceNum < 500 || priceNum > 10_000) {
      setStatus('error');
      setError('Session value must be between ₹500 and ₹10,000.');
      return;
    }
    setStatus('saving');
    setError(null);
    try {
      await updateLifterOffering(offering.id, { price_inr: priceNum, delivery_format: format });
      setStatus('saved');
    } catch {
      setStatus('error');
      setError('Could not save. Try again.');
    }
  }

  return (
    <div className="rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-outfit text-[16px] font-semibold text-auth-text">{offering.title}</p>
        <span className="font-outfit text-[10px] font-bold uppercase tracking-wide text-dash-text-quiet">
          {offering.approval_status}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div>
          <label className="block font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
            Session value (₹)
          </label>
          <input
            type="number"
            min={500}
            max={10_000}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className={`${INPUT_CLASS} mt-1 w-32`}
          />
        </div>
        <div>
          <label className="block font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">Format</label>
          {/* Video is the only delivery format the backend implements — every
              accepted session gets a 100ms room regardless of delivery_format. */}
          <select value={format} onChange={(e) => setFormat(e.target.value)} className={`${INPUT_CLASS} mt-1 w-40`}>
            <option value="video_call">Video call</option>
          </select>
        </div>
        <button type="button" onClick={() => void save()} disabled={status === 'saving'} className={SAVE_BTN_CLASS}>
          {status === 'saving' ? 'Saving…' : 'Save'}
        </button>
        <SaveStatus state={status} />
      </div>
      {error && <p className="mt-2 font-urbanist text-xs text-dash-badge-red">{error}</p>}
      {status === 'saved' && (
        <p className="mt-2 font-urbanist text-xs text-dash-badge-gold">
          Change submitted for admin re-review — this offering is temporarily hidden from Risers until approved.
        </p>
      )}
    </div>
  );
}

function SessionValueFormatSection({ offerings }: { offerings: LifterOffering[] }) {
  return (
    <section className={CARD_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>Session Value & Format</h2>
      <div className="mt-4 flex flex-col gap-3">
        {offerings.length === 0 ? (
          <p className="font-urbanist text-sm text-dash-text-quiet">No session offerings yet.</p>
        ) : (
          offerings.map((o) => <OfferingRow key={o.id} offering={o} />)
        )}
      </div>
    </section>
  );
}

// ─── Availability Calendar ──────────────────────────────────────────────────────

function AvailabilitySection({ lifterId }: { lifterId: string }) {
  const [windows, setWindows] = useState<AvailabilityWindowInput[]>([]);
  const [exceptions, setExceptions] = useState<AvailabilityExceptionInput[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [newBlackoutDate, setNewBlackoutDate] = useState('');

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      try {
        const result = await fetchMyAvailability(lifterId, {}, ac.signal);
        if (ac.signal.aborted) return;
        setWindows(result.windows.map((w) => ({ day_of_week: w.day_of_week, start_time: w.start_time, end_time: w.end_time })));
        setExceptions(result.exceptions.map((e) => ({ date: e.date, type: e.type, start_time: e.start_time, end_time: e.end_time })));
      } catch {
        // Non-fatal — the section renders empty and the Lifter can still set new availability.
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [lifterId]);

  function windowForDay(day: (typeof DAYS_OF_WEEK)[number]) {
    return windows.find((w) => w.day_of_week === day);
  }

  function toggleDay(day: (typeof DAYS_OF_WEEK)[number]) {
    setWindows((prev) => {
      if (prev.some((w) => w.day_of_week === day)) return prev.filter((w) => w.day_of_week !== day);
      return [...prev, { day_of_week: day, start_time: '09:00', end_time: '17:00' }];
    });
  }

  function updateDayTime(day: (typeof DAYS_OF_WEEK)[number], field: 'start_time' | 'end_time', value: string) {
    setWindows((prev) => prev.map((w) => (w.day_of_week === day ? { ...w, [field]: value } : w)));
  }

  function addBlackoutDate() {
    if (!newBlackoutDate) return;
    setExceptions((prev) => [...prev, { date: newBlackoutDate, type: 'blackout' }]);
    setNewBlackoutDate('');
  }

  function removeException(date: string) {
    setExceptions((prev) => prev.filter((e) => e.date !== date));
  }

  async function save() {
    setStatus('saving');
    setError(null);
    try {
      await saveMyAvailability(lifterId, { windows, exceptions });
      setStatus('saved');
    } catch (err) {
      setStatus('error');
      if (err instanceof AvailabilityConflictApiError) {
        const list = err.conflicts.map((c) => `${c.topic} (${new Date(c.scheduled_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })})`).join(', ');
        setError(`This would leave confirmed session(s) with no matching availability: ${list}. Adjust your windows or reschedule those sessions first.`);
      } else {
        setError('Could not save. Try again.');
      }
    }
  }

  return (
    <section className={CARD_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>Availability Calendar</h2>
      {loading ? (
        <p className="mt-4 font-urbanist text-sm text-dash-text-quiet">Loading…</p>
      ) : (
        <>
          <div className="mt-4 flex flex-col gap-2">
            {DAYS_OF_WEEK.map((day) => {
              const w = windowForDay(day);
              return (
                <div key={day} className="flex flex-wrap items-center gap-3 rounded-[12px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-3 py-2.5">
                  <label className="flex w-32 shrink-0 items-center gap-2 font-outfit text-sm text-dash-text-body">
                    <input type="checkbox" checked={!!w} onChange={() => toggleDay(day)} />
                    {DAY_LABEL[day]}
                  </label>
                  {w && (
                    <>
                      <input
                        type="time"
                        value={w.start_time}
                        onChange={(e) => updateDayTime(day, 'start_time', e.target.value)}
                        className={`${INPUT_CLASS} w-28`}
                      />
                      <span className="font-urbanist text-xs text-dash-text-quiet">to</span>
                      <input
                        type="time"
                        value={w.end_time}
                        onChange={(e) => updateDayTime(day, 'end_time', e.target.value)}
                        className={`${INPUT_CLASS} w-28`}
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <h3 className="mt-6 font-outfit text-sm font-semibold text-dash-text-body">Date overrides (block out a specific date)</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input type="date" value={newBlackoutDate} onChange={(e) => setNewBlackoutDate(e.target.value)} className={`${INPUT_CLASS} w-44`} />
            <button type="button" onClick={addBlackoutDate} className="rounded-[10px] border-[0.5px] border-dash-card-border px-3 py-2 font-outfit text-sm text-dash-text-body hover:bg-white/5">
              Add block-out
            </button>
          </div>
          {exceptions.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5">
              {exceptions.map((e) => (
                <li key={e.date} className="flex items-center justify-between rounded-[10px] bg-dash-panel-bg px-3 py-1.5 font-urbanist text-sm text-dash-text-body">
                  <span>{e.date} — {e.type === 'blackout' ? 'Blocked out' : 'Extra availability'}</span>
                  <button type="button" onClick={() => removeException(e.date)} className="font-outfit text-xs text-dash-badge-red hover:underline">
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          {error && <p className="mt-3 font-urbanist text-xs text-dash-badge-red">{error}</p>}
          <div className="mt-4 flex items-center gap-3">
            <button type="button" onClick={() => void save()} disabled={status === 'saving'} className={SAVE_BTN_CLASS}>
              {status === 'saving' ? 'Saving…' : 'Save'}
            </button>
            <SaveStatus state={status} />
          </div>
        </>
      )}
    </section>
  );
}

// ─── Legacy Trajectory ──────────────────────────────────────────────────────────

function LegacyTrajectorySection() {
  const [data, setData] = useState<LegacyTrajectoryResponse | null>(null);
  const [goal, setGoal] = useState('');
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      try {
        const result = await fetchLegacyTrajectory(ac.signal);
        if (ac.signal.aborted) return;
        setData(result);
        setGoal(result.trajectory?.impactGoal ?? '');
      } catch {
        // Non-fatal — the section shows the not-yet-generated state below.
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, []);

  async function save() {
    setStatus('saving');
    setError(null);
    try {
      const result = await updateLegacyImpactGoal(goal.trim());
      setData(result);
      setStatus('saved');
    } catch (err) {
      setStatus('error');
      setError(
        err instanceof Error && err.message === 'legacy_trajectory_not_found'
          ? 'Your Legacy Trajectory hasn’t been generated yet — complete your first session to unlock it.'
          : 'Could not save. Try again.',
      );
    }
  }

  const progress = legacyOverallProgress(data?.trajectory ?? null);

  return (
    <section className={CARD_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>Legacy Trajectory</h2>
      {loading ? (
        <p className="mt-4 font-urbanist text-sm text-dash-text-quiet">Loading…</p>
      ) : !data?.trajectory ? (
        <p className="mt-4 font-urbanist text-sm text-dash-text-quiet">
          Your Legacy Trajectory hasn&apos;t been generated yet — it&apos;s created after your first completed session.
        </p>
      ) : (
        <>
          <div className="mt-4 flex items-center gap-4">
            <div className="h-[7px] flex-1 overflow-hidden rounded-full bg-dash-track-bg">
              <div className="h-full rounded-full bg-dash-skill-cyan" style={{ width: `${progress}%` }} />
            </div>
            <span className="brand-gradient-text w-12 shrink-0 font-outfit text-[16px]">{progress}%</span>
          </div>
          <label className="mt-4 block font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
            Your personal impact goal
          </label>
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            maxLength={500}
            rows={3}
            className={`${INPUT_CLASS} mt-1.5`}
          />
          {error && <p className="mt-2 font-urbanist text-xs text-dash-badge-red">{error}</p>}
          <div className="mt-4 flex items-center gap-3">
            <button type="button" onClick={() => void save()} disabled={status === 'saving'} className={SAVE_BTN_CLASS}>
              {status === 'saving' ? 'Saving…' : 'Save'}
            </button>
            <SaveStatus state={status} />
          </div>
        </>
      )}
    </section>
  );
}

// ─── Notification Preferences ───────────────────────────────────────────────────

function NotificationPreferencesSection() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      try {
        const result = await fetchUserSettings(ac.signal);
        if (!ac.signal.aborted) setSettings(result);
      } catch {
        // Non-fatal — the section just stays empty.
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, []);

  async function toggle(category: NotificationCategory, channel: keyof ChannelPrefs) {
    if (!settings) return;
    const nextValue = !settings.notificationPrefs[category][channel];
    // Optimistic update — persists per-channel immediately, matching the AC that
    // toggles persist independently rather than needing a separate Save action.
    setSettings((prev) =>
      prev
        ? { ...prev, notificationPrefs: { ...prev.notificationPrefs, [category]: { ...prev.notificationPrefs[category], [channel]: nextValue } } }
        : prev,
    );
    setStatus('saving');
    try {
      const updated = await patchUserSettings({ notificationPrefs: { [category]: { [channel]: nextValue } } });
      setSettings(updated);
      setStatus('saved');
    } catch {
      setStatus('error');
      // Revert on failure.
      setSettings((prev) =>
        prev
          ? { ...prev, notificationPrefs: { ...prev.notificationPrefs, [category]: { ...prev.notificationPrefs[category], [channel]: !nextValue } } }
          : prev,
      );
    }
  }

  return (
    <section className={CARD_CLASS}>
      <h2 className={SECTION_TITLE_CLASS}>Notification Preferences</h2>
      {loading || !settings ? (
        <p className="mt-4 font-urbanist text-sm text-dash-text-quiet">Loading…</p>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          <div className="grid grid-cols-[1fr_repeat(3,4.5rem)] items-center gap-2 font-outfit text-xs font-semibold uppercase tracking-wide text-dash-text-quiet">
            <span />
            {CHANNELS.map((c) => (
              <span key={c} className="text-center">{CHANNEL_LABELS[c]}</span>
            ))}
          </div>
          {NOTIFICATION_CATEGORIES.map((category) => (
            <div key={category} className="grid grid-cols-[1fr_repeat(3,4.5rem)] items-center gap-2 rounded-[12px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-3 py-2.5">
              <span className="font-urbanist text-sm text-dash-text-body">{NOTIFICATION_LABELS[category]}</span>
              {CHANNELS.map((channel) => (
                <span key={channel} className="flex justify-center">
                  <input
                    type="checkbox"
                    checked={settings.notificationPrefs[category][channel]}
                    onChange={() => void toggle(category, channel)}
                  />
                </span>
              ))}
            </div>
          ))}
          <SaveStatus state={status} />
        </div>
      )}
    </section>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function LifterProfileSettingsPage() {
  const { user } = useUser();
  const [data, setData] = useState<LifterMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const me = await fetchLifterMe(signal);
      if (signal?.aborted) return;
      setData(me);
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'unknown_error');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    void load(ac.signal);
    return () => ac.abort();
  }, [load]);

  useRedirectAwayIfWrongRole(error === 'lifter_only', getPostAuthRedirectForUser(user));

  return (
    <>
      <LifterTopBar />
      <main className="mx-auto max-w-[800px] px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="mb-6 font-outfit text-2xl font-semibold text-white lg:text-[30px]">Lifter Profile & Settings</h1>

        {loading ? (
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        ) : error && error !== 'lifter_only' ? (
          <div className={CARD_CLASS + ' text-center'}>
            <p className="font-outfit text-sm text-dash-text-quiet">Could not load your profile. Please try again.</p>
          </div>
        ) : data ? (
          <div className="flex flex-col gap-6">
            <BioExpertiseSection data={data} onSaved={(patch) => setData((prev) => (prev ? { ...prev, ...patch } : prev))} />
            <CredentialsSection data={data} />
            <SessionValueFormatSection offerings={data.service_offerings} />
            <AvailabilitySection lifterId={data.user_id} />
            <LegacyTrajectorySection />
            <NotificationPreferencesSection />
          </div>
        ) : null}
      </main>
    </>
  );
}
