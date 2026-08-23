'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { useAuth, useUser } from '@/lib/clerk-react';
import { config } from '@/config';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { LifterCard, type LifterData } from '@/components/ui/LifterCard';
import { fetchDashboard, formatInrLakhs, type DashboardData } from '@/lib/dashboard';
import { fetchLifterProfile, fetchLifters } from '@/lib/connect';
import { RISE_HOME_URL, LIFTER_HOME_URL } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function formatRefreshLabel(iso: string): string {
  const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'long' }).format(new Date(iso));
  return `Refreshes on ${weekday}`;
}

/** Backend sends pathName as one string, e.g. "Product Manager → Senior PM". */
function splitPathName(pathName: string): [string, string | null] {
  const [from, ...rest] = pathName.split('→');
  return [(from ?? '').trim(), rest.length > 0 ? rest.join('→').trim() : null];
}

type MissionIconType = 'people' | 'code' | 'book';

const MISSION_STYLES: {
  icon: MissionIconType;
  iconSrc?: string;
  iconBg: string;
  iconColor: string;
}[] = [
  { icon: 'people', iconBg: 'bg-accent-cyan/15', iconColor: 'text-accent-cyan' },
  { icon: 'code', iconSrc: '/images/display-code-icon.png', iconBg: 'bg-accent-purple/15', iconColor: 'text-accent-purple' },
  { icon: 'book', iconBg: 'bg-accent-gold/15', iconColor: 'text-accent-gold' },
];

type SkillIconType = 'brain' | 'sql' | 'users';

const SKILL_STYLES: { icon: SkillIconType; tagColor: string; barColor: string }[] = [
  { icon: 'brain', tagColor: 'text-dash-skill-cyan', barColor: 'bg-dash-skill-cyan' },
  { icon: 'sql', tagColor: 'text-dash-skill-purple', barColor: 'bg-dash-skill-purple' },
  { icon: 'users', tagColor: 'text-dash-skill-gold', barColor: 'bg-dash-skill-gold' },
];

function MissionIcon({ type, className }: { type: MissionIconType; className: string }) {
  if (type === 'people') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
      </svg>
    );
  }
  if (type === 'code') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 9l3 3-3 3M16 9l-3 3 3 3M4 5h16v14H4z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    </svg>
  );
}

function SkillIcon({ type, className }: { type: SkillIconType; className: string }) {
  if (type === 'brain') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
        <path d="M19.864 8.465a3.505 3.505 0 0 0-3.03-4.449A3.005 3.005 0 0 0 14 2a2.98 2.98 0 0 0-2 .78A2.98 2.98 0 0 0 10 2c-1.301 0-2.41.831-2.825 2.015a3.505 3.505 0 0 0-3.039 4.45A4.028 4.028 0 0 0 2 12c0 1.075.428 2.086 1.172 2.832A4.067 4.067 0 0 0 3 16c0 1.957 1.412 3.59 3.306 3.934A3.515 3.515 0 0 0 9.5 22c.979 0 1.864-.407 2.5-1.059A3.484 3.484 0 0 0 14.5 22a3.51 3.51 0 0 0 3.19-2.06 4.006 4.006 0 0 0 3.138-5.108A4.003 4.003 0 0 0 22 12a4.028 4.028 0 0 0-2.136-3.535zM9.5 20c-.711 0-1.33-.504-1.47-1.198L7.818 18H7c-1.103 0-2-.897-2-2 0-.352.085-.682.253-.981l.456-.816-.784-.51A2.019 2.019 0 0 1 4 12c0-.977.723-1.824 1.682-1.972l1.693-.26-1.059-1.346a1.502 1.502 0 0 1 1.498-2.39L9 6.207V5a1 1 0 0 1 2 0v13.5c0 .827-.673 1.5-1.5 1.5zm9.575-6.308-.784.51.456.816c.168.3.253.63.253.982 0 1.103-.897 2-2.05 2h-.818l-.162.802A1.502 1.502 0 0 1 14.5 20c-.827 0-1.5-.673-1.5-1.5V5c0-.552.448-1 1-1s1 .448 1 1.05v1.207l1.186-.225a1.502 1.502 0 0 1 1.498 2.39l-1.059 1.347 1.693.26A2.002 2.002 0 0 1 20 12c0 .683-.346 1.315-.925 1.692z" />
      </svg>
    );
  }
  if (type === 'users') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
        <path d="M16.604 11.048a5.67 5.67 0 0 0 .751-3.44c-.179-1.784-1.175-3.361-2.803-4.44l-1.105 1.666c1.119.742 1.8 1.799 1.918 2.974a3.693 3.693 0 0 1-1.072 2.986l-1.192 1.192 1.618.475C18.951 13.701 19 17.957 19 18h2c0-1.789-.956-5.285-4.396-6.952z" />
        <path d="M9.5 12c2.206 0 4-1.794 4-4s-1.794-4-4-4-4 1.794-4 4 1.794 4 4 4zm0-6c1.103 0 2 .897 2 2s-.897 2-2 2-2-.897-2-2 .897-2 2-2zm1.5 7H8c-3.309 0-6 2.691-6 6v1h2v-1c0-2.206 1.794-4 4-4h3c2.206 0 4 1.794 4 4v1h2v-1c0-3.309-2.691-6-6-6z" />
      </svg>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/sql-data-analysis-icon.png" alt="" className={className} aria-hidden />
  );
}

function ArrowRightIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 10" fill="none" className={className} aria-hidden>
      <path d="M0.645 4.844H14.194M14.194 4.844L9.355 2.968M14.194 4.844L9.355 6.719" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Replaces the static Figma 42% gauge image with a live radial driven by progressPct. */
function ProgressRing({ pct }: { pct: number }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, pct));
  return (
    <svg viewBox="0 0 130 130" className="h-[130px] w-[122px] shrink-0 self-center" role="img" aria-label={`${clamped}% complete`}>
      <defs>
        <linearGradient id="dash-progress-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--color-brand-green)" />
          <stop offset="100%" stopColor="var(--color-brand-cyan)" />
        </linearGradient>
      </defs>
      <circle cx="65" cy="65" r={radius} fill="none" strokeWidth="10" className="stroke-dash-track-bg" />
      <circle
        cx="65"
        cy="65"
        r={radius}
        fill="none"
        strokeWidth="10"
        stroke="url(#dash-progress-grad)"
        strokeLinecap="round"
        strokeDasharray={`${(clamped / 100) * circumference} ${circumference}`}
        transform="rotate(-90 65 65)"
      />
      <text x="65" y="66" textAnchor="middle" dominantBaseline="central" className="fill-dash-text-strong font-outfit" fontSize="26">
        {clamped}%
      </text>
    </svg>
  );
}

function UpgradeNote({ message }: { message: string }) {
  return (
    <div className="space-y-2">
      <p className="font-urbanist text-sm text-dash-text-quiet">{message}</p>
      <Link href="/settings-subscription" className="brand-gradient-text inline-block font-outfit text-sm font-medium hover:opacity-80">
        Upgrade plan →
      </Link>
    </div>
  );
}

type SkillView = {
  name: string;
  pct: number;
  tag: string;
  style: (typeof SKILL_STYLES)[number];
};

function SkillRow({ skill }: { skill: SkillView }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex h-[49px] w-[49px] shrink-0 items-center justify-center rounded-2xl bg-dash-icon-bg">
          <SkillIcon type={skill.style.icon} className={`h-6 w-6 ${skill.style.tagColor}`} />
        </div>
        <span className="truncate font-outfit text-[16px] capitalize text-auth-text">{skill.name}</span>
      </div>
      <div className="flex flex-1 items-center gap-4">
        <div className="h-[7px] flex-1 overflow-hidden rounded-[100px] bg-dash-track-bg">
          <div className={`h-full rounded-[100px] ${skill.style.barColor}`} style={{ width: `${skill.pct}%` }} />
        </div>
        <span className="brand-gradient-text w-10 shrink-0 font-outfit text-[16px]">{skill.pct}%</span>
        <span className={`hidden w-32 shrink-0 font-outfit text-[16px] sm:block ${skill.style.tagColor}`}>
          {skill.tag}
        </span>
      </div>
    </div>
  );
}

// ⚠️ Mock data — community feed/member counts have no backend yet; this section is the free-plan
// upgrade teaser from the Figma design (blurred feed + unlock card), ported from the deleted
// dashboardfreeuser page.
const COMMUNITY_MEMBERS = [
  { id: '1', name: 'Arun Kumar', role: 'Sr. PM, Google', avatar: '/images/arun-kumar-avatar.png' },
  { id: '2', name: 'Myra Smith', role: 'Sr. PM, Google', avatar: '/images/myra-smith-avatar.png' },
  { id: '3', name: 'Akash Rai', role: 'Sr. PM, Google', avatar: '/images/akash-rai-avatar.png' },
];

