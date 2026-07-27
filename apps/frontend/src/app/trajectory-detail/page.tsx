'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { TrajectoryCompareOverlay } from '@/components/ui/TrajectoryCompareOverlay';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import type { TrajectoryPathOption } from '@/lib/trajectory-paths';

const SKILLS = [
  'Advance System Design',
  'Scalable Architecture & Patterns',
  'Large Scale Ownership',
  'Hiring & Mentoring',
  'Cross Functional Leadership',
  'AI First Engineering Mindset',
] as const;

const THINGS_TO_KNOW = [
  'Growth slows after Stage 2 without ownership of large, cross team initiatives',
  'Promotions depend on impact, visibility and building strong stakeholder relationships',
  'Requires strong communication & mentoring skills, not just technical ability',
  'Market demand may fluctuate with AI automation, but architecture & leadership roles remain high demand',
] as const;

const STAGES = [
  { title: 'Current Role', subtitle: 'Where you are today', salary: '' },
  { title: 'Stage 1 | Own a domain', subtitle: 'Lead role | 12-18 months | 2 milestones', salary: '' },
  { title: 'Stage 2 | Expand influence across teams', subtitle: 'Principal role | 12-24 months | 3 milestones', salary: '' },
  { title: 'Stage 3 | Secure the target role', subtitle: '6-12 months | 3 milestones', salary: '' },
] as const;

const COMMITMENTS = [
  { value: '5–10K', label: 'Learning Investment', detail: 'Courses, certifications, resources' },
  { value: '36–48 months', label: 'Average Timeline', detail: 'to reach target role' },
  { value: '6–8 hrs a week', label: 'Weekly Effort', detail: 'focused & consistent time' },
  { value: '82% within timeline', label: 'Success Rate', detail: 'People who reach the target' },
] as const;

const NEXT_STEPS = [
  { title: '2 min skill check', subtitle: 'Quick assessment of your strengths', icon: 'notes' as const },
  { title: 'Pace & Budget', subtitle: 'Setting your pace & budget for the trajectory', icon: 'clock' as const },
  { title: 'Personalised Roadmap', subtitle: 'AI builds your custom learning & growth plan', icon: 'map' as const },
  { title: 'Weekly Missions', subtitle: 'Actionable tasks to build skills & momentum', icon: 'target' as const },
  { title: 'Pulse CheckIn', subtitle: 'Track progress & get AI powered insights', icon: 'chat' as const },
];

const EFFORT_LABEL: Record<TrajectoryPathOption['effortLevel'], string> = {
  low: 'Low',
  medium: 'Moderate',
  high: 'High',
  very_high: 'Very High',
};

function SkillTag({ label, width }: { label: string; width?: number }) {
  return (
    <span
      className="inline-flex h-[25px] items-center justify-center rounded-[6px] bg-dash-insight-tag-bg px-[3px]"
      style={width ? { width } : undefined}
    >
      <span className="brand-gradient-text flex h-[21px] items-center justify-center whitespace-nowrap text-center font-outfit text-[12px] font-normal leading-5 tracking-normal">
        {label}
      </span>
    </span>
  );
}

function PerspectiveGrid({ className }: { className?: string }) {
  const width = 1360;
  const height = 399;
  const vanishingX = width / 2;
  const vanishingY = -80;
  const bottomY = height;
  const rayScale = width * 0.58;
  const horizontals = [0.08, 0.18, 0.3, 0.44, 0.6, 0.78, 1];
  const rays = [-1.15, -0.9, -0.65, -0.4, -0.2, 0, 0.2, 0.4, 0.65, 0.9, 1.15];
  const outerRay = Math.max(...rays.map((t) => Math.abs(t)));

  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden
    >
      {rays.map((t) => {
        const x2 = vanishingX + t * rayScale;
        return (
          <line key={`ray-${t}`} x1={vanishingX} y1={vanishingY} x2={x2} y2={bottomY} stroke="rgba(255,255,255,0.10)" strokeWidth="1" />
        );
      })}
      {horizontals.map((t) => {
        const y = vanishingY + (bottomY - vanishingY) * t;
        const spread = ((y - vanishingY) / (bottomY - vanishingY)) * rayScale * outerRay;
        return (
          <line key={`h-${t}`} x1={vanishingX - spread} y1={y} x2={vanishingX + spread} y2={y} stroke="rgba(255,255,255,0.10)" strokeWidth="1" />
        );
      })}
    </svg>
  );
}

