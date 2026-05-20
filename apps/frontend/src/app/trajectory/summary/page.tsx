'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

interface SkillRef {
  name: string;
  status: string;
}

interface Milestone {
  id: string;
  name: string;
  description: string;
  status: string;
}

interface Stage {
  id: string;
  number: number;
  name: string;
  timelineLabel: string;
  milestoneCount: number;
  skills: SkillRef[];
  milestones: Milestone[];
}

interface SkillGap {
  name: string;
  criticality: string;
}

interface YearProjection {
  label: string;
  salaryLpa: number;
  growthPct: number;
}

interface TrajectoryStats {
  totalSkills: number;
  skillsAcquired: number;
  totalMilestones: number;
  milestonesDone: number;
  estCompletionMonths: number;
}

interface Trajectory {
  id: string;
  pathName: string;
  matchScorePct: number;
  roiIndicator: string;
  salaryLpa: string;
  timelineLabel: string;
  stats: TrajectoryStats;
  stages: Stage[];
  detailedInsights?: {
    skillGaps: SkillGap[];
    yearByYear: YearProjection[];
  };
  isGated: boolean;
  upgradeCtaText: string;
}

interface TrajectoryResponse {
  trajectory: Trajectory;
  refinementStatus: unknown;
  userPlan: string;
}

const STAGE_COLORS = [
  'text-accent-cyan border-accent-cyan/30 bg-accent-cyan/10',
  'text-accent-purple border-accent-purple/30 bg-accent-purple/10',
  'text-amber-400 border-amber-400/30 bg-amber-400/10',
  'text-green-400 border-green-400/30 bg-green-400/10',
];

const STAGE_LABEL_COLORS = ['text-accent-cyan', 'text-accent-purple', 'text-amber-400', 'text-green-400'];

const CRITICALITY_COLORS: Record<string, string> = {
  critical: 'text-red-400',
  important: 'text-amber-400',
  nice_to_have: 'text-zinc-400',
  'nice to have': 'text-zinc-400',
};

function criticalityLabel(c: string): string {
  if (c === 'critical') return 'Critical';
  if (c === 'important') return 'Important';
  return 'Nice to have';
}

function SkeletonCard() {
  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 animate-pulse">
      <div className="h-4 bg-zinc-700 rounded w-2/3 mb-3" />
      <div className="h-3 bg-zinc-700 rounded w-1/2 mb-2" />
      <div className="h-3 bg-zinc-700 rounded w-3/4" />
    </div>
  );
}

