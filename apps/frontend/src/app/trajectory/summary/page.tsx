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
      <div className="min-h-screen bg-base px-6 py-10">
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
      <div className="min-h-screen bg-base flex flex-col items-center justify-center px-6">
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

  return (
    <div className="min-h-screen bg-base px-6 py-10">
      <div className="mx-auto max-w-3xl">

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 mb-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <p className="text-xs text-zinc-500 uppercase tracking-widest mb-1">Selected Trajectory</p>
              <h1 className="text-xl font-bold text-white">{tr.pathName}</h1>
            </div>
            <div className="text-right shrink-0">
              <p className="text-3xl font-bold text-accent-cyan">{tr.matchScorePct}%</p>
              <p className="text-[10px] text-zinc-500">match</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <div>
              <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-0.5">ROI</p>
              <p className="text-white font-medium">{tr.roiIndicator}</p>
            </div>
            <div>
              <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-0.5">Salary</p>
              <p className="text-white font-medium">₹{tr.salaryLpa} LPA</p>
            </div>
            <div>
              <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-0.5">Timeline</p>
              <p className="text-white font-medium">{tr.timelineLabel}</p>
            </div>
            <div>
              <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-0.5">Skill gaps</p>
              <p className="text-white font-medium">{tr.stats.totalSkills - tr.stats.skillsAcquired}</p>
            </div>
          </div>
        </div>

        <div className="mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-white">Trajectory Stages</h2>
            <button
              onClick={() => router.push('/trajectory/refine')}
              className="text-xs text-accent-cyan hover:underline"
            >
              Refine Trajectory →
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {tr.stages.map((stage, i) => {
              const colorClass = STAGE_COLORS[i % STAGE_COLORS.length] ?? STAGE_COLORS[0];
              const labelColor = STAGE_LABEL_COLORS[i % STAGE_LABEL_COLORS.length] ?? STAGE_LABEL_COLORS[0];
              return (
                <div
                  key={stage.id}
                  className={`bg-zinc-900 border rounded-xl p-4 ${colorClass}`}
                >
                  <p className={`text-[10px] font-bold uppercase tracking-widest mb-1 ${labelColor}`}>
                    STAGE {stage.number}
                  </p>
                  <h3 className="text-sm font-semibold text-white mb-1">{stage.name}</h3>
                  <p className="text-[10px] text-zinc-500">{stage.timelineLabel}</p>
                  <p className="text-[10px] text-zinc-500">{stage.milestoneCount} milestones</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mb-8">
          <h2 className="text-base font-bold text-white mb-4">Detailed Insights</h2>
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
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/60 rounded-xl">
                <p className="text-2xl mb-2">🔒</p>
                <p className="text-sm font-semibold text-white text-center px-4">
                  {tr.upgradeCtaText || 'Upgrade to unlock detailed skill gaps and ROI projections'}
                </p>
                <button
                  onClick={() => router.push('/pricing?from=summary')}
                  className="mt-4 px-5 py-2 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90 text-sm"
                >
                  View Plans
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => router.push('/pricing?from=summary')}
            className="flex-1 py-3 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90 text-sm"
          >
            View Plans
          </button>
          <button
            onClick={() => router.push('/rise')}
            className="flex-1 py-3 border border-zinc-700 text-zinc-300 rounded-xl hover:border-zinc-500 text-sm"
          >
            Continue with Discover
          </button>
          <button
            onClick={() => router.push('/trajectory/options')}
            className="flex-1 py-3 border border-zinc-700 text-zinc-300 rounded-xl hover:border-zinc-500 text-sm"
          >
            Choose Different Trajectory
          </button>
        </div>
      </div>
    </div>
  );
}