function TimelineNode({ id }: { id: string }) {
  return (
    <span className="relative z-10 flex h-[54.43px] w-[54.43px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg" aria-hidden>
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
        <defs>
          <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0B9BC1" />
            <stop offset="100%" stopColor="#16F3A2" />
          </linearGradient>
        </defs>
        <circle cx="14" cy="14" r="10" fill="#1D3237" />
        <circle cx="14" cy="14" r="9" fill="none" stroke={`url(#${id})`} strokeWidth="2.5" />
      </svg>
    </span>
  );
}

function ProfileFitRing({ pct }: { pct: number }) {
  const size = 112;
  const stroke = 10;
  const center = size / 2;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - pct / 100);
  const angleRad = ((-90 + (pct / 100) * 360) * Math.PI) / 180;
  const knobX = center + radius * Math.cos(angleRad);
  const knobY = center + radius * Math.sin(angleRad);

  return (
<<<<<<< HEAD
    <div className="absolute left-[41px] top-[33px] z-10 flex h-[127px] w-[118.45px] shrink-0 items-center justify-center" aria-label={`${pct}% Profile Fit`}>
=======
    <div className="relative flex h-[127px] w-[118.45px] shrink-0 items-center justify-center" aria-label={`${pct}% Profile Fit`}>
>>>>>>> f3ce84d4e8224b4bb83286be8ba8afde39d13751
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute" aria-hidden>
        <defs>
          <linearGradient id="fit-ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0B9BC1" />
            <stop offset="100%" stopColor="#16F3A2" />
          </linearGradient>
        </defs>
        <circle cx={center} cy={center} r={radius} fill="none" stroke="#313639" strokeWidth={stroke} />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="url(#fit-ring-gradient)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${center} ${center})`}
        />
        <circle cx={knobX} cy={knobY} r="9" fill="#FFFFFF" />
        <circle cx={knobX} cy={knobY} r="6" fill="url(#fit-ring-gradient)" />
      </svg>
      <span className="absolute left-[28px] top-[34px] z-10 flex h-[34.88px] w-[61.86px] items-center justify-center text-center font-outfit text-[28px] font-normal leading-none tracking-[-0.04em] text-dash-fit-pct-text">
        {pct}%
      </span>
      <span className="absolute left-[33px] top-[70px] z-10 flex h-[14px] w-[51px] items-center justify-center text-center font-outfit text-[12px] font-normal leading-[13.58px] tracking-normal text-dash-text-role">
        Profile Fit
      </span>
    </div>
  );
}

