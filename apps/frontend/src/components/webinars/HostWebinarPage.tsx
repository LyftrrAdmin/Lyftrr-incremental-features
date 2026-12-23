'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  cancelWebinar, createWebinar, fetchHostPermission, generateTeamsLink, getHostWebinar, listRegistrants, publishWebinar, updateWebinar,
  webinarErrorMessage,
  type HostWebinarView, type Registrant, type VideoProvider,
} from '@/lib/webinar-api';
import {
  EmptyState, ErrorBanner, PageShell, PhaseBadge, Pill, ghostBtn, inputCls, panelCls, primaryBtn,
} from './webinar-ui';

const DURATIONS = [30, 45, 60, 90, 120, 180];

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function parseTags(raw: string): string[] {
  return [...new Set(raw.split(/[,\n]/).map((t) => t.replace(/^#/, '').trim().toLowerCase()).filter(Boolean))].slice(0, 5);
}

function isHttps(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && Boolean(u.hostname);
  } catch {
    return false;
  }
}

function csvEscape(v: string): string {
  // Neutralise spreadsheet formulas in names/emails that start with = + - @
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block font-outfit text-sm text-dash-text-body">
      <span className="mb-1.5 block font-medium text-auth-text">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-dash-text-quiet">{hint}</span>}
    </label>
  );
}

export function HostWebinarPage({ id }: { id?: string }) {
  const router = useRouter();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [teamsAvailable, setTeamsAvailable] = useState(false);
  const [lyftrrVideoAvailable, setLyftrrVideoAvailable] = useState(false);
  const [provider, setProvider] = useState<VideoProvider>('external');
  const [w, setW] = useState<HostWebinarView | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [duration, setDuration] = useState(60);
  const [capacity, setCapacity] = useState('');
  const [joinUrl, setJoinUrl] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [allowExternal, setAllowExternal] = useState(true);
  const [recordingUrl, setRecordingUrl] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [registrants, setRegistrants] = useState<Registrant[]>([]);

  const fill = useCallback((v: HostWebinarView) => {
    setW(v);
    setTitle(v.title);
    setDescription(v.description);
    setStartsAt(toLocalInput(v.starts_at));
    setDuration(v.duration_minutes);
    setCapacity(v.capacity === null ? '' : String(v.capacity));
    setJoinUrl(v.join_url ?? '');
    setProvider(v.video_provider);
    setTagsRaw(v.tags.map((t) => t.tag).join(', '));
    setAllowExternal(v.allow_external);
    setRecordingUrl(v.recording_url ?? '');
  }, []);

  useEffect(() => {
    let alive = true;
    fetchHostPermission()
      .then((p) => {
        if (!alive) return;
        setAllowed(p.can_host);
        setTeamsAvailable(Boolean(p.teams_link_available));
        setLyftrrVideoAvailable(Boolean(p.lyftrr_video_available));
        // New webinars default to the built-in room when it is set up; existing ones keep their saved choice.
        if (!id && p.lyftrr_video_available) setProvider('lyftrr');
      })
      .catch(() => alive && setAllowed(false));
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    getHostWebinar(id)
      .then((v) => alive && fill(v))
      .catch((err) => alive && setError(webinarErrorMessage(err, 'Could not load this webinar.')))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id, fill]);

  const loadRegistrants = useCallback(async () => {
    if (!id) return;
    try {
      setRegistrants((await listRegistrants(id)).items);
    } catch {
      /* the page still works without the list */
    }
  }, [id]);

  useEffect(() => {
    if (w?.status === 'published') void loadRegistrants();
  }, [w?.status, loadRegistrants]);

  const locked = w ? w.status === 'cancelled' || w.phase === 'ended' : false;
  const published = w?.status === 'published';

  const problems = useMemo(() => {
    const p: string[] = [];
    if (title.trim().length < 5) p.push('Add a title (at least 5 characters).');
    if (description.trim().length < 20) p.push('Describe the session (at least 20 characters).');
    if (!startsAt) p.push('Pick a start date and time.');
    else if (!locked && new Date(startsAt).getTime() < Date.now() + 15 * 60_000) p.push('Start time must be at least 15 minutes from now.');
    if (capacity && (!/^\d+$/.test(capacity) || Number(capacity) < 1 || Number(capacity) > 5000)) p.push('Capacity must be a whole number between 1 and 5000, or empty for unlimited.');
    if (provider === 'external' && joinUrl && !isHttps(joinUrl.trim())) p.push('The join link must start with https://');
    return p;
  }, [title, description, startsAt, capacity, joinUrl, locked, provider]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setError(webinarErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const payload = () => ({
    title: title.trim(),
    description: description.trim(),
    starts_at: new Date(startsAt).toISOString(),
    duration_minutes: duration,
    allow_external: allowExternal,
    tags: parseTags(tagsRaw),
    video_provider: provider,
  });

  /** Built-in webinars have no external link; drop any half-typed one so it can't leak into invites. */
  const linkForSave = () => (provider === 'external' ? joinUrl.trim() || null : null);

  const createTeamsLink = () => {
    if (title.trim().length < 5) {
      setError('Add a title (at least 5 characters) before generating the Teams link.');
      return Promise.resolve();
    }
    if (!startsAt || new Date(startsAt).getTime() <= Date.now()) {
      setError('Pick a start date and time in the future before generating the Teams link.');
      return Promise.resolve();
    }
    if (joinUrl.trim() && !window.confirm('Replace the current join link with a new Teams meeting?')) return Promise.resolve();
    return run(async () => {
      const r = await generateTeamsLink({ title: title.trim(), starts_at: new Date(startsAt).toISOString(), duration_minutes: duration });
      setJoinUrl(r.join_url);
      setNotice(`Teams meeting created. A calendar invite was sent to ${r.invited_email}. Save the webinar to keep this link.`);
    });
  };

  const save = (e?: FormEvent) => {
    e?.preventDefault();
    if (problems.length > 0) {
      setError(problems[0]!);
      return Promise.resolve();
    }
    return run(async () => {
      if (!w) {
        const created = await createWebinar({
          ...payload(),
          ...(capacity ? { capacity: Number(capacity) } : {}),
          ...(linkForSave() ? { join_url: linkForSave()! } : {}),
        });
        router.replace(`/host-webinar/${created.id}`);
        return;
      }
      await updateWebinar(w.id, {
        ...payload(),
        capacity: capacity ? Number(capacity) : null,
        join_url: linkForSave(),
      });
      fill(await getHostWebinar(w.id));
      setNotice('Saved.');
    });
  };

  const publish = () => {
    if (!w) return Promise.resolve();
    if (problems.length > 0) {
      setError(problems[0]!);
      return Promise.resolve();
    }
    if (provider === 'external' && !joinUrl.trim()) {
      setError('Add the join link (Zoom, Google Meet, etc.) before publishing.');
      return Promise.resolve();
    }
    return run(async () => {
      await updateWebinar(w.id, { ...payload(), capacity: capacity ? Number(capacity) : null, join_url: linkForSave() });
      await publishWebinar(w.id);
      fill(await getHostWebinar(w.id));
      setNotice('Published. Your webinar is live on Lyftrr and ready to share.');
    });
  };

  const saveRecording = () =>
    run(async () => {
      if (!w) return;
      const v = recordingUrl.trim();
      if (v && !isHttps(v)) throw new Error('The recording link must start with https://');
      await updateWebinar(w.id, { recording_url: v || null });
      fill(await getHostWebinar(w.id));
      setNotice('Recording link saved. Registered attendees can now watch it.');
    });

  const cancel = () =>
    run(async () => {
      if (!w) return;
      await cancelWebinar(w.id, cancelReason.trim());
      setCancelOpen(false);
      fill(await getHostWebinar(w.id));
      setNotice('Webinar cancelled. Registered members were notified.');
    });

  const exportCsv = () => {
    const rows = [['Name', 'Email', 'Status', 'Type', 'Attended', 'Registered at', 'Source'], ...registrants.map((r) => [r.name, r.email, r.status, r.is_guest ? 'Guest' : 'Member', r.attended_at ? 'Yes' : 'No', r.registered_at, r.source ?? ''])];
    const csv = rows.map((r) => r.map(csvEscape).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${w?.slug ?? 'webinar'}-registrants.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (allowed === null || loading) {
    return (
      <PageShell>
        <div className={`${panelCls} h-[420px] animate-pulse`} />
      </PageShell>
    );
  }
  if (!allowed) {
    return (
      <PageShell>
        <EmptyState title="Hosting is for verified Lifters" body="Once your Lifter profile is approved you can host free webinars and masterclasses for the Lyftrr community." action={<Link href="/webinars" className={primaryBtn}>Browse webinars</Link>} />
      </PageShell>
    );
  }
  if (id && !w) {
    return (
      <PageShell>
        <ErrorBanner message={error} />
        <EmptyState title="Webinar not found" body="It may belong to another host or no longer exist." action={<Link href="/my-webinars" className={primaryBtn}>My webinars</Link>} />
      </PageShell>
    );
  }

  const attended = registrants.filter((r) => r.attended_at).length;
  const active = registrants.filter((r) => r.status === 'registered');

  return (
    <PageShell>
      <Link href={w ? '/my-webinars' : '/webinars'} className="mb-5 inline-flex items-center gap-1.5 font-outfit text-sm text-dash-text-quiet transition-colors hover:text-white">
        <span aria-hidden>←</span> {w ? 'My webinars' : 'All webinars'}
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">{w ? 'Manage webinar' : 'Host a webinar'}</h1>
        {w && <PhaseBadge phase={w.phase} />}
      </div>

      <div className="mb-5 flex flex-col gap-3">
        <ErrorBanner message={error} />
        {notice && (
          <div role="status" className="rounded-[16px] border-[0.5px] border-dash-success-green/30 bg-dash-success-green/10 px-4 py-3">
            <p className="font-outfit text-sm text-dash-success-green">{notice}</p>
          </div>
        )}
      </div>

      {/* The side column only has content (status, recording, registrations) once the webinar exists;
          a new webinar's form uses the full width, like the webinars list. */}
      <div className={`grid gap-6 lg:items-start ${w ? 'lg:grid-cols-[minmax(0,1fr)_360px]' : ''}`}>
        <form onSubmit={save} className={`${panelCls} flex flex-col gap-5 p-6 sm:p-8`}>
          <Field label="Title">
            <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={locked} maxLength={150} className={inputCls} placeholder="e.g. SQL window functions in one hour" />
          </Field>
          <Field label="What will people learn?" hint={`${description.trim().length}/5000 · plain text. Say who it is for and what they take away.`}>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} disabled={locked} maxLength={5000} rows={7} className={`${inputCls} resize-y`} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Start" hint="Shown to everyone in their own time zone.">
              <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} disabled={locked} className={inputCls} />
            </Field>
            <Field label="Duration">
              <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} disabled={locked} className={inputCls}>
                {DURATIONS.map((d) => (
                  <option key={d} value={d}>{d < 60 ? `${d} minutes` : `${d / 60} hour${d === 60 ? '' : 's'}`}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Capacity (optional)" hint="Leave empty for unlimited seats.">
              <input value={capacity} onChange={(e) => setCapacity(e.target.value.replace(/[^\d]/g, ''))} disabled={locked} inputMode="numeric" className={inputCls} placeholder="e.g. 100" />
            </Field>
            <Field label="Price" hint="Webinars are free for now. Paid sessions are coming.">
              <input value="Free" disabled className={inputCls} readOnly />
            </Field>
          </div>
          {(lyftrrVideoAvailable || provider === 'lyftrr') && (
            <fieldset className="font-outfit text-sm text-dash-text-body">
              <legend className="mb-1.5 block font-medium text-auth-text">Where will it happen?</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {([
                  ['lyftrr', 'On Lyftrr', 'Built-in video room. You present with camera, mic and screen share; attendees watch, chat and raise a hand. Nothing to install.'],
                  ['external', 'Meeting link', 'Use your own Zoom, Google Meet or Microsoft Teams meeting.'],
                ] as const).map(([value, label, body]) => (
                  <label
                    key={value}
                    className={`flex cursor-pointer gap-3 rounded-[14px] border p-4 transition-colors ${
                      provider === value ? 'border-brand-cyan/60 bg-brand-cyan/10' : 'border-white/10 bg-white/[0.03] hover:border-white/20'
                    } ${locked ? 'pointer-events-none opacity-60' : ''}`}
                  >
                    <input
                      type="radio"
                      name="video_provider"
                      value={value}
                      checked={provider === value}
                      onChange={() => setProvider(value)}
                      disabled={locked || (value === 'lyftrr' && !lyftrrVideoAvailable)}
                      className="mt-1 h-4 w-4 accent-brand-cyan"
                    />
                    <span>
                      <span className="block font-medium text-auth-text">{label}</span>
                      <span className="text-xs text-dash-text-quiet">{body}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {provider === 'external' && <Field
            label="Join link"
            hint={teamsAvailable
              ? 'Generate a Microsoft Teams meeting (you get the calendar invite), or paste your own Zoom / Google Meet link. Lyftrr only shows it to registered people, shortly before the start.'
              : 'Your Zoom, Google Meet or other meeting link. Lyftrr only shows it to registered people, shortly before the start.'}
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <input value={joinUrl} onChange={(e) => setJoinUrl(e.target.value)} disabled={locked} maxLength={500} className={`${inputCls} min-w-0 flex-1`} placeholder="https://meet.google.com/abc-defg-hij" />
              {teamsAvailable && !locked && (
                <button type="button" disabled={busy} onClick={() => void createTeamsLink()} className={`${ghostBtn} shrink-0`}>
                  {busy ? 'Working…' : 'Generate Teams link'}
                </button>
              )}
            </div>
          </Field>}
          <Field label="Topics" hint="Up to 5, separated by commas. They help match the webinar to people's skills, e.g. sql, data analysis.">
            <input value={tagsRaw} onChange={(e) => setTagsRaw(e.target.value)} disabled={locked} className={inputCls} placeholder="sql, analytics" />
          </Field>
          <label className="flex items-start gap-3 font-outfit text-sm text-dash-text-body">
            <input type="checkbox" checked={allowExternal} onChange={(e) => setAllowExternal(e.target.checked)} disabled={locked} className="mt-1 h-4 w-4 accent-brand-cyan" />
            <span>
              <span className="block font-medium text-auth-text">Allow people without a Lyftrr account to register</span>
              <span className="text-xs text-dash-text-quiet">They sign up with name and email and get a personal join link. Great for sharing on LinkedIn.</span>
            </span>
          </label>

          {problems.length > 0 && (startsAt || title) && !locked && (
            <ul className="list-disc rounded-[14px] bg-white/5 py-3 pl-8 pr-4 font-outfit text-xs text-dash-text-quiet">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}

          {!locked && (
            <div className="flex flex-wrap gap-3 border-t border-white/10 pt-5">
              <button type="submit" disabled={busy} className={published ? primaryBtn : ghostBtn}>
                {busy ? 'Saving…' : w ? 'Save changes' : 'Save draft'}
              </button>
              {w && !published && (
                <button type="button" disabled={busy} onClick={() => void publish()} className={primaryBtn}>
                  Publish webinar
                </button>
              )}
            </div>
          )}
        </form>

        {w && <aside className="flex flex-col gap-5 lg:sticky lg:top-[97px]">
          {w && (
            <section className={`${panelCls} flex flex-col gap-3 p-5`}>
              <p className="font-outfit text-sm font-semibold text-white">Status</p>
              <div className="flex flex-wrap gap-2">
                <Pill tone="teal">{w.registered_count} registered</Pill>
                {published && <Pill tone="green">{attended} joined</Pill>}
                {w.capacity !== null && <Pill>{w.seats_left} seats left</Pill>}
              </div>
              {published && w.slug && (
                <Link href={`/webinars/${w.slug}`} className={ghostBtn}>View public page</Link>
              )}
              {w.status === 'draft' && <p className="font-outfit text-xs text-dash-text-quiet">Only you can see this draft. Publish it when the join link and time are ready.</p>}
              {published && !locked && (
                cancelOpen ? (
                  <div className="flex flex-col gap-2">
                    <textarea value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={2} maxLength={300} placeholder="Reason shown to registered people" className={`${inputCls} resize-none`} />
                    <div className="flex gap-2">
                      <button type="button" disabled={busy || cancelReason.trim().length < 3} onClick={() => void cancel()} className="inline-flex h-[40px] flex-1 items-center justify-center rounded-[12px] bg-dash-badge-red font-outfit text-sm font-medium text-white disabled:opacity-50">Cancel webinar</button>
                      <button type="button" onClick={() => setCancelOpen(false)} className={`${ghostBtn} !h-[40px] flex-1`}>Keep it</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setCancelOpen(true)} className="self-start font-outfit text-xs text-dash-text-quiet underline-offset-2 hover:text-dash-badge-red hover:underline">Cancel this webinar</button>
                )
              )}
            </section>
          )}

          {w && published && (w.phase === 'ended' || w.phase === 'live') && (
            <section className={`${panelCls} flex flex-col gap-3 p-5`}>
              <p className="font-outfit text-sm font-semibold text-white">Recording</p>
              <input value={recordingUrl} onChange={(e) => setRecordingUrl(e.target.value)} maxLength={500} className={inputCls} placeholder="https://… link to the replay" />
              <button type="button" disabled={busy} onClick={() => void saveRecording()} className={ghostBtn}>Save recording link</button>
              <p className="font-outfit text-xs text-dash-text-quiet">Only people who registered can see it.</p>
            </section>
          )}

          {w && published && (
            <section className={`${panelCls} flex flex-col gap-3 p-5`}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-outfit text-sm font-semibold text-white">Registrations ({active.length})</p>
                <button type="button" onClick={exportCsv} disabled={registrants.length === 0} className="font-outfit text-xs text-brand-cyan hover:underline disabled:opacity-40">Export CSV</button>
              </div>
              {registrants.length === 0 ? (
                <p className="font-outfit text-xs text-dash-text-quiet">No one has registered yet. Share the public page to get your first sign-ups.</p>
              ) : (
                <ul className="max-h-[360px] divide-y divide-white/5 overflow-y-auto">
                  {registrants.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-outfit text-sm text-auth-text">{r.name}</p>
                        <p className="truncate font-outfit text-xs text-dash-text-quiet">{r.email}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {r.status === 'cancelled' ? <Pill tone="gold">Cancelled</Pill> : r.attended_at ? <Pill tone="green">Joined</Pill> : <Pill>Registered</Pill>}
                        {r.is_guest && <Pill>Guest</Pill>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </aside>}
      </div>
    </PageShell>
  );
}
