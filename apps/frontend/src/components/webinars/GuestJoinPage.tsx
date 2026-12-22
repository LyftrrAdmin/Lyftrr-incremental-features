'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  calendarUrl, getGuestRegistration, joinWebinar, unregisterFromWebinar, webinarErrorMessage, type GuestRegistrationView,
} from '@/lib/webinar-api';
import {
  EmptyState, ErrorBanner, HostLine, PageShell, PhaseBadge, countdownLabel, formatDuration, formatWhen, ghostBtn, panelCls, primaryBtn, useNow,
} from './webinar-ui';

const JOIN_GRACE_MS = 30 * 60_000;

/** The personal page behind a guest's confirmation link: shows their seat and opens the join link at the right time. */
export function GuestJoinPage({ token }: { token: string }) {
  const now = useNow(15_000);
  const [data, setData] = useState<GuestRegistrationView | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    let alive = true;
    getGuestRegistration(token)
      .then((d) => alive && setData(d))
      .catch(() => alive && setMissing(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [token]);

  if (loading) {
    return (
      <PageShell>
        <div className={`${panelCls} h-[320px] animate-pulse`} />
      </PageShell>
    );
  }
  if (missing || !data) {
    return (
      <PageShell>
        <EmptyState title="We could not find this registration" body="The link may be incomplete. Open the link from your confirmation exactly as it was shared." action={<Link href="/webinars" className={primaryBtn}>Browse webinars</Link>} />
      </PageShell>
    );
  }

  const { webinar: w, registration: reg } = data;
  const registered = reg.status === 'registered';
  const opens = new Date(w.viewer.join_opens_at).getTime();
  const closes = new Date(w.ends_at).getTime() + JOIN_GRACE_MS;
  const canJoin = registered && w.status === 'published' && now >= opens && now <= closes;
  const active = w.status === 'published' && (w.phase === 'upcoming' || w.phase === 'live');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(webinarErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageShell>
      <div className="mx-auto max-w-[640px]">
        <section className={`${panelCls} flex flex-col gap-5 p-6 sm:p-8`}>
          <div className="flex flex-wrap items-center gap-2">
            <PhaseBadge phase={w.phase} />
            <span className={`font-outfit text-sm font-semibold ${registered ? 'text-dash-success-green' : 'text-dash-text-quiet'}`}>
              {registered ? `✓ ${reg.name}, you're registered` : 'Registration cancelled'}
            </span>
          </div>
          <h1 className="font-outfit text-2xl font-semibold leading-tight text-white sm:text-3xl">{w.title}</h1>
          <p className="font-outfit text-sm text-dash-text-body">
            {formatWhen(w.starts_at)} · {formatDuration(w.duration_minutes)}
          </p>
          <HostLine host={w.host} />
          <ErrorBanner message={error} />

          {registered && active && (
            <>
              <button
                type="button"
                disabled={busy || !canJoin}
                onClick={() => void run(async () => { const r = await joinWebinar(w.id, token); window.open(r.join_url, '_blank', 'noopener,noreferrer'); })}
                className={primaryBtn}
              >
                {canJoin ? (busy ? 'Opening…' : 'Join webinar') : `Join opens in ${countdownLabel(w.viewer.join_opens_at, now)}`}
              </button>
              {w.slug && <a href={calendarUrl(w.slug)} className={ghostBtn}>Add to calendar</a>}
              {confirmLeave ? (
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => void run(async () => { await unregisterFromWebinar(w.id, token); setConfirmLeave(false); setData(await getGuestRegistration(token)); })} className="inline-flex h-[40px] flex-1 items-center justify-center rounded-[12px] bg-dash-badge-red font-outfit text-sm font-medium text-white disabled:opacity-50">Yes, cancel</button>
                  <button type="button" onClick={() => setConfirmLeave(false)} className={`${ghostBtn} !h-[40px] flex-1`}>Keep seat</button>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmLeave(true)} className="self-start font-outfit text-xs text-dash-text-quiet underline-offset-2 hover:text-white hover:underline">Cancel my registration</button>
              )}
            </>
          )}

          {registered && w.phase === 'ended' && w.recording_url && (
            <a href={w.recording_url} target="_blank" rel="noopener noreferrer nofollow" className={primaryBtn}>Watch the recording</a>
          )}
          {w.phase === 'cancelled' && <p className="font-outfit text-sm text-dash-badge-red">This webinar was cancelled{w.cancelled_reason ? `: ${w.cancelled_reason}` : '.'}</p>}

          {w.slug && <Link href={`/webinars/${w.slug}`} className="font-outfit text-sm text-brand-cyan hover:underline">View the webinar page</Link>}
        </section>
        <p className="mt-4 text-center font-outfit text-xs text-dash-text-quiet">
          New to Lyftrr? <Link href="/auth/register" className="text-brand-cyan hover:underline">Create a free account</Link> to get reminders and meet Lifters.
        </p>
      </div>
    </PageShell>
  );
}