function NextStepIcon({ icon }: { icon: (typeof NEXT_STEPS)[number]['icon'] }) {
  const className = 'h-9 w-9';
  switch (icon) {
    case 'notes':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
          <defs>
            <linearGradient id="next-notes-gradient" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0B9BC1" />
              <stop offset="100%" stopColor="#16F3A2" />
            </linearGradient>
          </defs>
          <rect x="4.2" y="6.4" width="11.6" height="13.2" rx="2.2" stroke="url(#next-notes-gradient)" strokeWidth={1.75} transform="rotate(-12 10 13)" />
          <rect x="7.2" y="3.8" width="11.6" height="13.2" rx="2.2" stroke="url(#next-notes-gradient)" strokeWidth={1.75} transform="rotate(8 13 10.4)" />
          <path stroke="url(#next-notes-gradient)" strokeWidth={1.75} strokeLinecap="round" d="M10.4 9.6h5.2M10.8 12.4h3.6" transform="rotate(8 13 10.4)" />
        </svg>
      );
    case 'clock':
      return (
        <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.75} className={className} aria-hidden>
          <defs>
            <linearGradient id="next-clock-gradient" x1="2" y1="12" x2="22" y2="12" gradientUnits="userSpaceOnUse">
              <stop offset="1.1%" stopColor="#0B9BC1" />
              <stop offset="101.2%" stopColor="#16F3A2" />
            </linearGradient>
          </defs>
          <circle cx="12" cy="12" r="9" stroke="url(#next-clock-gradient)" />
          <path strokeLinecap="round" d="M12 7v5l3 2" stroke="url(#next-clock-gradient)" />
        </svg>
      );
    case 'map':
      return (
        <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.75} className={className} aria-hidden>
          <defs>
            <linearGradient id="next-map-gradient" x1="2" y1="12" x2="22" y2="12" gradientUnits="userSpaceOnUse">
              <stop offset="1.1%" stopColor="#0B9BC1" />
              <stop offset="101.2%" stopColor="#16F3A2" />
            </linearGradient>
          </defs>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 4l6 2 5-2v14l-5 2-6-2-5 2V6l5-2z" stroke="url(#next-map-gradient)" />
          <path strokeLinecap="round" d="M9 4v14M15 6v14" stroke="url(#next-map-gradient)" />
        </svg>
      );
    case 'target':
      return (
        <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.75} className={className} aria-hidden>
          <defs>
            <linearGradient id="next-target-gradient" x1="2" y1="12" x2="22" y2="12" gradientUnits="userSpaceOnUse">
              <stop offset="1.1%" stopColor="#0B9BC1" />
              <stop offset="101.2%" stopColor="#16F3A2" />
            </linearGradient>
          </defs>
          <circle cx="12" cy="12" r="8" stroke="url(#next-target-gradient)" />
          <circle cx="12" cy="12" r="4" stroke="url(#next-target-gradient)" />
          <circle cx="12" cy="12" r="1" fill="url(#next-target-gradient)" />
        </svg>
      );
    case 'chat':
      return (
        <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.75} className={className} aria-hidden>
          <defs>
            <linearGradient id="next-chat-gradient" x1="2" y1="12" x2="22" y2="12" gradientUnits="userSpaceOnUse">
              <stop offset="1.1%" stopColor="#0B9BC1" />
              <stop offset="101.2%" stopColor="#16F3A2" />
            </linearGradient>
          </defs>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 16l-1 4 4-1h9a4 4 0 004-4V7a4 4 0 00-4-4H7a4 4 0 00-4 4v9z" stroke="url(#next-chat-gradient)" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 11l2 2 4-4" stroke="url(#next-chat-gradient)" />
        </svg>
      );
  }
}

type LoadState = 'loading' | 'ready' | 'not_found' | 'error';

function TrajectoryDetailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathId = searchParams.get('id');

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [path, setPath] = useState<TrajectoryPathOption | null>(null);
  const [allPaths, setAllPaths] = useState<TrajectoryPathOption[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [proceeding, setProceeding] = useState(false);

  useEffect(() => {
    if (!pathId) {
      setLoadState('not_found');
      return;
    }
    const ac = new AbortController();
    void (async () => {
      try {
        const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/paths`, {
          signal: ac.signal,
        });
        if (!res.ok) throw new Error(`paths_${res.status}`);
        const data = (await res.json()) as { paths?: TrajectoryPathOption[] };
        const paths = data.paths ?? [];
        if (ac.signal.aborted) return;
        setAllPaths(paths);
        const found = paths.find((p) => p.id === pathId) ?? null;
        if (!found) {
          setLoadState('not_found');
          return;
        }
        setPath(found);
        setLoadState('ready');
      } catch {
        if (ac.signal.aborted) return;
        setLoadState('error');
      }
    })();
    return () => ac.abort();
  }, [pathId]);

  async function handleProceed() {
    if (!path || proceeding) return;
    setProceeding(true);
    try {
      const res = await authedFetch(
        `${config.NEXT_PUBLIC_API_URL}/api/trajectory/paths/${encodeURIComponent(path.id)}/select`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) },
      );
      if (!res.ok) {
        setProceeding(false);
        return;
      }
      router.push('/baseline-assessment');
    } catch {
      setProceeding(false);
    }
  }

  if (loadState === 'loading') {
    return (
      <div className="flex h-screen items-center justify-center bg-dash-header-bg">
        <p className="text-sm text-dash-text-faint">Loading trajectory…</p>
      </div>
    );
  }

  if (loadState === 'not_found' || loadState === 'error') {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-dash-header-bg">
        <p className="text-sm text-dash-text-faint">
          {loadState === 'not_found' ? "We couldn't find that trajectory." : 'Something went wrong loading this trajectory.'}
        </p>
        <Link href="/your-trajectory-matches" className="text-sm font-medium text-brand-green underline">
          Back to your matches
        </Link>
      </div>
    );
  }

  if (!path) return null;

  const isCurated = Boolean(path.catalogTrajectoryId);

  return (
    <div className="relative min-h-screen bg-dash-header-bg">
      <DashboardTopBar />

      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[933px] top-[910px] h-[765px] w-[765px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        <div className="absolute left-[-65px] top-[571px] h-[553px] w-[553px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
      </div>

      <TrajectoryCompareOverlay open={compareOpen} onClose={() => setCompareOpen(false)} paths={allPaths} />

      <div className="relative mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <header className="animate-fade-up flex flex-col gap-4 pt-[53px] lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-auth-text">
                {path.pathName}
              </h1>
              {isCurated && (
                <span className="inline-flex h-[26px] w-[75px] shrink-0 items-center justify-center rounded-[8.09px] bg-dash-tag-purple-bg">
                  <span className="flex h-[17px] w-[53px] items-center justify-center text-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-tag-purple-text">
                    Curated
                  </span>
                </span>
              )}
<<<<<<< HEAD
            </div>
            <p className="mock-ribbon mt-3 inline-block font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
              Vertical Growth | Same Track | 3 Stages | Typically {path.timelineLabel}
            </p>
=======
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <p className="font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
                Vertical Growth | Same Track | 3 Stages | Typically {path.timelineLabel}
              </p>
              <span className="mock-tag">Mock</span>
            </div>
>>>>>>> f3ce84d4e8224b4bb83286be8ba8afde39d13751
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
            <button
              type="button"
              onClick={() => setCompareOpen(true)}
              className="flex h-[50px] w-[267px] max-w-full items-center justify-center gap-2.5 rounded-[10px] border border-transparent px-5 py-3 transition-opacity hover:opacity-80"
              style={{
                backgroundImage:
                  'linear-gradient(var(--color-dash-view-profile-bg), var(--color-dash-view-profile-bg)), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                backgroundOrigin: 'border-box',
                backgroundClip: 'padding-box, border-box',
              }}
            >
              <span className="whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-dash-view-profile-text">
                Compare with other trajectories
              </span>
            </button>

            <button
              type="button"
              disabled={proceeding}
              onClick={() => void handleProceed()}
              className="group flex h-[50px] w-[306px] max-w-full items-center justify-center gap-2.5 rounded-[10px] bg-auth-btn px-5 py-3 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="whitespace-nowrap text-center font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-colors group-hover:text-dash-tab-active-text">
                {proceeding ? 'Starting…' : 'Proceed with this Trajectory'}
              </span>
            </button>
          </div>
        </header>

        <main className="pb-16 pt-10">
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,639fr)_minmax(0,680fr)]">
            <div className="flex w-full min-w-0 flex-col gap-5">
<<<<<<< HEAD
              <div className="relative flex h-[791px] w-full animate-fade-up flex-col overflow-visible rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <section className="min-h-[310px]">
                  <ProfileFitRing pct={path.matchScorePct} />
                  <div className="absolute left-[200px] top-[35px] z-10 grid h-[116px] w-[361px] max-w-[calc(100%-220px)] grid-cols-2 gap-x-6 gap-y-3">
=======
              <div className="relative flex w-full animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
                  <ProfileFitRing pct={path.matchScorePct} />
                  <div className="grid min-w-[240px] flex-1 grid-cols-2 gap-x-6 gap-y-3">
>>>>>>> f3ce84d4e8224b4bb83286be8ba8afde39d13751
                    <div>
                      <p className="font-outfit text-[14px] text-dash-text-role">Salary</p>
                      <p className="mt-1 whitespace-nowrap font-outfit text-[16px] font-light text-auth-text">
                        Typ {path.salaryLpa}
                      </p>
                    </div>
                    <div>
                      <p className="font-outfit text-[14px] text-dash-text-role">Timeline</p>
                      <p className="mt-1 whitespace-nowrap font-outfit text-[16px] font-light text-auth-text">
                        {path.timelineLabel}
                      </p>
                    </div>
                    <div>
                      <p className="font-outfit text-[14px] text-dash-text-role">Difficulty</p>
                      <p className="mt-1 font-outfit text-[16px] font-light text-auth-text">
                        {EFFORT_LABEL[path.effortLevel] ?? path.effortLevel}
                      </p>
                    </div>
                    <div className="mock-ribbon">
                      <p className="font-outfit text-[14px] text-dash-text-role">Stages</p>
                      <p className="mt-1 font-outfit text-[16px] font-light text-auth-text">3</p>
                    </div>
                  </div>
<<<<<<< HEAD
                  {path.whyThisPath && (
                    <div className="absolute left-[37px] top-[199px] z-10 flex w-[475px] max-w-[calc(100%-74px)] flex-col gap-1 rounded-[6px]">
                      <p className="font-outfit text-[14px] text-dash-text-role">The reason this fits you</p>
                      <p className="brand-gradient-text font-outfit text-[13px] font-normal leading-5">
                        {path.whyThisPath}
                      </p>
                    </div>
                  )}

                  <div className="absolute left-[37px] top-[178px] z-10 h-0 w-[602px] max-w-[calc(100%-74px)] border-t-[0.67px] border-dash-card-divider" aria-hidden />
                  <div className="absolute left-[37px] top-[288px] z-10 h-0 w-[602px] max-w-[calc(100%-74px)] border-t-[0.67px] border-dash-card-divider" aria-hidden />
                </section>

                <div className="mock-ribbon absolute left-[35px] top-[330px] z-10 w-[602px] max-w-[calc(100%-74px)]">
                  <h2 className="flex h-5 w-[395px] max-w-full items-center font-outfit text-[16px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                    Career Outlook &amp; Earning Value Unlocked
                  </h2>
                  <p className="flex h-5 w-[382px] max-w-full items-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
                    Illustrative — a typical progression for this direction
                  </p>
                  <ol className="mt-[50px] flex h-[355px] w-[557px] max-w-full flex-col justify-between">
                    {STAGES.map((stage, index) => {
                      const isLast = index === STAGES.length - 1;
                      return (
                        <li key={stage.title} className="relative flex min-h-0 flex-1 items-start gap-[14px]">
                          <div className="relative flex h-full w-[54.43px] shrink-0 flex-col items-center">
=======
                </div>

                <div className="mt-6 h-0 w-full border-t-[0.67px] border-dash-card-divider" aria-hidden />

                {path.whyThisPath && (
                  <div className="mt-4 flex flex-col gap-1">
                    <p className="font-outfit text-[14px] text-dash-text-role">The reason this fits you</p>
                    <p className="brand-gradient-text font-outfit text-[13px] font-normal leading-5">
                      {path.whyThisPath}
                    </p>
                  </div>
                )}

                <div className="mt-6 h-0 w-full border-t-[0.67px] border-dash-card-divider" aria-hidden />

                <div className="mock-ribbon mt-6">
                  <h2 className="flex h-5 w-full max-w-full items-center font-outfit text-[16px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                    Career Outlook &amp; Earning Value Unlocked
                  </h2>
                  <p className="flex h-5 w-full max-w-full items-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
                    Illustrative — a typical progression for this direction
                  </p>
                  <ol className="mt-[34px] flex w-full flex-col gap-[34px]">
                    {STAGES.map((stage, index) => {
                      const isLast = index === STAGES.length - 1;
                      return (
                        <li key={stage.title} className="relative flex items-start gap-[14px]">
                          <div className="relative flex w-[54.43px] shrink-0 flex-col items-center self-stretch">
>>>>>>> f3ce84d4e8224b4bb83286be8ba8afde39d13751
                            <TimelineNode id={`timeline-node-${index}`} />
                            {!isLast && (
                              <span className="absolute left-1/2 top-[54.43px] z-0 h-[34px] w-[2px] -translate-x-1/2" aria-hidden>
                                <svg width="2" height="34" viewBox="0 0 2 34" fill="none" className="block">
                                  <line x1="1" y1="0" x2="1" y2="34" stroke="#707374" strokeWidth="2" strokeDasharray="3 3" />
                                </svg>
                              </span>
                            )}
                          </div>
                          <div className="flex min-w-0 flex-1 items-start justify-between gap-4 pt-[14px]">
                            <div className="min-w-0">
                              <p className="font-outfit text-[16px] font-semibold leading-5 tracking-normal text-white">
                                {stage.title}
                              </p>
                              <p className="mt-1 font-outfit text-[14px] font-normal leading-5 tracking-normal text-dash-text-role">
                                {stage.subtitle}
                              </p>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>

              <section className="mock-ribbon relative flex h-[267px] w-full animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[35px] pb-6 pt-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="flex h-5 w-[369px] max-w-full items-center font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                    Decision Point (Stage 2)
                  </h2>
                  <span
                    className="inline-flex h-9 w-[125px] shrink-0 items-center justify-center rounded-full border border-transparent"
                    style={{
                      backgroundImage:
                        'linear-gradient(var(--color-dash-insight-badge-bg), var(--color-dash-insight-badge-bg)), linear-gradient(90deg, #6B38D4 0.71%, #BAA2FF 81.74%)',
                      backgroundOrigin: 'border-box',
                      backgroundClip: 'padding-box, border-box',
                    }}
                  >
                    <span className="flex h-[34px] w-[99px] items-center justify-center text-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-insight-purple">
                      Coming Later
                    </span>
                  </span>
                </div>
                <div className="relative mt-[18px] flex min-h-[64px] items-center gap-4 pl-[87px]">
                  <span className="absolute left-0 top-0 flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-dash-tag-purple-bg" aria-hidden>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/alt-route.png" alt="" width={32} height={32} className="h-8 w-8 object-contain" />
                  </span>
                  <p className="flex h-[53px] w-[432px] max-w-full items-center font-outfit text-[16px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
                    In Stage 2, you will be choosing your direction based on your strengths &amp; interests
                  </p>
                </div>

                <div className="mt-4 h-0 w-[602px] max-w-full border-t-[0.67px] border-dash-card-divider" aria-hidden />

                <p className="mt-3 flex h-[53px] w-[573px] max-w-full items-center font-outfit text-[14px] font-normal leading-[25px] tracking-normal text-dash-text-role">
                  You can become a Technical Expert (Stay IC) or move into people leadership (Engineering Manager). We will help you decide when the time is right.
                </p>
              </section>
            </div>

            <div className="flex min-w-0 w-full flex-col gap-6">
              <section className="mock-ribbon relative flex h-[492px] w-full animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[37px] pb-6 pt-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <h2 className="flex h-5 w-[237px] max-w-full items-center font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                  Commitment Required
                </h2>
                <div className="mt-4 grid min-h-0 grid-cols-1 gap-[19.5px] sm:grid-cols-2">
                  {COMMITMENTS.map((item) => (
                    <div
                      key={item.label}
                      className="relative flex h-[128px] w-full flex-col rounded-[21.47px] border-[0.36px] border-dash-card-border bg-dash-commitment-tile-bg shadow-[0px_0px_10.74px_0px_rgba(0,0,0,0.08)]"
                    >
                      <p className="absolute left-[19px] top-[26px] flex h-4 w-[222.22px] max-w-[calc(100%-38px)] items-center font-outfit text-[24px] font-medium leading-[14.31px] tracking-normal text-brand-green">
                        {item.value}
                      </p>
                      <p className="absolute left-[20.71px] top-[57px] flex h-4 w-[242.23px] max-w-[calc(100%-40px)] items-center font-outfit text-[16px] font-medium leading-[14.31px] tracking-normal text-auth-text">
                        {item.label}
                      </p>
                      <p className="absolute left-[21.02px] top-[79px] flex h-[22px] w-[260.52px] max-w-[calc(100%-42px)] items-center font-outfit text-[14px] font-normal leading-[19px] tracking-normal text-dash-text-body-muted">
                        {item.detail}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="mt-auto mb-6 flex h-[62px] w-[608.11px] max-w-full items-center gap-2 rounded-[15px] bg-dash-ai-badge-alt-bg px-4">
                  <svg viewBox="0 0 24 24" fill="none" className="h-[28.71px] w-[28.71px] shrink-0" aria-hidden>
                    <defs>
                      <linearGradient id="rise-icon-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#0B9BC1" />
                        <stop offset="100%" stopColor="#16F3A2" />
                      </linearGradient>
                    </defs>
                    <path d="M3.5 17.5l5.5-5.5 3.5 3.5L20 8" stroke="url(#rise-icon-grad)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M14.5 8H20v5.5" stroke="url(#rise-icon-grad)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <div className="flex min-w-0 flex-col justify-center">
                    <p className="flex h-6 w-[443.52px] max-w-full items-center whitespace-nowrap font-outfit text-[16px] font-normal leading-5 tracking-normal text-auth-text">
                      Consistent small steps compound into big outcomes
                    </p>
                    <p className="flex h-6 w-[443.52px] max-w-full items-center whitespace-nowrap font-outfit text-[12px] font-light leading-5 tracking-normal text-dash-text-muted-alt">
                      Stay consistent and this path is very achievable
                    </p>
                  </div>
                </div>
              </section>

              <section className="mock-ribbon relative flex h-[176px] w-full animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[37px] pb-6 pt-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <h2 className="flex h-5 w-[237px] max-w-full items-center font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                  Skills you will build
                </h2>
                <div className="mt-[18px] flex flex-wrap gap-2">
                  {SKILLS.map((skill) => (
                    <SkillTag key={skill} label={skill} />
                  ))}
                </div>
              </section>

              <section className="mock-ribbon relative flex h-[343px] w-full animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[37px] pb-6 pt-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <h2 className="flex h-5 w-[237px] max-w-full items-center font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                  Things to know
                </h2>
                <ul className="mt-4 space-y-3">
                  {THINGS_TO_KNOW.map((item) => (
                    <li key={item} className="flex gap-2.5 font-outfit text-[14px] leading-relaxed text-dash-text-dim">
                      <span className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-dash-text-muted-alt" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>

                <div
                  className="absolute left-[37px] top-[229px] flex h-[72px] w-[607px] max-w-[calc(100%-74px)] flex-col justify-start gap-[10.79px] rounded-[13.49px] border-[0.67px] border-transparent pb-[16.18px] pl-[26.55px] pr-[26.54px] pt-1.5"
                  style={{
                    backgroundImage:
                      'linear-gradient(var(--color-dash-view-profile-bg), var(--color-dash-view-profile-bg)), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                    backgroundOrigin: 'border-box',
                    backgroundClip: 'padding-box, border-box',
                  }}
                >
                  <p className="flex h-[33px] w-[106px] items-center justify-center whitespace-nowrap text-center font-outfit text-[16px] font-normal leading-[32.36px] tracking-normal text-auth-text">
                    AI Impact: Low
                  </p>
                  <p className="-mt-3 flex h-5 w-[348px] max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
                    This is role resilient. AI tools to adopt are listed inside.
                  </p>
                </div>
              </section>
            </div>
          </div>

          <section className="relative isolate mt-6 flex h-[399px] w-full animate-fade-up flex-col overflow-hidden rounded-[40px] bg-dash-card-bg px-6 py-8 lg:px-8">
            <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[40px]" aria-hidden>
              <PerspectiveGrid className="absolute inset-0 h-full w-full scale-110" />
              <div className="absolute left-1/2 top-[92px] h-[215px] w-[215px] -translate-x-1/2 rounded-full bg-dash-match-badge-bg opacity-100 blur-[100px]" />
            </div>
            <h2 className="relative z-10 text-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-auth-text">
              What Happens Next
            </h2>
            <div className="relative z-10 mx-auto mt-14 w-full max-w-[1222px]">
              <ol className="relative z-10 flex h-[179px] w-full justify-between">
                {NEXT_STEPS.map((step, index) => (
                  <li key={step.title} className="relative flex h-[179px] w-[190px] max-w-[18%] flex-col items-center text-center sm:max-w-none">
                    {index < NEXT_STEPS.length - 1 && (
                      <span className="pointer-events-none absolute left-[calc(50%+38px)] top-[37px] z-0 hidden h-[2px] w-[171px] lg:block" aria-hidden>
                        <svg width="171" height="2" viewBox="0 0 171 2" fill="none" className="block">
                          <line x1="0" y1="1" x2="171" y2="1" stroke="#707374" strokeWidth="2" strokeDasharray="3 3" />
                        </svg>
                      </span>
                    )}
                    <span className="relative z-10 flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg">
                      <NextStepIcon icon={step.icon} />
                    </span>
                    <p className="mt-3 font-outfit text-[14px] font-medium text-white">{step.title}</p>
                    <p className="mt-1 w-[190px] max-w-full text-center font-outfit text-[16px] font-light leading-5 tracking-normal text-dash-text-description">
                      {step.subtitle}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

export default function TrajectoryDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-dash-header-bg">
          <p className="text-sm text-dash-text-faint">Loading trajectory…</p>
        </div>
      }
    >
      <TrajectoryDetailContent />
    </Suspense>
  );
}
