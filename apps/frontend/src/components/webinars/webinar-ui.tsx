'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useUser } from '@/lib/clerk-react';
import { Avatar } from '@/components/ui/Avatar';
import { FeedsTopBar } from '@/components/feeds/FeedsTopBar';
import { humanizeTag } from '@/lib/connect';
import type { WebinarPhase, WebinarView } from '@/lib/webinar-api';

// ── time helpers (always shown in the viewer's own time zone) ─────────────

const dateFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short' });

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  return `${dateFmt.format(d)} · ${timeFmt.format(d)}`;
}

export function formatDuration(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

export function dateParts(iso: string): { month: string; day: string } {
  const d = new Date(iso);
  return { month: d.toLocaleString('en-IN', { month: 'short' }).toUpperCase(), day: String(d.getDate()) };
}

/** Re-renders every `ms` so countdowns and "live now" states stay fresh without a page reload. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function countdownLabel(targetIso: string, now: number): string {
  const diff = new Date(targetIso).getTime() - now;
  if (diff <= 0) return 'now';
  const mins = Math.ceil(diff / 60_000);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs} hr ${mins % 60} min`;
  return `${Math.floor(hrs / 24)} days`;
}

// ── small pieces ──────────────────────────────────────────────────────────

const PHASE_STYLE: Record<WebinarPhase, { label: string; cls: string }> = {
  upcoming: { label: 'Upcoming', cls: 'border-brand-cyan/40 bg-brand-cyan/10 text-brand-cyan' },
  live: { label: 'Live now', cls: 'border-dash-badge-red/40 bg-dash-badge-red/15 text-dash-badge-red' },
  ended: { label: 'Ended', cls: 'border-white/10 bg-white/5 text-dash-text-quiet' },
  cancelled: { label: 'Cancelled', cls: 'border-dash-badge-red/30 bg-dash-badge-red/10 text-dash-badge-red' },
  draft: { label: 'Draft', cls: 'border-dash-badge-gold/30 bg-dash-badge-gold/10 text-dash-badge-gold' },
};

export function PhaseBadge({ phase }: { phase: WebinarPhase }) {
  const s = PHASE_STYLE[phase];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-outfit text-[11px] font-semibold ${s.cls}`}>
      {phase === 'live' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-dash-badge-red" />}
      {s.label}
    </span>
  );
}

export function Pill({ children, tone = 'grey' }: { children: ReactNode; tone?: 'grey' | 'green' | 'teal' | 'gold' }) {
  const cls = {
    grey: 'border-white/10 bg-white/5 text-dash-text-quiet',
    green: 'border-dash-success-green/30 bg-dash-success-green/10 text-dash-success-green',
    teal: 'border-brand-cyan/30 bg-brand-cyan/10 text-brand-cyan',
    gold: 'border-dash-badge-gold/30 bg-dash-badge-gold/10 text-dash-badge-gold',
  }[tone];
  return <span className={`inline-flex max-w-full items-center rounded-full border px-2.5 py-0.5 font-outfit text-[11px] font-medium [overflow-wrap:anywhere] ${cls}`}>{children}</span>;
}

export const panelCls =
  'rounded-[24px] border border-white/[0.08] bg-dash-panel-bg/85 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] backdrop-blur-sm';
export const primaryBtn =
  'inline-flex h-[44px] items-center justify-center rounded-[12px] bg-auth-btn px-5 font-outfit text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50';
export const ghostBtn =
  'inline-flex h-[44px] items-center justify-center rounded-[12px] border border-dash-input-border px-5 font-outfit text-sm font-medium text-dash-text-body transition-colors hover:border-brand-cyan disabled:cursor-not-allowed disabled:opacity-50';
export const inputCls =
  'w-full rounded-[12px] border border-dash-input-border bg-dash-input-bg px-4 py-3 font-outfit text-sm text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder disabled:opacity-60';

export function HostLine({ host, size = 'md' }: { host: WebinarView['host']; size?: 'sm' | 'md' }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar name={host.name} src={host.avatar_url ?? undefined} size={size} className="shrink-0 ring-1 ring-accent-cyan/60" />
      <div className="min-w-0">
        <p className="truncate font-outfit text-sm font-medium text-auth-text">{host.name}</p>
        {host.headline && <p className="truncate font-outfit text-xs text-dash-text-quiet">{host.headline}</p>}
      </div>
    </div>
  );
}

// ── cards ─────────────────────────────────────────────────────────────────

/** Label over value, used for the fact row at the foot of a card. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-outfit text-[11px] text-dash-text-quiet">{label}</dt>
      <dd className="truncate font-outfit text-sm font-medium text-auth-text">{value}</dd>
    </div>
  );
}

const MAX_HOST_SKILLS = 4;

/** One webinar in a list: the session, then who is hosting it. The whole card is a link. */
export function WebinarCard({ w, hostView = false }: { w: WebinarView; hostView?: boolean }) {
  const { month, day } = dateParts(w.starts_at);
  const href = hostView ? `/host-webinar/${w.id}` : `/webinars/${w.slug}`;
  const full = w.seats_left === 0;
  const { host } = w;
  const background = [
    host.experience ? `${host.experience} yrs experience` : null,
    host.industry ? humanizeTag(host.industry) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const skills = host.skills ?? [];
  const missing = w.viewer.is_host
    ? [!host.experience && 'experience', !host.bio && 'summary'].filter(Boolean).join(' and ')
    : '';
  return (
    <Link href={href} className={`${panelCls} group flex h-full min-w-0 flex-col p-5 transition-colors hover:border-brand-cyan/40`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-[72px] w-[64px] shrink-0 flex-col items-center justify-center rounded-[16px] bg-dash-icon-bg/60 ring-1 ring-white/10">
          <span className="brand-gradient-text font-outfit text-[11px] font-semibold tracking-wider">{month}</span>
          <span className="font-outfit text-[26px] font-semibold leading-none text-white">{day}</span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <PhaseBadge phase={w.phase} />
          {w.viewer.registered && <Pill tone="green">Registered</Pill>}
          {w.viewer.is_host && !hostView && <Pill tone="teal">You&apos;re hosting</Pill>}
          {w.phase === 'upcoming' && full && !w.viewer.registered && <Pill tone="gold">Full</Pill>}
        </div>
      </div>

      <h3 className="mt-4 line-clamp-2 break-words font-outfit text-[17px] font-semibold leading-snug text-white group-hover:text-brand-cyan">{w.title}</h3>
      <p className="mt-1 font-outfit text-xs text-dash-text-quiet">
        {formatWhen(w.starts_at)} · {formatDuration(w.duration_minutes)}
      </p>
      <p className="mt-3 line-clamp-4 break-words font-outfit text-sm text-dash-text-body">{w.description}</p>
      {w.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {w.tags.map((t) => (
            <Pill key={t.tag}>#{t.tag}</Pill>
          ))}
        </div>
      )}

      <section aria-label="Host" className="mt-4 border-t border-white/10 pt-4">
        <p className="mb-2 font-outfit text-[11px] font-semibold uppercase tracking-wider text-dash-text-quiet">Hosted by</p>
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={host.name} src={host.avatar_url ?? undefined} size="md" className="shrink-0 ring-1 ring-accent-cyan/60" />
          <div className="min-w-0">
            <p className="break-words font-outfit text-sm font-medium text-auth-text">{host.name}</p>
            {host.headline && <p className="break-words font-outfit text-xs text-dash-text-quiet">{host.headline}</p>}
          </div>
        </div>
        {background && <p className="mt-2 font-outfit text-xs text-brand-cyan">{background}</p>}
        {host.bio && <p className="mt-2 line-clamp-3 break-words font-outfit text-xs text-dash-text-quiet">{host.bio}</p>}
        {skills.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {skills.slice(0, MAX_HOST_SKILLS).map((skill) => (
              <Pill key={skill} tone="teal">{humanizeTag(skill)}</Pill>
            ))}
            {skills.length > MAX_HOST_SKILLS && <Pill>+{skills.length - MAX_HOST_SKILLS} more</Pill>}
          </div>
        )}
        {missing && (
          <p className="mt-2 font-outfit text-xs text-dash-badge-gold">Add your {missing} in your profile settings to show it here.</p>
        )}
      </section>

      <div className="mt-auto pt-4">
        <dl className="grid grid-cols-3 gap-2 border-t border-white/10 pt-4">
          <Fact label="Price" value={w.is_free ? 'Free' : `₹${(w.price_paise / 100).toLocaleString('en-IN')}`} />
          <Fact label="Seats left" value={w.seats_left === null ? 'Open' : String(w.seats_left)} />
          <Fact label="Registered" value={String(w.registered_count)} />
        </dl>
        <span className="mt-4 flex h-[40px] items-center justify-center rounded-[12px] border border-brand-cyan/50 bg-white/[0.06] font-outfit text-sm font-medium text-dash-text-body transition-colors group-hover:border-brand-cyan">
          {hostView ? 'Manage webinar' : 'View details'}
        </span>
      </div>
    </Link>
  );
}

export function CardSkeleton() {
  return <div className={`${panelCls} h-[520px] animate-pulse`} />;
}

// ── header: signed-in members get the normal role-aware menu, visitors a simple public bar ──

function PublicBar() {
  return (
    <header className="sticky top-0 z-40 border-b border-divider bg-dash-header-bg/95 backdrop-blur-md">
      <div className="mx-auto flex h-[73px] max-w-[1200px] items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-[26px] w-auto object-contain" />
        </Link>
        <div className="flex items-center gap-4">
          <Link href="/webinars" className="hidden font-outfit text-sm font-medium text-text-secondary transition-colors hover:text-white sm:block">
            Webinars
          </Link>
          <Link href="/auth" className="font-outfit text-sm font-medium text-text-secondary transition-colors hover:text-white">
            Sign In
          </Link>
          <Link href="/auth/register" className="rounded-xl bg-accent-cyan px-4 py-2 font-outfit text-sm font-medium text-base transition-opacity hover:opacity-90">
            Join Lyftrr
          </Link>
        </div>
      </div>
    </header>
  );
}

export function WebinarsTopBar() {
  const { isLoaded, isSignedIn } = useUser();
  if (!isLoaded) return <div className="h-[73px] border-b border-divider bg-dash-header-bg" />;
  return isSignedIn ? (
    <Suspense fallback={<div className="h-[73px] border-b border-divider bg-dash-header-bg" />}>
      <FeedsTopBar />
    </Suspense>
  ) : (
    <PublicBar />
  );
}

export function PageShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-dash-header-bg font-outfit text-white">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute right-[8%] top-[40px] h-[380px] w-[380px] rounded-full bg-dash-glow-teal-dark blur-[160px]" />
        <div className="absolute left-[-160px] top-[480px] h-[720px] w-[720px] rounded-full bg-dash-glow-slate opacity-90 blur-[160px]" />
      </div>
      <WebinarsTopBar />
      <main className={`relative z-10 mx-auto px-4 pb-20 pt-8 sm:px-6 lg:px-8 ${wide ? 'max-w-[1440px]' : 'max-w-[1200px]'}`}>{children}</main>
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className={`${panelCls} flex flex-col items-center px-6 py-16 text-center`}>
      <p className="font-outfit text-lg font-semibold text-white">{title}</p>
      <p className="mt-1 max-w-[420px] font-outfit text-sm text-dash-text-quiet">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-[16px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-4 py-3">
      <p className="font-outfit text-sm text-dash-badge-red">{message}</p>
    </div>
  );
}
