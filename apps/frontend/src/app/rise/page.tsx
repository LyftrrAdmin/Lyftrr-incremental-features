'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAuth, useUser } from '@/lib/clerk-react';
import { config } from '@/config';

type StageSkill = { name: string; status: string };

type Milestone = {
  id: string;
  name: string;
  description: string;
  status: string;
  completionPercent: number;
  careerValueInr: number;
};

type Stage = {
  name: string;
  milestoneCount: number;
  skills: StageSkill[];
  milestones: Milestone[];
  timelineLabel: string;
};

type SkillProgress = {
  skill: string;
  etaLabel: string;
  acquiredPct: number;
};

type ThisWeekAction = {
  action: string;
  stageName: string;
  stageNumber: number;
};

type TrajectoryPayload = {
  trajectory: {
    pathName: string;
    matchScorePct: number;
    roiIndicator: string;
    salaryLpa: string;
    timelineLabel: string;
    trajectoryProgressPct: number;
    trajectoryUpdated: boolean;
    trajectoryUpdateChanges: string[];
    sessionsCount: number;
    stages: Stage[];
    stats: {
      totalSkills: number;
      skillsAcquired: number;
      totalMilestones: number;
      milestonesDone: number;
      estCompletionMonths: number;
    };
    skillProgress: SkillProgress[];
    thisWeekActions: ThisWeekAction[];
    isGated: boolean;
    upgradeCtaText: string | null;
  } | null;
  userPlan: string;
  refinementStatus: {
    canRefine: boolean;
    refinementsRemaining: number;
  };
};

