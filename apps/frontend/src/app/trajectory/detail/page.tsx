'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { TrajectoryCompareOverlay } from '@/components/ui/TrajectoryCompareOverlay';
import { config } from '@/config';
import { RISE_HOME_URL } from '@/lib/auth-redirect';
import { authedFetch } from '@/lib/authed-fetch';
import { useAuth } from '@/lib/clerk-react';
import { formatLearningInvestment, formatSalaryLpa, pathSourceBadge } from '@/lib/trajectory-card-display';
import {
  fetchTrajectorySummary,
  type TrajectoryPathOption,
  type TrajectorySummary,
} from '@/lib/trajectory-paths';
import { pollTrajectoryStatus } from '@/lib/trajectory-polling';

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

function ProfileFitRing({ pct }: { pct?: number }) {
  const size = 112;
  const stroke = 10;
  const center = size / 2;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const hasScore = typeof pct === 'number';
  const offset = hasScore ? circumference * (1 - pct / 100) : circumference;
  const angleRad = hasScore ? ((-90 + (pct / 100) * 360) * Math.PI) / 180 : ((-90 * Math.PI) / 180);
  const knobX = center + radius * Math.cos(angleRad);
  const knobY = center + radius * Math.sin(angleRad);

  return (
    <div
      className="relative flex h-[127px] w-[118.45px] shrink-0 items-center justify-center"
      aria-label={hasScore ? `${pct}% Profile Fit` : 'Profile Fit'}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute" aria-hidden>
        <defs>
          <linearGradient id="fit-ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0B9BC1" />
            <stop offset="100%" stopColor="#16F3A2" />
          </linearGradient>
        </defs>
        <circle cx={center} cy={center} r={radius} fill="none" stroke="#313639" strokeWidth={stroke} />
        {hasScore && (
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
        )}
        {hasScore && (
          <>
            <circle cx={knobX} cy={knobY} r="9" fill="#FFFFFF" />
            <circle cx={knobX} cy={knobY} r="6" fill="url(#fit-ring-gradient)" />
          </>
        )}
      </svg>
      {hasScore && (
        <span className="absolute left-[28px] top-[34px] z-10 flex h-[34.88px] w-[61.86px] items-center justify-center text-center font-outfit text-[28px] font-normal leading-none tracking-[-0.04em] text-dash-fit-pct-text">
          {pct}%
        </span>
      )}
      <span
        className={`absolute z-10 flex h-[14px] w-[51px] items-center justify-center text-center font-outfit text-[12px] font-normal leading-[13.58px] tracking-normal text-dash-text-role ${
          hasScore ? 'left-[33px] top-[70px]' : 'left-[33px] top-[52px]'
        }`}
      >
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
  const { getToken } = useAuth();

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [path, setPath] = useState<TrajectoryPathOption | null>(null);
  const [allPaths, setAllPaths] = useState<TrajectoryPathOption[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [proceeding, setProceeding] = useState(false);
  const [summary, setSummary] = useState<TrajectorySummary | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      // D199: once a trajectory is committed, GET /api/trajectory/paths stops
      // returning the original path list at all, so this page (with or
      // without a ?id=) fell through to a dead-end "couldn't find that
      // trajectory" instead of sending the user to their real roadmap —
      // mirrors the same already_committed check /trajectory/matches already
      // has. Runs before the pathId check below (not nested inside it), so it
      // also covers the bare /trajectory/detail case with no id at all. A
      // brand-new onboarding user reviewing an option they haven't selected
      // yet gets a status other than 'complete' here, so they're unaffected
      // and fall through to the normal not_found/fetch logic exactly as
      // before. Fails open (falls through) on a token or network error, same
      // as the existing guard.
      let token: string | null = null;
      try {
        token = await getToken();
      } catch {
        /* handled by the normal not_found/fetch logic below */
      }
      if (token) {
        try {
          const outcome = await pollTrajectoryStatus(token, { maxAttempts: 1, firstDelayMs: 0, signal: ac.signal });
          if (outcome === 'complete') {
            router.replace(RISE_HOME_URL);
            return;
          }
        } catch {
          if (ac.signal.aborted) return;
          /* network hiccup on the status check — fall through below */
        }
      }
      if (ac.signal.aborted) return;
      if (!pathId) {
        setLoadState('not_found');
        return;
      }
      try {
        const [pathsRes, summaryResult] = await Promise.all([
          authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/paths`, { signal: ac.signal }),
          fetchTrajectorySummary(pathId, ac.signal).catch(() => ({ summary: null })),
        ]);
        if (!pathsRes.ok) throw new Error(`paths_${pathsRes.status}`);
        const data = (await pathsRes.json()) as { paths?: TrajectoryPathOption[] };
        const paths = data.paths ?? [];
        if (ac.signal.aborted) return;
        setAllPaths(paths);
        const found = paths.find((p) => p.id === pathId) ?? null;
        if (!found) {
          setLoadState('not_found');
          return;
        }
        setPath(found);
        setSummary(summaryResult.summary);
        setLoadState('ready');
      } catch {
        if (ac.signal.aborted) return;
        setLoadState('error');
      }
    })();
    return () => ac.abort();
  }, [pathId, getToken, router]);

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
        <Link href="/trajectory/matches" className="text-sm font-medium text-brand-green underline">
          Back to your matches
        </Link>
      </div>
    );
  }

  if (!path) return null;

  const isCurated = pathSourceBadge(path) === 'curated';

  return (
    <div className="relative min-h-screen bg-dash-header-bg">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[933px] top-[910px] h-[765px] w-[765px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        <div className="absolute left-[-65px] top-[571px] h-[553px] w-[553px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
      </div>

      <TrajectoryCompareOverlay
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        paths={allPaths}
        currentPathId={path.id}
      />

      <div className="relative mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <header className="animate-fade-up flex flex-col gap-4 pt-[53px] lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-auth-text">
                {path.pathName}
              </h1>
              {isCurated ? (
                <span className="inline-flex h-[26px] w-[75px] shrink-0 items-center justify-center rounded-[8.09px] bg-dash-tag-purple-bg">
                  <span className="flex h-[17px] w-[53px] items-center justify-center text-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-tag-purple-text">
                    Curated
                  </span>
                </span>
              ) : (
                <span
                  className="inline-flex h-[26px] w-[89px] shrink-0 items-center justify-center rounded-[8.09px]"
                  style={{ background: 'linear-gradient(90deg, #0B9BC1 1.1%, #052E1F 101.2%)' }}
                >
                  <span className="flex h-[17px] items-center justify-center whitespace-nowrap text-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-white">
                    AI Assisted
                  </span>
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <p className="font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
                {summary
                  ? `${summary.header.trackLabel} | ${summary.header.stageCount} Stages | Typically ${summary.header.typicalTimelineLabel}`
                  : `Typically ${path.timelineLabel}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
            {allPaths.length > 1 && (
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
            )}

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
              <div className="relative flex w-full animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
                  <ProfileFitRing pct={path.matchScorePct} />
                  <div className="grid min-w-[240px] flex-1 grid-cols-2 gap-x-6 gap-y-3">
                    <div>
                      <p className="font-outfit text-[14px] text-dash-text-role">Salary</p>
                      <p className="mt-1 whitespace-nowrap font-outfit text-[16px] font-light text-auth-text">
                        {formatSalaryLpa(path.salaryLpa)}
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
                    <div>
                      <p className="font-outfit text-[14px] text-dash-text-role">Stages</p>
                      <p className="mt-1 font-outfit text-[16px] font-light text-auth-text">
                        {summary ? summary.header.stageCount : '—'}
                      </p>
                    </div>
                  </div>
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

                {summary && summary.careerOutlook.nodes.length > 0 && (
                  <>
                    <div className="mt-6 h-0 w-full border-t-[0.67px] border-dash-card-divider" aria-hidden />

                    <div className="mt-6">
                      <h2 className="flex h-5 w-full max-w-full items-center font-outfit text-[16px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                        Career Outlook &amp; Earning Value Unlocked
                      </h2>
                      <p className="flex h-5 w-full max-w-full items-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
                        {summary.careerOutlook.caption}
                      </p>
                      <ol className="mt-[34px] flex w-full flex-col gap-[34px]">
                        {summary.careerOutlook.nodes.map((node, index) => {
                          const isLast = index === summary.careerOutlook.nodes.length - 1;
                          const subtitle = [
                            node.timelineLabel,
                            node.milestoneCount ? `${node.milestoneCount} milestones` : null,
                            // node.salaryLpaLabel — hidden (QA report): this figure comes from the
                            // matched catalog trajectory's static start/stage salary, never the
                            // user's real profile (no salary is ever collected), so it can show a
                            // number far off from someone's actual experience/market rate. Re-enable
                            // once the AI-side source is fixed to be personalized or removed.
                          ]
                            .filter(Boolean)
                            .join(' | ');
                          return (
                            <li key={`${node.label}-${index}`} className="relative flex items-start gap-[14px]">
                              <div className="relative flex w-[54.43px] shrink-0 flex-col items-center self-stretch">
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
                                    {node.label} — {node.roleTitle}
                                  </p>
                                  {subtitle && (
                                    <p className="mt-1 font-outfit text-[14px] font-normal leading-5 tracking-normal text-dash-text-role">
                                      {subtitle}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  </>
                )}
              </div>

              {summary && summary.decisionPoints.length > 0 && summary.decisionPoints.map((dp) => (
              <section key={dp.afterStage} className="relative flex h-[267px] w-full animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[35px] pb-6 pt-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="flex h-5 w-[369px] max-w-full items-center font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                    Decision Point (Stage {dp.afterStage})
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
                      {dp.badge}
                    </span>
                  </span>
                </div>
                <div className="relative mt-[18px] flex min-h-[64px] items-center gap-4 pl-[87px]">
                  <span className="absolute left-0 top-0 flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-dash-tag-purple-bg" aria-hidden>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/images/alt-route.png" alt="" width={32} height={32} className="h-8 w-8 object-contain" />
                  </span>
                  <p className="flex h-[53px] w-[432px] max-w-full items-center font-outfit text-[16px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
                    {dp.summary}
                  </p>
                </div>
              </section>
              ))}
            </div>

            <div className="flex min-w-0 w-full flex-col gap-6">
              {!summary && (
                <section className="flex h-[176px] w-full flex-col items-center justify-center rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-8 text-center">
                  <p className="font-outfit text-[14px] text-dash-text-faint">
                    A detailed outlook isn&apos;t available for this trajectory yet.
                  </p>
                </section>
              )}
              {summary && (
              <section className="relative flex min-h-[492px] w-full animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[37px] pb-6 pt-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <h2 className="flex h-5 w-[237px] max-w-full items-center font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                  Commitment Required
                </h2>
                <div className="mt-4 grid min-h-0 grid-cols-1 gap-[19.5px] sm:grid-cols-2">
                  {[
                    { value: formatLearningInvestment(summary.commitment.learningInvestmentLabel), label: 'Learning Investment', detail: summary.commitment.learningInvestmentCaption },
                    { value: summary.commitment.averageTimelineLabel, label: 'Average Timeline', detail: summary.commitment.averageTimelineCaption },
                    { value: summary.commitment.weeklyEffortLabel, label: 'Weekly Effort', detail: summary.commitment.weeklyEffortCaption },
                    { value: summary.commitment.successRateLabel, label: 'Success Rate', detail: summary.commitment.successRateCaption },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="flex min-h-[128px] w-full flex-col justify-center gap-1 rounded-[21.47px] border-[0.36px] border-dash-card-border bg-dash-commitment-tile-bg px-5 py-4 shadow-[0px_0px_10.74px_0px_rgba(0,0,0,0.08)]"
                    >
                      <p className="font-outfit text-[24px] font-medium leading-tight tracking-normal text-brand-green">
                        {item.value}
                      </p>
                      <p className="font-outfit text-[16px] font-medium leading-tight tracking-normal text-auth-text">
                        {item.label}
                      </p>
                      <p className="font-outfit text-[14px] font-normal leading-[19px] tracking-normal text-dash-text-body-muted">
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
                      {summary.commitment.footerNote}
                    </p>
                  </div>
                </div>
              </section>
              )}

              {summary && summary.skillsYouWillBuild.length > 0 && (
              <section className="relative flex min-h-[176px] w-full animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[37px] pb-6 pt-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <h2 className="flex h-5 w-[237px] max-w-full items-center font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                  Skills you will build
                </h2>
                <div className="mt-[18px] flex flex-wrap gap-2">
                  {summary.skillsYouWillBuild.map((skill) => (
                    <SkillTag key={skill.name} label={skill.name} />
                  ))}
                </div>
              </section>
              )}

              {summary && (
              <section className="relative flex min-h-[343px] w-full animate-fade-up flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[37px] pb-6 pt-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
                <h2 className="flex h-5 w-[237px] max-w-full items-center font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-auth-text">
                  Things to know
                </h2>
                <ul className="mt-4 space-y-3">
                  {summary.thingsToKnow.bullets.map((item) => (
                    <li key={item} className="flex gap-2.5 font-outfit text-[14px] leading-relaxed text-dash-text-dim">
                      <span className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-dash-text-muted-alt" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>

                <div
                  className="mt-4 flex min-h-[72px] w-full flex-col justify-start gap-[10.79px] rounded-[13.49px] border-[0.67px] border-transparent pb-[16.18px] pl-[26.55px] pr-[26.54px] pt-1.5"
                  style={{
                    backgroundImage:
                      'linear-gradient(var(--color-dash-view-profile-bg), var(--color-dash-view-profile-bg)), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                    backgroundOrigin: 'border-box',
                    backgroundClip: 'padding-box, border-box',
                  }}
                >
                  <p className="flex h-[33px] items-center whitespace-nowrap text-center font-outfit text-[16px] font-normal capitalize leading-[32.36px] tracking-normal text-auth-text">
                    AI Impact: {summary.thingsToKnow.aiImpact.level}
                  </p>
                  <p className="-mt-3 w-full max-w-full font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
                    {summary.thingsToKnow.aiImpact.summary}
                  </p>
                </div>
              </section>
              )}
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
