'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import {
  calendarUrl, getGuestRegistration, getWebinarBySlug, joinWebinar, registerForWebinar, unregisterFromWebinar, webinarErrorMessage,
  WebinarApiError, type WebinarView,
} from '@/lib/webinar-api';
import {
  EmptyState, ErrorBanner, HostLine, PageShell, PhaseBadge, Pill, countdownLabel, formatDuration, formatWhen, ghostBtn, inputCls,
  panelCls, primaryBtn, useNow,
} from './webinar-ui';

const JOIN_GRACE_MS = 30 * 60_000;
const tokenKey = (id: string) => `lyftrr_webinar_guest_${id}`;

function readToken(id: string): string | null {
  try {
    return localStorage.getItem(tokenKey(id));
  } catch {
    return null;
  }
}
function saveToken(id: string, token: string | null) {
  try {
    if (token) localStorage.setItem(tokenKey(id), token);
    else localStorage.removeItem(tokenKey(id));
  } catch {
    /* private mode: the confirmation link still works */
  }
}

export function WebinarDetailPage({ slug }: { slug: string }) {
  const { isLoaded, isSignedIn } = useUser();
  const search = useSearchParams();
  const ref = search.get('ref') ?? undefined;
  const now = useNow(15_000);

  const [w, setW] = useState<WebinarView | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isLoaded) return;
    let alive = true;
    getWebinarBySlug(slug)
      .then((data) => {
        if (!alive) return;
        setW(data);
        // A guest who registered earlier on this device: recover their seat from the saved token.
        const saved = readToken(data.id);
        if (saved && !data.viewer.registered) {
          getGuestRegistration(saved)
            .then((g) => {
              if (!alive) return;
              if (g.registration.status === 'registered') setGuestToken(saved);
              else saveToken(data.id, null);
            })
            .catch(() => saveToken(data.id, null));
        }
      })
      .catch((err) => {
        if (!alive) return;
        if (err instanceof WebinarApiError && err.status === 404) setNotFound(true);
        else setError(webinarErrorMessage(err, 'Could not load this webinar.'));
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [slug, isLoaded, isSignedIn]);

  const reload = useCallback(async () => {
    try {
      setW(await getWebinarBySlug(slug));
    } catch {
      /* keep what we have */
    }
  }, [slug]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setError(webinarErrorMessage(err));
      if (err instanceof WebinarApiError && ['webinar_full', 'webinar_cancelled', 'webinar_ended'].includes(err.code ?? '')) await reload();
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <PageShell>
        <div className={`${panelCls} h-[420px] animate-pulse`} />
      </PageShell>
    );
  }
  if (notFound || !w) {
    return (
      <PageShell>
        <ErrorBanner message={error} />
        <EmptyState title="Webinar not found" body="It may have been cancelled, removed, or the link is wrong." action={<Link href="/webinars" className={primaryBtn}>See all webinars</Link>} />
      </PageShell>
    );
  }

  const isRegistered = w.viewer.registered || guestToken !== null;
  const isHost = w.viewer.is_host;
  const opens = new Date(w.viewer.join_opens_at).getTime();
  const closes = new Date(w.ends_at).getTime() + JOIN_GRACE_MS;
  const inWindow = w.status === 'published' && now >= opens && now <= closes;
  const canJoin = (isRegistered || isHost) && inWindow;
  const active = w.status === 'published' && (w.phase === 'upcoming' || w.phase === 'live');
  const pageUrl = typeof window !== 'undefined' ? `${window.location.origin}/webinars/${slug}` : '';
  const signInHref = `/auth?redirect_url=${encodeURIComponent(`/webinars/${slug}`)}`;

  const onRegister = () =>
    run(async () => {
      const r = await registerForWebinar(w.id, ref ? { ref } : {});
      setW(r.webinar);
      setNotice("You're registered. We'll remind you before it starts.");
    });

  const onGuestRegister = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await registerForWebinar(w.id, { name: name.trim(), email: email.trim(), ...(ref ? { ref } : {}) });
      saveToken(w.id, r.registration.join_token);
      setGuestToken(r.registration.join_token);
      setW(r.webinar);
      setNotice("You're registered. Save this page's link: it is your personal join link.");
    });
  };

  const onLeave = () =>
    run(async () => {
      await unregisterFromWebinar(w.id, guestToken ?? undefined);
      saveToken(w.id, null);
      setGuestToken(null);
      setConfirmLeave(false);
      setNotice('Your registration was cancelled.');
      await reload();
    });

  const onJoin = () =>
    run(async () => {
      const { join_url } = await joinWebinar(w.id, guestToken ?? undefined);
      window.open(join_url, '_blank', 'noopener,noreferrer');
    });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy the link. Copy it from the address bar.');
    }
  };

  return (
    <PageShell>
      <Link href="/webinars" className="mb-5 inline-flex items-center gap-1.5 font-outfit text-sm text-dash-text-quiet transition-colors hover:text-white">
        <span aria-hidden>←</span> All webinars
      </Link>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        {/* main column */}
        <div className="flex flex-col gap-6">
          <section className={`${panelCls} p-6 sm:p-8`}>
            <div className="flex flex-wrap items-center gap-2">
              <PhaseBadge phase={w.phase} />
              <Pill tone="green">{w.is_free ? 'Free' : `₹${(w.price_paise / 100).toLocaleString('en-IN')}`}</Pill>
              {w.hidden && <Pill tone="gold">Hidden by moderators</Pill>}
            </div>
            <h1 className="mt-4 font-outfit text-3xl font-semibold leading-tight text-white sm:text-4xl">{w.title}</h1>
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 font-outfit text-sm text-dash-text-body">
              <span>{formatWhen(w.starts_at)}</span>
              <span className="text-dash-text-quiet">{formatDuration(w.duration_minutes)}</span>
              {w.capacity !== null && <span className="text-dash-text-quiet">{w.seats_left === 0 ? 'Full' : `${w.seats_left} of ${w.capacity} seats left`}</span>}
            </div>
            <div className="mt-6 border-t border-white/10 pt-5">
              <p className="mb-3 font-outfit text-xs font-semibold uppercase tracking-wider text-dash-text-faint">Hosted by</p>
              <HostLine host={w.host} />
            </div>
          </section>

          <section className={`${panelCls} p-6 sm:p-8`}>
            <h2 className="font-outfit text-lg font-semibold text-white">About this session</h2>
            <p className="mt-3 whitespace-pre-wrap break-words font-urbanist text-[15px] leading-relaxed text-dash-text-body">{w.description}</p>
            {w.tags.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {w.tags.map((t) => (
                  <Pill key={t.tag} tone="teal">#{t.tag}</Pill>
                ))}
              </div>
            )}
          </section>

          {w.phase === 'ended' && (
            <section className={`${panelCls} p-6 sm:p-8`}>
              <h2 className="font-outfit text-lg font-semibold text-white">Recording</h2>
              {w.recording_url ? (
                <a href={w.recording_url} target="_blank" rel="noopener noreferrer nofollow" className={`${primaryBtn} mt-4`}>
                  Watch the recording
                </a>
              ) : w.has_recording ? (
                <p className="mt-2 font-outfit text-sm text-dash-text-quiet">The recording is available to people who registered. {isSignedIn ? '' : 'Sign in to check your access.'}</p>
              ) : (
                <p className="mt-2 font-outfit text-sm text-dash-text-quiet">No recording has been shared for this session.</p>
              )}
            </section>
          )}
        </div>

        {/* action column */}
        <aside className={`${panelCls} flex flex-col gap-4 p-6 lg:sticky lg:top-[97px]`}>
          <ErrorBanner message={error} />
          {notice && (
            <div role="status" className="rounded-[16px] border-[0.5px] border-dash-success-green/30 bg-dash-success-green/10 px-4 py-3">
              <p className="font-outfit text-sm text-dash-success-green">{notice}</p>
            </div>
          )}

          {w.phase === 'cancelled' && (
            <div className="rounded-[16px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-4 py-3">
              <p className="font-outfit text-sm font-semibold text-dash-badge-red">This webinar was cancelled</p>
              {w.cancelled_reason && <p className="mt-1 font-outfit text-xs text-dash-text-body">{w.cancelled_reason}</p>}
            </div>
          )}

          {isHost && (
            <>
              <p className="font-outfit text-sm text-dash-text-body">You&apos;re hosting this webinar. {w.registered_count} registered.</p>
              <Link href={`/host-webinar/${w.id}`} className={ghostBtn}>Manage webinar</Link>
            </>
          )}

          {!isHost && active && !isRegistered && (
            <>
              {w.seats_left === 0 ? (
                <p className="rounded-[16px] bg-white/5 px-4 py-3 font-outfit text-sm text-dash-text-body">This webinar is full.</p>
              ) : isSignedIn ? (
                <button type="button" disabled={busy} onClick={() => void onRegister()} className={primaryBtn}>
                  {busy ? 'Registering…' : 'Register for free'}
                </button>
              ) : w.allow_external ? (
                <form onSubmit={onGuestRegister} className="flex flex-col gap-3">
                  <label className="font-outfit text-xs text-dash-text-quiet">
                    Your name
                    <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={100} autoComplete="name" className={`${inputCls} mt-1`} />
                  </label>
                  <label className="font-outfit text-xs text-dash-text-quiet">
                    Email
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={200} autoComplete="email" className={`${inputCls} mt-1`} />
                  </label>
                  <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Registering…' : 'Register for free'}</button>
                  <p className="text-center font-outfit text-xs text-dash-text-quiet">
                    Have a Lyftrr account? <Link href={signInHref} className="text-brand-cyan hover:underline">Sign in</Link> to get reminders.
                  </p>
                </form>
              ) : (
                <>
                  <p className="font-outfit text-sm text-dash-text-body">The host only allows Lyftrr members to register.</p>
                  <Link href={signInHref} className={primaryBtn}>Sign in to register</Link>
                </>
              )}
            </>
          )}

          {!isHost && active && isRegistered && (
            <>
              <div className="flex items-center gap-2 font-outfit text-sm font-semibold text-dash-success-green">
                <span aria-hidden>✓</span> You&apos;re registered
              </div>
              {guestToken && (
                <p className="rounded-[12px] bg-white/5 px-3 py-2 font-outfit text-xs text-dash-text-quiet">
                  Your personal join page:{' '}
                  <Link href={`/webinars/join/${guestToken}`} className="break-all text-brand-cyan hover:underline">/webinars/join/{guestToken.slice(0, 8)}…</Link>. Bookmark it.
                </p>
              )}
            </>
          )}

          {(isRegistered || isHost) && active && (
            <>
              <button type="button" disabled={busy || !canJoin} onClick={() => void onJoin()} className={primaryBtn}>
                {canJoin ? (busy ? 'Opening…' : 'Join webinar') : `Join opens in ${countdownLabel(w.viewer.join_opens_at, now)}`}
              </button>
              {!canJoin && <p className="-mt-2 text-center font-outfit text-xs text-dash-text-quiet">The join link unlocks {new Date(opens).toLocaleString('en-IN', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}.</p>}
            </>
          )}

          {w.slug && active && (
            <a href={calendarUrl(w.slug)} className={ghostBtn}>
              Add to calendar
            </a>
          )}

          {!isHost && active && isRegistered && (
            confirmLeave ? (
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => void onLeave()} className="inline-flex h-[40px] flex-1 items-center justify-center rounded-[12px] bg-dash-badge-red font-outfit text-sm font-medium text-white disabled:opacity-50">
                  Yes, cancel
                </button>
                <button type="button" onClick={() => setConfirmLeave(false)} className={`${ghostBtn} !h-[40px] flex-1`}>Keep seat</button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmLeave(true)} className="font-outfit text-xs text-dash-text-quiet underline-offset-2 hover:text-white hover:underline">
                Cancel my registration
              </button>
            )
          )}

          <div className="mt-1 border-t border-white/10 pt-4">
            <p className="mb-2 font-outfit text-xs font-semibold uppercase tracking-wider text-dash-text-faint">Share</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => void copyLink()} className={`${ghostBtn} !h-[38px] flex-1 !px-3 !text-xs`}>{copied ? 'Copied ✓' : 'Copy link'}</button>
              <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(pageUrl)}`} target="_blank" rel="noopener noreferrer" className={`${ghostBtn} !h-[38px] flex-1 !px-3 !text-xs`}>LinkedIn</a>
              <a href={`https://wa.me/?text=${encodeURIComponent(`${w.title} ${pageUrl}`)}`} target="_blank" rel="noopener noreferrer" className={`${ghostBtn} !h-[38px] flex-1 !px-3 !text-xs`}>WhatsApp</a>
            </div>
          </div>
        </aside>
      </div>
    </PageShell>
  );
}