function CommunityFeedRow({ member }: { member: (typeof COMMUNITY_MEMBERS)[number] }) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-white/[0.06] pb-3 last:border-b-0">
      <div className="flex min-w-0 items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={member.avatar} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
        <div className="min-w-0">
          <p className="truncate font-outfit text-[16px] font-semibold text-auth-text">{member.name}</p>
          <p className="truncate font-outfit text-sm text-dash-text-quiet">{member.role}</p>
        </div>
      </div>
      <div className="hidden shrink-0 items-center gap-2 sm:flex">
        <span className="rounded-lg border border-white/[0.12] px-4 py-2 font-outfit text-xs font-medium text-auth-text">
          View Profile
        </span>
        <span className="rounded-lg bg-brand-cyan px-4 py-2 font-outfit text-xs font-medium text-white">
          Book Session
        </span>
      </div>
    </div>
  );
}

function ComingSoonCard({
  icon,
  heading,
  body,
  className = '',
}: {
  icon: React.ReactNode;
  heading: string;
  body: string;
  className?: string;
}) {
  return (
    <div
      className={`flex w-full max-w-[464px] flex-col items-center rounded-[30px] bg-dash-card-bg p-8 text-center shadow-[0px_0px_15px_0px_rgba(132,132,132,0.10)] ${className}`}
    >
      <div className="brand-gradient-bg flex h-12 w-12 items-center justify-center rounded-full">{icon}</div>
      <h3 className="mt-4 font-outfit text-2xl font-semibold text-auth-text">{heading}</h3>
      <p className="mt-3 max-w-[306px] font-outfit text-[16px] font-light leading-6 text-dash-text-quiet">{body}</p>
    </div>
  );
}

function CommunityComingSoonCard() {
  return (
    <ComingSoonCard
      icon={
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-6 w-6 text-white">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
          />
        </svg>
      }
      heading="Coming Soon"
      body="We're building Community — connect, learn and grow with ambitious professionals like you, soon."
    />
  );
}

function InsightsComingSoonCard() {
  return (
    <ComingSoonCard
      className="max-w-[300px] rounded-[24px] p-6"
      icon={
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="currentColor" aria-hidden>
          <path d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
        </svg>
      }
      heading="Coming Soon"
      body="AI-powered insights are on their way."
    />
  );
}

function CarouselRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-2 sm:gap-5 lg:gap-6 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {children}
    </div>
  );
}

function SectionHeader({
  title,
  subtitle,
  viewAllHref,
  id,
}: {
  title: string;
  subtitle: string;
  viewAllHref: string;
  id?: string;
}) {
  return (
    <div id={id} className="mb-4 flex items-start justify-between gap-4">
      <div>
        <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">{title}</h2>
        <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">{subtitle}</p>
      </div>
      <Link
        href={viewAllHref}
        className="flex shrink-0 items-center gap-2 font-outfit text-sm font-medium text-dash-link-teal hover:opacity-80 lg:text-[18px]"
      >
        View All
        <ArrowRightIcon className="h-[10px] w-5" />
      </Link>
    </div>
  );
}