export default function TrajectorySummaryPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const [trajectory, setTrajectory] = useState<Trajectory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();

    void (async () => {
      try {
        const token = await getToken();
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: ac.signal,
        });
        if (ac.signal.aborted) return;
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          setError(j.error ?? `Request failed (${res.status})`);
          setLoading(false);
          return;
        }
        const data = (await res.json()) as TrajectoryResponse;
        setTrajectory(data.trajectory);
        setLoading(false);
      } catch {
        if (!ac.signal.aborted) {
          setError('Could not load trajectory.');
          setLoading(false);
        }
      }
    })();

    return () => ac.abort();
  }, [isLoaded, isSignedIn, getToken]);

  if (!isLoaded || loading) {
    return (
      <div className="flex-1 px-6 py-10">
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-8 bg-zinc-800 rounded w-1/2 animate-pulse mb-6" />
          <SkeletonCard />
          <div className="grid grid-cols-2 gap-4">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </div>
      </div>
    );
  }

  if (error || !trajectory) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6">
        <p className="text-sm text-red-400 mb-4">{error ?? 'No trajectory found.'}</p>
        <button
          onClick={() => router.push('/trajectory/options')}
          className="px-6 py-3 border border-zinc-700 text-zinc-300 rounded-xl hover:border-zinc-500"
        >
          Choose a Trajectory
        </button>
      </div>
    );
  }

  const tr = trajectory;
  const isGated = tr.isGated;
  const skillGapCount = tr.stats.totalSkills - tr.stats.skillsAcquired;

  return (
    <div className="px-6 py-10">
      <div className="mx-auto max-w-3xl space-y-6">

        {/* Hero card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
          <div className="px-6 py-5">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <p className="text-[11px] text-zinc-600 uppercase tracking-widest mb-1.5">Selected Trajectory</p>
                <h1 className="text-2xl font-bold text-white leading-tight">{tr.pathName}</h1>
              </div>
              <div className="text-right shrink-0">
                <p className="text-4xl font-bold text-accent-cyan leading-none">{tr.matchScorePct}%</p>
                <p className="text-[10px] text-zinc-500 mt-1">match score</p>
              </div>
            </div>

            {/* Key metrics */}
            <div className="grid grid-cols-4 gap-3">
              {[
                { label: 'ROI', value: tr.roiIndicator },
                { label: 'Salary', value: `₹${tr.salaryLpa} LPA` },
                { label: 'Timeline', value: tr.timelineLabel },
                { label: 'Skill Gaps', value: String(skillGapCount) },
              ].map(m => (
                <div key={m.label} className="bg-zinc-800/60 rounded-xl px-3 py-2.5 text-center">
                  <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-1">{m.label}</p>
                  <p className="text-sm font-bold text-white">{m.value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Progress row */}
          {tr.stats.totalMilestones > 0 && (
            <div className="border-t border-zinc-800 px-6 py-3 flex items-center gap-6">
              <div className="flex-1">
                <div className="flex justify-between text-[10px] text-zinc-600 mb-1">
                  <span>Milestones</span>
                  <span>{tr.stats.milestonesDone}/{tr.stats.totalMilestones}</span>
                </div>
                <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-accent-cyan rounded-full"
                    style={{ width: `${(tr.stats.milestonesDone / tr.stats.totalMilestones) * 100}%` }}
                  />
                </div>
              </div>
              {tr.stats.totalSkills > 0 && (
                <div className="flex-1">
                  <div className="flex justify-between text-[10px] text-zinc-600 mb-1">
                    <span>Skills</span>
                    <span>{tr.stats.skillsAcquired}/{tr.stats.totalSkills}</span>
                  </div>
                  <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-accent-purple rounded-full"
                      style={{ width: `${(tr.stats.skillsAcquired / tr.stats.totalSkills) * 100}%` }}
                    />
                  </div>
                </div>
              )}
              {tr.stats.estCompletionMonths > 0 && (
                <p className="text-[10px] text-zinc-600 shrink-0">
                  ~{tr.stats.estCompletionMonths} mo to complete
                </p>
              )}
            </div>
          )}
        </div>

        {/* Stages */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-white">Trajectory Stages</h2>
            <button
              onClick={() => router.push('/trajectory/refine')}
              className="text-xs text-zinc-500 hover:text-accent-cyan transition-colors"
            >
              Refine Trajectory →
            </button>
          </div>
          <div className="space-y-2">
            {tr.stages.map((stage, i) => {
              const labelColor = STAGE_LABEL_COLORS[i % STAGE_LABEL_COLORS.length] ?? STAGE_LABEL_COLORS[0];
              const borderColor = ['border-accent-cyan/25', 'border-accent-purple/25', 'border-amber-400/25', 'border-green-400/25'][i % 4];
              return (
                <div
                  key={stage.id}
                  className={`bg-zinc-900 border ${borderColor} rounded-xl px-5 py-4 flex items-center gap-4`}
                >
                  <div className={`text-[10px] font-bold uppercase tracking-widest ${labelColor} w-14 shrink-0`}>
                    Stage {stage.number}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-semibold text-white truncate">{stage.name}</h3>
                    <div className="flex items-center gap-3 mt-0.5">
                      {stage.timelineLabel && (
                        <span className="text-[11px] text-zinc-500">{stage.timelineLabel}</span>
                      )}
                      <span className="text-[11px] text-zinc-600">
                        {stage.milestoneCount} milestone{stage.milestoneCount !== 1 ? 's' : ''}
                      </span>
                      {stage.skills.length > 0 && (
                        <span className="text-[11px] text-zinc-600">{stage.skills.length} skills</span>
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-700 shrink-0">
                    Not started
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Detailed Insights */}
        <div>
          <h2 className="text-sm font-bold text-white mb-3">Detailed Insights</h2>
          <div className="relative">
            <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 ${isGated ? 'blur-sm pointer-events-none select-none' : ''}`}>
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
                <h3 className="text-sm font-bold text-white mb-3">Skill Gap Analysis</h3>
                {tr.detailedInsights?.skillGaps.length ? (
                  <ul className="space-y-2">
                    {tr.detailedInsights.skillGaps.map((gap, i) => (
                      <li key={i} className="flex items-center justify-between text-xs">
                        <span className="text-zinc-300">{gap.name}</span>
                        <span className={CRITICALITY_COLORS[gap.criticality.toLowerCase()] ?? 'text-zinc-400'}>
                          {criticalityLabel(gap.criticality.toLowerCase())}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-zinc-500">No skill gap data available.</p>
                )}
              </div>
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
                <h3 className="text-sm font-bold text-white mb-3">Year-by-Year ROI</h3>
                {tr.detailedInsights?.yearByYear.length ? (
                  <ul className="space-y-2">
                    {tr.detailedInsights.yearByYear.map((yr, i) => (
                      <li key={i} className="flex items-center justify-between text-xs">
                        <span className="text-zinc-400">{yr.label}</span>
                        <span className="text-white font-medium">₹{yr.salaryLpa} LPA</span>
                        <span className="text-green-400">+{yr.growthPct}%</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-zinc-500">No projection data available.</p>
                )}
              </div>
            </div>

            {isGated && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/70 rounded-xl backdrop-blur-[2px]">
                <div className="w-10 h-10 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center mb-3">
                  <svg className="w-5 h-5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                </div>
                <p className="text-sm font-semibold text-white text-center px-6 mb-1">
                  {tr.upgradeCtaText || 'Upgrade to Rise for full insights'}
                </p>
                <p className="text-xs text-zinc-500 text-center px-6 mb-4">
                  Skill gap analysis, year-by-year ROI, and more.
                </p>
                <button
                  onClick={() => router.push('/pricing?returnTo=/trajectory/summary')}
                  className="px-5 py-2 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90 text-sm"
                >
                  View Plans
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Bottom CTAs */}
        <div className="border-t border-zinc-800 pt-6 flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => router.push('/pricing?returnTo=/trajectory/summary')}
            className="flex-1 py-3 bg-accent-cyan text-black font-bold rounded-xl hover:opacity-90 text-sm transition-opacity"
          >
            View Plans
          </button>
          <button
            onClick={() => router.push('/rise')}
            className="flex-1 py-3 border border-zinc-700 text-zinc-300 rounded-xl hover:border-zinc-500 hover:text-white text-sm transition-colors"
          >
            Continue with Discover
          </button>
          <button
            onClick={() => router.push('/trajectory/options')}
            className="flex-1 py-3 border border-zinc-700 text-zinc-400 rounded-xl hover:border-zinc-500 hover:text-white text-sm transition-colors"
          >
            Choose Different Trajectory
          </button>
        </div>
      </div>
    </div>
  );
}