export default function RisePage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const [data, setData] = useState<TrajectoryPayload | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedStages, setExpandedStages] = useState<Set<number>>(new Set());

  function toggleStage(i: number) {
    setExpandedStages(prev => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
  }

  const refreshTrajectory = useCallback(async () => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    setData((await res.json()) as TrajectoryPayload);
  }, [getToken]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void (async () => {
      try {
        const token = await getToken();
        if (!token || ac.signal.aborted) return;
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: ac.signal,
        });
        if (ac.signal.aborted) return;
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          setError(j.error ?? `Request failed (${res.status})`);
          return;
        }
        setData((await res.json()) as TrajectoryPayload);
      } catch {
        if (!ac.signal.aborted) setError('Could not load trajectory.');
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, getToken]);

  async function dismissUpdate() {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/dismiss-update`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 204) {
      setPanelOpen(false);
      await refreshTrajectory();
    }
  }

  if (!isLoaded) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sm text-zinc-500">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sm text-zinc-400">Sign in to view your Rise trajectory.</p>
      </div>
    );
  }

  const userType = (user?.publicMetadata?.userType as 'riser' | 'lifter' | 'both' | undefined) ?? 'riser';
  const firstName = user?.firstName ?? null;

  if (userType === 'lifter') {
    return (
      <div className="px-6 py-10">
        <div className="mx-auto max-w-3xl space-y-8">
          <div>
            <p className="text-[11px] text-zinc-600 uppercase tracking-widest mb-1">Dashboard</p>
            <h1 className="text-2xl font-bold text-white">Hey{firstName ? `, ${firstName}` : ''} 👋</h1>
            <p className="text-sm text-zinc-500 mt-0.5">Welcome to your Lifter dashboard.</p>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-accent-purple/10 border border-accent-purple/20 flex items-center justify-center mx-auto mb-5">
              <svg className="w-6 h-6 text-accent-purple" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            </div>
            <h2 className="text-base font-semibold text-white mb-2">Lifter Dashboard</h2>
            <p className="text-sm text-zinc-500 max-w-xs mx-auto mb-4">
              Your impact goal tracker, mentee pipeline, and session management are coming in the next sprint.
            </p>
            <span className="inline-block text-xs font-semibold text-accent-purple bg-accent-purple/10 border border-accent-purple/20 rounded-lg px-3 py-1.5">
              Coming Soon — Sprint 4
            </span>
          </div>
        </div>
      </div>
    );
  }

  const tr = data?.trajectory;
  const totalMilestones = tr?.stats.totalMilestones ?? 0;
  const showUpdateBanner = Boolean(tr?.trajectoryUpdated) && (tr?.trajectoryUpdateChanges?.length ?? 0) > 0;
  const refinementsRemaining = data?.refinementStatus?.refinementsRemaining ?? null;
  const showRefinementCount = refinementsRemaining !== null && refinementsRemaining < 10;

  return (
    <div className="px-6 py-10">
      <div className="mx-auto max-w-3xl space-y-8">

        {/* Greeting */}
        <div>
          <p className="text-[11px] text-zinc-600 uppercase tracking-widest mb-1">Dashboard</p>
          <h1 className="text-2xl font-bold text-white">
            Hey{firstName ? `, ${firstName}` : ''} 👋
          </h1>
          <p className="text-sm text-zinc-500 mt-0.5">Here&apos;s where you stand today.</p>
          {userType === 'both' && (
            <span className="inline-block mt-2 text-xs font-semibold text-accent-purple bg-accent-purple/10 border border-accent-purple/20 rounded-lg px-2.5 py-1">
              Lifter dashboard coming soon
            </span>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {/* Active trajectory */}
        {tr ? (
          <>
            {/* Trajectory card */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
              {/* Update banner */}
              {showUpdateBanner && (
                <div className="bg-accent-cyan/10 border-b border-accent-cyan/20 px-5 py-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <span className="w-2 h-2 rounded-full bg-accent-cyan animate-pulse shrink-0" />
                    <p className="text-sm text-accent-cyan font-medium">Your trajectory has been updated</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      onClick={() => setPanelOpen(v => !v)}
                      className="text-xs text-accent-cyan underline-offset-2 hover:underline"
                    >
                      {panelOpen ? 'Hide' : 'What changed?'}
                    </button>
                    <button
                      onClick={() => void dismissUpdate()}
                      className="text-xs text-zinc-500 hover:text-white"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {panelOpen && tr.trajectoryUpdateChanges.length > 0 && (
                <div className="border-b border-zinc-800 bg-zinc-950 px-5 py-4">
                  <ul className="space-y-1">
                    {tr.trajectoryUpdateChanges.map((c, i) => (
                      <li key={i} className="text-xs text-zinc-400 flex items-start gap-2">
                        <span className="text-accent-cyan mt-0.5">•</span>
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Trajectory hero */}
              <div className="px-6 pt-5 pb-4">
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div>
                    <p className="text-[11px] text-zinc-600 uppercase tracking-widest mb-1">Active Trajectory</p>
                    <h2 className="text-lg font-bold text-white leading-snug">{tr.pathName}</h2>
                  </div>
                  <Link
                    href="/trajectory/summary"
                    className="shrink-0 text-xs font-semibold text-accent-cyan hover:opacity-80 transition-opacity pt-0.5"
                  >
                    View details →
                  </Link>
                </div>

                {/* Metadata chips */}
                <div className="flex flex-wrap gap-2 mb-4">
                  {tr.matchScorePct > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-cyan bg-accent-cyan/10 border border-accent-cyan/20 rounded-lg px-2.5 py-1">
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {tr.matchScorePct}% match
                    </span>
                  )}
                  {tr.roiIndicator && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 rounded-lg px-2.5 py-1">
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                      </svg>
                      {tr.roiIndicator} ROI
                    </span>
                  )}
                  {tr.salaryLpa && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400 bg-amber-400/10 border border-amber-400/20 rounded-lg px-2.5 py-1">
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      ₹{tr.salaryLpa} LPA
                    </span>
                  )}
                  {tr.timelineLabel && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1">
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {tr.timelineLabel}
                    </span>
                  )}
                </div>

                <div className="flex justify-between text-xs text-zinc-500 mb-1.5">
                  <span>Overall progress</span>
                  <span className={tr.trajectoryProgressPct > 0 ? 'text-accent-cyan font-semibold' : 'text-zinc-600'}>
                    {tr.trajectoryProgressPct}%
                  </span>
                </div>
                <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-accent-cyan to-accent-purple transition-all duration-500"
                    style={{ width: `${Math.max(tr.trajectoryProgressPct, tr.trajectoryProgressPct > 0 ? 4 : 0)}%` }}
                  />
                </div>
              </div>

              {/* Stats row */}
              <div className="grid grid-cols-3 divide-x divide-zinc-800 border-t border-zinc-800">
                {[
                  { label: 'Sessions', value: tr.sessionsCount },
                  { label: 'Stages', value: tr.stages.length },
                  {
                    label: 'Milestones',
                    value: tr.stats.milestonesDone > 0
                      ? `${tr.stats.milestonesDone}/${totalMilestones}`
                      : totalMilestones,
                  },
                ].map((stat) => (
                  <div key={stat.label} className="px-5 py-4 text-center">
                    <p className="text-xl font-bold text-white">{stat.value}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* This week's actions */}
            {tr.thisWeekActions.length > 0 && (
              <div>
                <h2 className="text-sm font-bold text-white mb-3">This Week</h2>
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 overflow-hidden">
                  {tr.thisWeekActions.map((item, i) => (
                    <div key={i} className="px-5 py-4 flex items-start gap-3">
                      <div className="w-5 h-5 rounded-md border border-zinc-700 bg-zinc-800 shrink-0 mt-0.5 flex items-center justify-center">
                        <span className="text-[10px] font-bold text-zinc-500">{i + 1}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-white leading-snug">{item.action}</p>
                        <p className="text-[11px] text-zinc-600 mt-0.5">
                          Stage {item.stageNumber} · {item.stageName}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Skill progress */}
            {/* {tr.skillProgress.length > 0 && (
              <div>
                <h2 className="text-sm font-bold text-white mb-3">Skill Progress</h2>
                <div className={`bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden relative ${tr.isGated ? 'select-none' : ''}`}>
                  <div className={tr.isGated ? 'blur-sm pointer-events-none' : ''}>
                    <div className="divide-y divide-zinc-800">
                      {tr.skillProgress.map((sp, i) => (
                        <div key={i} className="px-5 py-4">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-sm font-medium text-white">{sp.skill}</p>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] text-zinc-500">{sp.etaLabel}</span>
                              <span className="text-[11px] font-semibold text-accent-cyan">{sp.acquiredPct}%</span>
                            </div>
                          </div>
                          <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-accent-cyan to-accent-purple transition-all duration-500"
                              style={{ width: `${Math.max(sp.acquiredPct, sp.acquiredPct > 0 ? 3 : 0)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {tr.isGated && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/70 rounded-2xl px-6 text-center">
                      <div className="w-10 h-10 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center mb-3">
                        <svg className="w-4 h-4 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                        </svg>
                      </div>
                      <p className="text-sm font-semibold text-white mb-1">
                        {tr.upgradeCtaText ?? 'Unlock skill progress tracking'}
                      </p>
                      <p className="text-xs text-zinc-500 mb-4">Upgrade your plan to see detailed skill insights</p>
                      <Link
                        href="/pricing"
                        className="inline-block px-5 py-2 bg-accent-cyan text-black font-semibold rounded-xl text-xs hover:opacity-90 transition-opacity"
                      >
                        Upgrade Plan
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            )} */}

            {/* Trajectory stages */}
            {tr.stages.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-bold text-white">Trajectory Stages</h2>
                  <Link
                    href="/trajectory/refine"
                    className="text-xs text-zinc-500 hover:text-accent-cyan transition-colors"
                  >
                    Refine →{showRefinementCount && (
                      <span className="ml-1 text-zinc-600">({refinementsRemaining} left)</span>
                    )}
                  </Link>
                </div>
                <div className="space-y-2">
                  {tr.stages.map((stage, i) => {
                    const isOpen = expandedStages.has(i);
                    const hasMilestones = stage.milestones.length > 0;
                    return (
                      <div key={i} className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
                        {/* Stage header row */}
                        <button
                          onClick={() => hasMilestones && toggleStage(i)}
                          className={`w-full px-5 py-4 flex items-center gap-4 text-left ${hasMilestones ? 'hover:bg-zinc-800/50 transition-colors' : ''}`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
                            <span className="text-xs font-bold text-zinc-400">{i + 1}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-white truncate">{stage.name}</p>
                            <p className="text-xs text-zinc-500 mt-0.5">
                              {stage.milestoneCount} milestone{stage.milestoneCount !== 1 ? 's' : ''}
                              {stage.skills.length > 0 && ` · ${stage.skills.length} skill${stage.skills.length !== 1 ? 's' : ''}`}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-700">
                              Not started
                            </span>
                            {hasMilestones && (
                              <svg
                                className={`w-4 h-4 text-zinc-600 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                                fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
                              >
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                              </svg>
                            )}
                          </div>
                        </button>

                        {/* Milestones */}
                        {isOpen && hasMilestones && (
                          <div className="border-t border-zinc-800 divide-y divide-zinc-800/60">
                            {stage.milestones.map((ms) => {
                              const careerLakh = ms.careerValueInr > 0
                                ? `₹${(ms.careerValueInr / 100000).toFixed(1)}L`
                                : null;
                              return (
                                <div key={ms.id} className="px-5 py-4 pl-[4.25rem] flex items-start gap-3">
                                  <div className={`w-4 h-4 rounded-full border-2 shrink-0 mt-0.5 flex items-center justify-center ${ms.status === 'completed'
                                    ? 'border-accent-cyan bg-accent-cyan'
                                    : ms.status === 'in_progress'
                                      ? 'border-accent-cyan bg-transparent'
                                      : 'border-zinc-700 bg-transparent'
                                    }`}>
                                    {ms.status === 'completed' && (
                                      <svg className="w-2.5 h-2.5 text-black" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                      </svg>
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-sm text-white leading-snug">{ms.name}</p>
                                    {ms.description && (
                                      <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">{ms.description}</p>
                                    )}
                                    <div className="flex items-center gap-3 mt-2">
                                      {ms.completionPercent > 0 && (
                                        <div className="flex items-center gap-1.5">
                                          <div className="w-16 h-1 bg-zinc-800 rounded-full overflow-hidden">
                                            <div
                                              className="h-full bg-accent-cyan rounded-full"
                                              style={{ width: `${ms.completionPercent}%` }}
                                            />
                                          </div>
                                          <span className="text-[10px] text-zinc-500">{ms.completionPercent}%</span>
                                        </div>
                                      )}
                                      {careerLakh && (
                                        <span className="text-[10px] font-medium text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 rounded px-1.5 py-0.5">
                                          +{careerLakh} career value
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick actions */}
            <div>
              <h2 className="text-sm font-bold text-white mb-3">Quick Actions</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Link
                  href="/trajectory/summary"
                  className="bg-zinc-900 border border-zinc-800 hover:border-zinc-600 rounded-xl px-5 py-4 flex items-center gap-3 transition-colors group"
                >
                  <div className="w-9 h-9 rounded-xl bg-accent-cyan/10 flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4 text-accent-cyan" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">Full Trajectory</p>
                    <p className="text-xs text-zinc-500">Stages + insights</p>
                  </div>
                </Link>

                <Link
                  href="/connect"
                  className="bg-zinc-900 border border-zinc-800 hover:border-zinc-600 rounded-xl px-5 py-4 flex items-center gap-3 transition-colors group"
                >
                  <div className="w-9 h-9 rounded-xl bg-accent-purple/10 flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4 text-accent-purple" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">Find a Lifter</p>
                    <p className="text-xs text-zinc-500">Expert mentors</p>
                  </div>
                </Link>

                <Link
                  href="/sessions"
                  className="bg-zinc-900 border border-zinc-800 hover:border-zinc-600 rounded-xl px-5 py-4 flex items-center gap-3 transition-colors group"
                >
                  <div className="w-9 h-9 rounded-xl bg-amber-400/10 flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">Book Session</p>
                    <p className="text-xs text-zinc-500">With your Lifter</p>
                  </div>
                </Link>
              </div>
            </div>
          </>
        ) : !error ? (
          /* Empty state */
          <div className="text-center py-20">
            <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mx-auto mb-5">
              <svg className="w-7 h-7 text-zinc-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h2 className="text-base font-semibold text-white mb-2">No trajectory yet</h2>
            <p className="text-sm text-zinc-500 mb-6 max-w-xs mx-auto">
              Complete your profile to generate a personalised career trajectory.
            </p>
            <Link
              href="/trajectory/generating"
              className="inline-block px-6 py-2.5 bg-accent-cyan text-black font-semibold rounded-xl text-sm hover:opacity-90 transition-opacity"
            >
              Generate Trajectory
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