export default function DashboardSubscriptionUserPage() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const firstName = user?.firstName ?? 'there';
  const isLifter = (user?.publicMetadata?.userType as string | undefined) === 'lifter';

  const [data, setData] = useState<DashboardData | null>(null);
  const [lifters, setLifters] = useState<LifterData[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const missionsRef = useRef<HTMLDivElement>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  // A Lifter should never actually see this page — this only happens when a role-blind
  // redirect (e.g. a post-2FA login) sends them here by mistake. Bounce them to their
  // real home instead of leaving them on a dead-end Riser shell.
  useRedirectAwayIfWrongRole(!!(isLoaded && isSignedIn && isLifter), LIFTER_HOME_URL);

  // Named so the SSE handler below can trigger the same reload the initial
  // mount effect performs, instead of hand-merging partial event payloads.
  const loadDashboard = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const d = await fetchDashboard(signal);
      if (!signal?.aborted) setData(d);
    } catch (err: unknown) {
      if (signal?.aborted) return;
      setError(
        err instanceof Error && err.message === 'riser_only'
          ? 'This dashboard is for Risers. Visit your Lifter home instead.'
          : 'Could not load dashboard.',
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || isLifter) return;
    const ac = new AbortController();
    void loadDashboard(ac.signal);
    // Fetched separately from the dashboard payload — a Connect API failure must not blank
    // the whole dashboard. Uses the same Connect matching endpoint (GET /api/connect/lifters,
    // default relevance sort) as the /connect-lifter browse page: a real per-Riser skill and
    // career-fit score when the Riser has stated skills, falling back to rating-only sort when
    // they haven't (see getLifters() in connect-lifters.service.ts).
    void (async () => {
      try {
        const list = await fetchLifters({ limit: 4 }, ac.signal);
        const profiles = await Promise.all(
          list.lifters.map((l) => fetchLifterProfile(l.lifter_id, ac.signal).catch(() => null)),
        );
        if (ac.signal.aborted) return;
        setLifters(
          list.lifters.map((l, i) => {
            const p = profiles[i];
            return {
              id: l.lifter_id,
              name: l.name,
              role: l.title,
              match: l.match_score ?? undefined,
              bio: p?.bio ?? '',
              skills: l.expertise_tags.slice(0, 2),
              rating: l.rating,
              sessions: p?.session_count,
              reviews: p ? undefined : l.review_count,
              avatar: l.photo_url ?? undefined,
            };
          }),
        );
      } catch {
        if (!ac.signal.aborted) setLifters([]);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, isLifter, loadDashboard]);

  // Live updates for already-committed DB state (milestone/stats/roi/focus/
  // skill changes made elsewhere) — same fetchEventSource pattern
  // trajectory/generating and roadmap-loading use for generation progress,
  // pointed at the general-purpose updates channel instead. No REST-poll
  // backstop: unlike generation, there is no "job in progress" terminal state
  // to detect here, so a dropped connection reconnecting on its own
  // (fetchEventSource's built-in retry) is enough.
  useEffect(() => {
    if (!isLoaded || !isSignedIn || isLifter) return;
    const ctrl = new AbortController();

    void (async () => {
      // Native EventSource cannot send an Authorization header, so we use a
      // fetch-based SSE client that forwards the verified Clerk Bearer token.
      let token: string | null = null;
      try { token = await getToken(); } catch { /* stream just won't authenticate */ }

      void fetchEventSource(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/updates`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        signal: ctrl.signal,
        openWhenHidden: true,
        onmessage: (ev) => {
          let msg: Record<string, unknown>;
          try { msg = JSON.parse(ev.data) as Record<string, unknown>; }
          catch { return; }
          const type = msg['type'] as string;
          if (
            type === 'milestone_updated' ||
            type === 'stats_updated' ||
            type === 'roi_updated' ||
            type === 'focus_updated' ||
            type === 'skill_updated'
          ) {
            void loadDashboard();
          }
        },
        onerror: () => {
          // Returning (not throwing) lets the client retry with backoff.
        },
      }).catch(() => { /* aborted on unmount */ });
    })();

    return () => ctrl.abort();
  }, [isLoaded, isSignedIn, isLifter, getToken, loadDashboard]);

  const updateMissionScroll = useCallback(() => {
    const el = missionsRef.current;
    if (!el) return;
    setCanScrollPrev(el.scrollLeft > 4);
    setCanScrollNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = missionsRef.current;
    if (!el) return;
    updateMissionScroll();
    el.addEventListener('scroll', updateMissionScroll, { passive: true });
    window.addEventListener('resize', updateMissionScroll);
    return () => {
      el.removeEventListener('scroll', updateMissionScroll);
      window.removeEventListener('resize', updateMissionScroll);
    };
  }, [updateMissionScroll, data]);

  const scrollMissions = (direction: 'prev' | 'next') => {
    const el = missionsRef.current;
    if (!el) return;
    const card = el.querySelector('article');
    const amount = (card?.getBoundingClientRect().width ?? 320) + 16;
    el.scrollBy({ left: direction === 'next' ? amount : -amount, behavior: 'smooth' });
  };

  if (!isLoaded || (isSignedIn && loading && !data)) {
    return (
      <div className="min-h-screen bg-dash-header-bg">
        <DashboardTopBar />
        <div className="flex h-[60vh] items-center justify-center">
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        </div>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="min-h-screen bg-dash-header-bg">
        <DashboardTopBar />
        <div className="flex h-[60vh] items-center justify-center">
          <p className="font-outfit text-sm text-dash-text-quiet">Sign in to view your dashboard.</p>
        </div>
      </div>
    );
  }

  if (isLifter) {
    // Redirect is already in flight (see the effect above) — this only ever renders
    // for the brief moment before it completes.
    return (
      <div className="min-h-screen bg-dash-header-bg">
        <DashboardTopBar />
        <div className="flex h-[60vh] items-center justify-center px-6">
          <p className="font-outfit text-sm text-dash-text-quiet">Redirecting…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-dash-header-bg">
        <DashboardTopBar />
        <div className="flex h-[60vh] items-center justify-center px-6">
          <p className="max-w-md text-center font-outfit text-sm text-dash-text-quiet">{error}</p>
        </div>
      </div>
    );
  }

  const tp = data?.trajectoryProgress;
  const [pathFrom, pathTo] = tp ? splitPathName(tp.pathName) : ['', null];
  const actions = tp?.thisWeekActions ?? [];
  const skills: SkillView[] = (tp?.skillProgress ?? []).map((s, i) => ({
    name: s.skill,
    pct: s.acquiredPct,
    tag: s.etaLabel,
    style: SKILL_STYLES[i % SKILL_STYLES.length] ?? SKILL_STYLES[0]!,
  }));
  const isDiscover = data?.plan === 'discover';
  // Always locked regardless of plan: the community feature itself isn't built yet (mock feed
  // content, no backend) — it's planned for a later stage. gates.communityAccess reflects the
  // intended future entitlement (accelerate-only) but the UI must not "unlock" into empty mock
  // data just because a plan qualifies. Revisit once the community backend ships.
  const communityUnlocked = false;
  const nudge = data?.pulseNudge ?? null;
  const pulseLocked = data?.gates.pulseInsightsLimit === 0 || nudge?.blurred === true;

  return (
    <div className="min-h-screen bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-6">
          <h1 className="flex items-center gap-2 font-outfit text-xl font-semibold text-dash-text-dim lg:text-[30px]">
            {getGreeting()}, <span className="brand-gradient-text">{firstName}</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/waving-hand.png" alt="" className="h-6 w-6 object-contain lg:h-7 lg:w-7" aria-hidden />
          </h1>
          <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            Let&apos;s keep building your future.
          </p>
        </header>

        {/* Trajectory hero — one full-bleed mountain image with a left-side fade so text stays readable */}
        <section className="relative mb-6 overflow-hidden rounded-[24px] border border-white/[0.06] lg:rounded-[40px]">
          <div className="pointer-events-none absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/trajectory-mountain-bg.png" alt="" className="h-full w-full object-cover object-center" />
            <div
              className="absolute inset-0"
              style={{ background: 'linear-gradient(270.67deg, rgba(12,16,23,0) 0.83%, #0C1017 63.49%)' }}
            />
          </div>

          <div className="relative z-10 flex flex-col gap-6 p-5 sm:p-8 lg:p-10">
            <div className="flex items-center justify-between gap-4">
              <span className="font-outfit text-sm text-dash-text-subtle">My Trajectory</span>
              {tp && (
                <Link href={RISE_HOME_URL} className="font-outfit text-sm font-medium text-white hover:underline">
                  View All
                </Link>
              )}
            </div>

            {tp ? (
              <>
                <div className="flex items-center gap-3">
                  <span className="font-outfit text-xl font-medium text-dash-text-strong sm:text-2xl lg:text-[30px]">
                    {pathFrom}
                  </span>
                  {pathTo && (
                    <>
                      <ArrowRightIcon className="h-4 w-6 brand-gradient-text shrink-0" />
                      <span className="font-outfit text-xl font-medium text-dash-text-strong sm:text-2xl lg:text-[30px]">
                        {pathTo}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-col gap-6 rounded-[24px] bg-[rgba(0,0,0,0.06)] p-5 sm:flex-row sm:items-center lg:w-[682px] lg:rounded-[40px]">
                  <ProgressRing pct={tp.progressPct} />
                  <div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-6">
                    <div className="flex-1">
                      <p className="dash-insight-gradient-text inline font-outfit text-sm font-medium">
                        Career Potential Unlocked
                      </p>
                      <p className="mt-1 font-outfit text-lg text-dash-text-body">
                        {formatInrLakhs(tp.valueUnlockedInr)} of {formatInrLakhs(tp.valuePotentialInr)}
                      </p>
                      {tp.nextMilestone ? (
                        <>
                          <p className="brand-gradient-text mt-3 font-outfit text-sm font-medium">Next Milestone</p>
                          <p className="mt-1 font-outfit text-lg text-dash-text-body">{tp.nextMilestone.name}</p>
                        </>
                      ) : (
                        <p className="brand-gradient-text mt-3 font-outfit text-sm font-medium">
                          You have completed all your milestones! Congrats!
                        </p>
                      )}
                    </div>
                    {tp.nextMilestone?.etaLabel ? (
                      <span className="brand-gradient-bg self-start rounded-lg px-5 py-2 font-outfit text-sm text-white sm:self-end">
                        {tp.nextMilestone.etaLabel}
                      </span>
                    ) : null}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-3 py-4">
                <p className="font-outfit text-xl font-medium text-dash-text-strong sm:text-2xl">
                  No trajectory yet
                </p>
                <Link
                  href="/trajectory/options"
                  className="brand-gradient-bg self-start rounded-lg px-5 py-2 font-outfit text-sm text-white transition-opacity hover:opacity-90"
                >
                  Generate your trajectory →
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* Missions — backend "thisWeekActions" from the trajectory focus refresh */}
        <section className="mb-10">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">This Week&apos;s Missions</h2>
              <p className="mt-1 font-outfit text-sm text-dash-text-quiet">
                {tp ? formatRefreshLabel(tp.thisWeekActionsRefreshOn) : 'Refreshes weekly'}
              </p>
            </div>
            {actions.length > 0 && (
              <div className="hidden gap-2 sm:flex">
                <button
                  type="button"
                  onClick={() => scrollMissions('prev')}
                  disabled={!canScrollPrev}
                  aria-label="Scroll missions left"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white bg-dash-scroll-prev-bg text-dash-header-bg transition-opacity hover:opacity-90 disabled:opacity-30"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="h-4 w-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => scrollMissions('next')}
                  disabled={!canScrollNext}
                  aria-label="Scroll missions right"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-auth-btn text-white transition-opacity hover:opacity-90 disabled:opacity-30"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="h-4 w-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              </div>
            )}
          </div>

          {actions.length > 0 ? (
            <div ref={missionsRef} className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {actions.map((action, i) => {
                const style = MISSION_STYLES[i % MISSION_STYLES.length] ?? MISSION_STYLES[0]!;
                return (
                  <article
                    key={i}
                    className="dash-mission-gradient-bg flex h-[140px] w-[300px] shrink-0 snap-start flex-col rounded-[30px] border-[0.5px] border-dash-panel-border px-5 py-4 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:w-[380px] lg:w-[460px]"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${style.iconBg}`}>
                        {style.iconSrc ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={style.iconSrc} alt="" className="h-4 w-4 object-contain" aria-hidden />
                        ) : (
                          <MissionIcon type={style.icon} className={`h-4 w-4 ${style.iconColor}`} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-outfit text-sm font-semibold leading-snug text-text-primary">{action.action}</h3>
                        <div className="mt-2 flex items-center gap-3">
                          <p className="brand-gradient-text min-w-0 flex-1 truncate text-xs font-medium">
                            Stage {action.stageNumber} | {action.stageName}
                          </p>
                          <Link
                            href={RISE_HOME_URL}
                            className="shrink-0 rounded-xl bg-auth-btn px-3 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                          >
                            View Details
                          </Link>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : isDiscover ? (
            <UpgradeNote message="Weekly AI actions unlock on the Rise plan." />
          ) : (
            <p className="font-urbanist text-sm text-dash-text-quiet">No missions this week yet.</p>
          )}
        </section>

        {/* Skills progress + AI insights — sits on its own full-bleed band, distinct from the page bg */}
        <section className="-mx-4 mb-10 grid grid-cols-1 gap-6 bg-dash-section-bg px-4 py-10 sm:-mx-6 sm:px-6 lg:-mx-8 lg:grid-cols-[1fr_400px] lg:px-8 2xl:-mx-10 2xl:px-10">
          <div className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
            <h2 className="mb-6 font-outfit text-xl font-semibold text-auth-text lg:text-2xl">Skills Progress</h2>
            {skills.length > 0 ? (
              <div className="flex flex-col gap-6">
                {skills.map((skill) => (
                  <SkillRow key={skill.name} skill={skill} />
                ))}
              </div>
            ) : isDiscover ? (
              <UpgradeNote message="Skill progress tracking unlocks on the Rise plan." />
            ) : (
              <p className="font-urbanist text-sm text-dash-text-quiet">No skill data yet.</p>
            )}
          </div>

          <div className="rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
            <div className="dash-insight-gradient-bg inline-flex items-center gap-1.5 rounded-lg p-px">
              <span className="flex items-center gap-1.5 rounded-lg bg-dash-insight-badge-bg px-4 py-2">
                <svg viewBox="0 0 24 24" className="h-4 w-4 text-dash-insight-purple" fill="currentColor" aria-hidden>
                  <path d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
                </svg>
                <span className="font-outfit text-sm font-semibold text-dash-insight-purple">AI Insights</span>
              </span>
            </div>

            {nudge && !pulseLocked ? (
              <>
                <h3 className="mt-4 font-outfit text-xl font-semibold leading-snug text-auth-text">{nudge.title}</h3>
                <p className="mt-3 font-urbanist text-sm leading-relaxed text-dash-insight-body">{nudge.body}</p>
                {nudge.tags.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {nudge.tags.map((tag) => (
                      <span key={tag} className="brand-gradient-text rounded-lg bg-dash-insight-tag-bg px-3 py-1.5 font-outfit text-sm">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </>
            ) : pulseLocked ? (
              <div className="mt-4">
                <h3 className="font-outfit text-xl font-semibold leading-snug text-auth-text">
                  Unlock industry insights
                </h3>
                <div className="mt-3">
                  <UpgradeNote message="Pulse insights are available on Rise and Accelerate plans." />
                </div>
              </div>
            ) : (
              <div className="relative mt-4 min-h-[160px]">
                <div className="pointer-events-none blur-[6px]" aria-hidden>
                  <h3 className="font-outfit text-xl font-semibold leading-snug text-auth-text">
                    Insights coming soon
                  </h3>
                  <p className="mt-3 font-urbanist text-sm leading-relaxed text-dash-insight-body">
                    Personalized career insights will appear here.
                  </p>
                </div>
                <div className="absolute inset-0 z-[2] flex items-center justify-center p-2">
                  <InsightsComingSoonCard />
                </div>
              </div>
            )}

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/ai-insights-chart.png" alt="" className="pointer-events-none mt-4 h-auto w-full object-contain" aria-hidden />
          </div>
        </section>

        {/* Recommended lifters — same Connect matching endpoint /connect-lifter uses, relevance-sorted */}
        <section className="mb-10">
          <SectionHeader
            title="Recommended Lifters"
            subtitle="Mentors matched to your career stage, skills and goals"
            viewAllHref="/connect-lifter"
          />
          {lifters.length > 0 ? (
            <CarouselRow>
              {lifters.map((lifter) => (
                <LifterCard
                  key={lifter.id}
                  lifter={lifter}
                  className="w-[280px] sm:w-[300px] lg:w-[321px]"
                  viewProfileHref={`/lifter/${lifter.id}`}
                  bookSessionHref={`/book-session?lifter=${lifter.id}`}
                />
              ))}
            </CarouselRow>
          ) : (
            <p className="font-urbanist text-sm text-dash-text-quiet">No lifters available yet.</p>
          )}
        </section>

        {/* Community — shown to everyone as a "Coming Soon" teaser (no upgrade CTA — the
            feature itself has no backend yet, so there's nothing to sell access to). Feed
            content behind the blur is mock, ported from the deleted dashboardfreeuser design. */}
        <section id="feeds">
          <div className="mb-4">
            <h2 className="font-outfit text-xl font-semibold text-auth-text lg:text-2xl">
              You are not climbing alone!
            </h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet lg:text-[16px]">
              Connect, learn and grow with a community of ambitious professionals
            </p>
          </div>
          <div className="relative min-h-[481px] overflow-hidden rounded-[30px] bg-dash-community-glass backdrop-blur-[15px]">
            <div
              className={communityUnlocked ? 'px-6 py-7 sm:px-10' : 'pointer-events-none px-6 pb-7 pt-32 sm:px-10'}
              aria-hidden={!communityUnlocked}
            >
              <div className={`flex flex-col gap-3 ${communityUnlocked ? '' : 'blur-[6px]'}`}>
                {COMMUNITY_MEMBERS.map((member) => (
                  <CommunityFeedRow key={member.id} member={member} />
                ))}
              </div>
            </div>
            {!communityUnlocked && (
              <div className="absolute inset-0 z-[2] flex items-center justify-center p-4">
                <CommunityComingSoonCard />
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
