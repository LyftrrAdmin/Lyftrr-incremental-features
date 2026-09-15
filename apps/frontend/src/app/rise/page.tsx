'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { useAuth } from '@/lib/clerk-react';
import { createAuthedSseFetch } from '@/lib/authed-sse-fetch';
import { config } from '@/config';
import { LIFTER_HOME_URL } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import { UpgradePrompt } from '@/components/ui/UpgradePrompt';
import { PulseCheckinModal } from '@/components/ui/PulseCheckinModal';
import { fetchLifters } from '@/lib/connect';
import { fetchLatestPulseCheckin, isPulseCheckinDue, type PulseCheckin } from '@/lib/pulse-checkin';
import { formatMonthsDuration } from '@/lib/trajectory-card-display';
import {
  fetchRoadmap,
  fetchTrajectory,
  formatRoadmapDate,
  formatThisWeekRefreshLabel,
  nextIncompleteMilestone,
  regenerateThisWeekActions,
  roadmapStageStatusLabel,
  type RoadmapData,
  type RoadmapStage,
  type TrajectoryPayload,
  type TrajectoryThisWeekAction,
  type TrajectoryYearByYear,
} from '@/lib/rise-api';


type MetricIconKind = 'chart' | 'clock' | 'target' | 'calendar';
type StageUiStatus = 'in_progress' | 'upcoming' | 'locked' | 'completed';

/** Real per-milestone AI rationale for the active stage's next open milestone
 * — same field `stage-details` already renders correctly in its "Why this
 * matters" box. Returns null (hide the tile) rather than any fallback text
 * when there's nothing real to show yet. */
function stageInsightRationale(stage: RoadmapStage, trajectory: TrajectoryPayload | null): string | null {
  if (!trajectory) return null;
  const trajStage =
    trajectory.stages.find((s) => s.id === stage.id) ??
    trajectory.stages.find((s) => s.number === stage.number) ??
    null;
  if (!trajStage) return null;
  const nextMilestone = stage.milestones.find((m) => m.status !== 'done');
  if (!nextMilestone) return null;
  const detail = trajStage.milestones.find((m) => m.id === nextMilestone.id);
  return detail?.rationale?.trim() || null;
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" className={className ?? 'h-3 w-3 text-white'} aria-hidden>
      <path
        d="M2 6l2.5 2.5L10 3"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MetricIcon({ icon }: { icon: MetricIconKind }) {
  const src =
    icon === 'chart'
      ? '/images/metric-progress-icon.png'
      : icon === 'clock'
        ? '/images/metric-stage-icon.png'
        : icon === 'target'
          ? '/images/metric-milestone-icon.png'
          : '/images/metric-completion-icon.png';
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="h-[22px] w-[22px] object-contain" aria-hidden />
  );
}

function StageBadge({ status, label }: { status: StageUiStatus; label: string }) {
  if (status === 'in_progress' || status === 'completed') {
    return (
      <span className="inline-flex h-[26px] min-w-[93px] items-center justify-center rounded-[8.09px] bg-dash-badge-green-bg px-3 font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-status-resolved">
        {label}
      </span>
    );
  }
  if (status === 'upcoming') {
    return (
      <span className="inline-flex h-[26px] w-[93px] items-center justify-center rounded-[8.09px] bg-dash-tag-purple-bg font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-tag-purple-text">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex h-[26px] w-[93px] items-center justify-center rounded-[8.09px] bg-dash-badge-gray-bg font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-badge-gray-text">
      {label}
    </span>
  );
}

function stageUiStatus(stage: RoadmapStage, stages: RoadmapStage[]): StageUiStatus {
  if (stage.status === 'completed') return 'completed';
  if (stage.status === 'active') return 'in_progress';
  const firstPending = stages.find((s) => s.status === 'pending');
  if (firstPending?.id === stage.id) return 'upcoming';
  return 'locked';
}

function stageStatusLabel(stage: RoadmapStage, stages: RoadmapStage[]): string {
  const ui = stageUiStatus(stage, stages);
  if (ui === 'locked') return 'Locked';
  if (ui === 'upcoming') return 'Upcoming';
  return roadmapStageStatusLabel(stage);
}

function missionIcon(index: number): { src: string; size: number } {
  return index % 2 === 0
    ? { src: '/images/mission-mentor-icon.png', size: 19.23 }
    : { src: '/images/mission-code-icon.png', size: 19.33 };
}

/** pathName is consistently formatted as "<current role> to <target role>"
 * (e.g. "Software Tester to Senior Software Developer") — used to phrase the
 * Pulse Checkin's energy question around the target role instead of the
 * whole path name. Falls back to the full name if the separator isn't found. */
function extractTargetRole(pathName: string | undefined): string | null {
  if (!pathName) return null;
  const idx = pathName.lastIndexOf(' to ');
  return idx === -1 ? pathName : pathName.slice(idx + 4).trim();
}

export default function RisePage() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [roadmap, setRoadmap] = useState<RoadmapData | null>(null);
  const [trajectory, setTrajectory] = useState<TrajectoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lifterCount, setLifterCount] = useState<number | null>(null);
  const [recommendedLifterId, setRecommendedLifterId] = useState<string | null>(null);
  const [pulseCheckin, setPulseCheckin] = useState<PulseCheckin | null>(null);
  const [pulseCheckinLoaded, setPulseCheckinLoaded] = useState(false);
  const [pulseCheckinGated, setPulseCheckinGated] = useState(false);
  const [pulseUnlockTier, setPulseUnlockTier] = useState<'discover' | 'rise' | 'accelerate' | null>(null);
  const [pulseModalOpen, setPulseModalOpen] = useState(false);
  const [regeneratingMissions, setRegeneratingMissions] = useState(false);
  const [regenerateMissionsError, setRegenerateMissionsError] = useState<string | null>(null);

  // Hoisted above the lifter-recommendation effect below so that effect can
  // vary its query by the Riser's *current* active stage/skill gap instead of
  // always fetching the same generic, stage-blind result.
  const stages = roadmap?.stages ?? [];
  const activeStage = stages.find((s) => s.status === 'active') ?? stages[0] ?? null;

  // A Lifter should never actually see this page — this only happens when a
  // role-blind redirect sends them here by mistake. Bounce them to their real
  // home instead of leaving them on a dead-end.
  useRedirectAwayIfWrongRole(error === 'riser_only', LIFTER_HOME_URL);

  // Named so the SSE handler below can trigger the same reload the initial
  // mount effect performs, instead of hand-merging partial event payloads.
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [rm, trajRes] = await Promise.all([
        fetchRoadmap(signal),
        fetchTrajectory(signal).catch(() => null),
      ]);
      if (signal?.aborted) return;
      setRoadmap(rm);
      setTrajectory(trajRes?.trajectory ?? null);
    } catch (err: unknown) {
      if (signal?.aborted) return;
      if (err instanceof Error && err.message === 'no_trajectory') {
        setError('no_trajectory');
      } else if (err instanceof Error && err.message === 'riser_only') {
        setError('riser_only');
      } else if (err instanceof Error && err.message === 'unauthorized') {
        setError('unauthorized');
      } else {
        setError('generic');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void load(ac.signal);
    return () => ac.abort();
  }, [isLoaded, isSignedIn, load]);

  // Only reachable when the last automatic weekly refresh actually failed
  // (trajectory?.thisWeekActionsCanRegenerate) — the AI call this triggers
  // can legitimately take over a minute, so this stays a deliberate,
  // explicit user action rather than anything automatic.
  const handleRegenerateMissions = useCallback(async () => {
    setRegeneratingMissions(true);
    setRegenerateMissionsError(null);
    try {
      await regenerateThisWeekActions();
      await load();
    } catch (err: unknown) {
      setRegenerateMissionsError(
        err instanceof Error && err.message === 'ai_unavailable'
          ? 'Still could not reach the AI — please try again shortly.'
          : 'Could not regenerate your missions right now.',
      );
    } finally {
      setRegeneratingMissions(false);
    }
  }, [load]);

  // Live updates for already-committed DB state (milestone/stats/roi/focus/
  // skill changes made elsewhere, e.g. from stage-details or a backend job) —
  // same fetchEventSource pattern trajectory/generating and roadmap-loading
  // use for generation progress, pointed at the general-purpose updates
  // channel instead. No REST-poll backstop: unlike generation, there is no
  // "job in progress" terminal state to detect here, so a dropped connection
  // reconnecting on its own (fetchEventSource's built-in retry) is enough.
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ctrl = new AbortController();

    void fetchEventSource(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/updates`, {
      // Native EventSource cannot send an Authorization header, so we use a
      // fetch-based SSE client — with a fetch override that re-fetches the
      // Clerk token on every attempt, including reconnects, since the token
      // is short-lived and this connection has no other backstop.
      fetch: createAuthedSseFetch(getToken),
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
          void load();
        }
      },
      onerror: () => {
        // Returning (not throwing) lets the client retry with backoff.
      },
    }).catch(() => { /* aborted on unmount */ });

    return () => ctrl.abort();
  }, [isLoaded, isSignedIn, getToken, load]);

  // Real approved-lifter count (same query already backing /connect-lifter) —
  // independent of the roadmap/trajectory load above, since it's non-critical
  // and shouldn't fail or block the rest of the page. Scoped to the current
  // active stage's top unmet skill so the recommendation actually changes as
  // the Riser progresses, instead of always surfacing the same lifter — reruns
  // whenever `activeStage` changes (i.e. once the roadmap loads/advances).
  const activeStageSkill = activeStage?.skillGaps.need[0]?.name ?? null;
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    fetchLifters(
      { page: 1, limit: 1, ...(activeStageSkill ? { q: activeStageSkill } : {}) },
      ac.signal,
    )
      .then(async (res) => {
        if (ac.signal.aborted) return;
        // A skill-gap name is often a multi-word AI-generated label (e.g.
        // "Technology Strategy"), not a real expertise tag — the keyword-AND
        // search behind fetchLifters requires every word to literally appear
        // in a profile, so it returns 0 for almost any such label even when
        // real lifters exist. Rather than show a literal "0 lifters" next to
        // a "Find a matching Lifter" CTA that plainly contradicts it, fall
        // back to the real unfiltered total in that case.
        if (res.total === 0 && activeStageSkill) {
          try {
            const unfiltered = await fetchLifters({ page: 1, limit: 1 }, ac.signal);
            if (!ac.signal.aborted) {
              setLifterCount(unfiltered.total);
              setRecommendedLifterId(unfiltered.lifters[0]?.lifter_id ?? null);
            }
            return;
          } catch {
            // Fall through to the (0-count) result already in hand — still
            // better than leaving the card in a permanently-loading state.
          }
        }
        setLifterCount(res.total);
        setRecommendedLifterId(res.lifters[0]?.lifter_id ?? null);
      })
      .catch((err: unknown) => {
        // Non-critical stat — never blocks the page, but a Discover-plan user
        // hitting the now-plan-gated /api/connect/lifters (see connect.ts's
        // "plan_upgrade_required" gate) will always land here. Log so a real
        // failure isn't indistinguishable from the expected gated case.
        if (!ac.signal.aborted) {
          console.warn('[rise] failed to load lifter count', err);
        }
      });
    return () => ac.abort();
  }, [isLoaded, isSignedIn, activeStageSkill]);

  // Independent of the roadmap/trajectory load — determines whether this
  // month's Pulse Checkin is still due, so the CTA below can reflect real
  // state instead of always reading "Due".
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    fetchLatestPulseCheckin(ac.signal)
      .then(({ checkin, isGated, unlockTier }) => {
        if (ac.signal.aborted) return;
        setPulseCheckin(checkin);
        setPulseCheckinGated(isGated);
        setPulseUnlockTier(unlockTier);
        setPulseCheckinLoaded(true);
      })
      .catch((err: unknown) => {
        if (!ac.signal.aborted) console.warn('[rise] failed to load pulse checkin status', err);
      });
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const summary = roadmap?.summary;
  const nextMilestone = useMemo(() => nextIncompleteMilestone(stages), [stages]);

  const missions: TrajectoryThisWeekAction[] = trajectory?.thisWeekActions ?? [];
  const yearByYear: TrajectoryYearByYear[] = trajectory?.detailedInsights?.yearByYear ?? [];

  // Roadmap is fully complete when there's at least one stage and every stage
  // has been marked completed — same status field StageBadge/stageUiStatus
  // already key off of elsewhere on this page.
  const allStagesComplete = stages.length > 0 && stages.every((s) => s.status === 'completed');

  const metrics = useMemo(() => {
    const stageCount = stages.length || 1;
    const currentNum = summary?.currentStageNumber ?? 0;
    const estMonths = trajectory?.stats.estCompletionMonths;
    // D161: a completed roadmap must win regardless of what stale
    // duration/milestone-name data summary/nextMilestone still carry —
    // checked first, not as the last fallback in the chain, which never
    // actually got reached whenever those still had a non-empty value.
    const nextLabel = allStagesComplete
      ? 'You have achieved your goals by completing all your milestones!'
      : summary?.timeToNextStageLabel?.trim() || nextMilestone?.name || '—';
    return [
      {
        label: 'Progress',
        value: summary ? `${summary.progressPct}%` : '—',
        icon: 'chart' as const,
        long: false,
      },
      {
        label: 'Current Stage',
        value: currentNum ? `${currentNum}/${stageCount}` : '—',
        icon: 'clock' as const,
        long: false,
      },
      {
        label: 'Next Milestone',
        value: nextLabel,
        icon: 'target' as const,
        long: nextLabel.length > 20,
      },
      {
        label: 'Estimate Completion',
        // D161: this was the one-time trajectory-generation estimate,
        // shown forever even after every stage was actually done.
        value: allStagesComplete
          ? 'Complete'
          : estMonths != null ? formatMonthsDuration(estMonths) : '—',
        icon: 'calendar' as const,
        long: false,
      },
    ];
  }, [summary, stages.length, trajectory, nextMilestone, allStagesComplete]);

  const subtitle = useMemo(() => {
    if (!roadmap) return '';
    const started = formatRoadmapDate(roadmap.generatedAt);
    const stageCount = stages.length;
    const onTrack = summary && summary.progressPct >= 0 ? 'On Track' : '';
    return [started !== '—' ? `Started ${started}` : null, `${stageCount} Stages`, onTrack]
      .filter(Boolean)
      .join(' | ');
  }, [roadmap, stages.length, summary]);

  if (!isLoaded || (isSignedIn && loading && !roadmap)) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-dash-header-bg">
        <p className="font-outfit text-sm text-dash-text-faint">Loading…</p>
      </div>
    );
  }

  if (error === 'no_trajectory') {
    return (
      <div className="relative min-h-screen bg-dash-header-bg pb-16">
        <div className="mx-auto mt-24 max-w-lg px-4 text-center">
          <p className="font-outfit text-lg text-dash-text-heading">Your trajectory is being generated.</p>
          <Link href="/trajectory/generating" className="mt-4 inline-block text-brand-green underline">
            Continue setup
          </Link>
        </div>
      </div>
    );
  }

  if (error === 'riser_only') {
    // Redirect is already in flight (see the effect above) — this only ever
    // renders for the brief moment before it completes.
    return (
      <div className="relative min-h-screen bg-dash-header-bg pb-16">
        <div className="mx-auto mt-24 max-w-lg px-4 text-center">
          <p className="font-outfit text-lg text-dash-text-heading">Redirecting…</p>
        </div>
      </div>
    );
  }

  if (error || !roadmap) {
    return (
      <div className="relative min-h-screen bg-dash-header-bg pb-16">
        <div className="mx-auto mt-24 max-w-lg px-4 text-center">
          <p className="font-outfit text-lg text-dash-text-heading">Could not load your roadmap.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-dash-header-bg pb-16">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
        <div className="absolute left-[-172px] top-[531px] h-[763px] w-[763px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        <div className="absolute left-[903px] top-[1112px] h-[765px] w-[765px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
      </div>

      <PulseCheckinModal
        open={pulseModalOpen}
        onClose={() => setPulseModalOpen(false)}
        roleTitle={extractTargetRole(roadmap.pathName)}
        onSubmitted={setPulseCheckin}
      />

      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <header className="animate-fade-up flex flex-col gap-4 pt-[53px] lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 className="flex min-h-7 max-w-full items-center font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-auth-text">
              {roadmap.pathName || 'Your Roadmap'}
            </h1>
            <p className="mt-3 flex min-h-5 max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
              {subtitle}
            </p>
          </div>
          <Link
            href="/edit-roadmap"
            className="inline-flex h-[50px] w-[180px] shrink-0 items-center justify-center gap-[10px] rounded-[10px] border border-transparent px-5 py-3 font-outfit text-[16px] font-normal text-dash-view-profile-text transition-opacity hover:opacity-90"
            style={{
              backgroundImage:
                'linear-gradient(#232C3A, #232C3A), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
              backgroundOrigin: 'border-box',
              backgroundClip: 'padding-box, border-box',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/edit-roadmap-icon.png"
              alt=""
              className="h-[16.82px] w-[16.82px] shrink-0 object-contain"
              aria-hidden
            />
            <span className="flex h-[13px] w-[102px] items-center justify-center whitespace-nowrap text-center leading-[13px]">
              Edit Roadmap
            </span>
          </Link>
        </header>

        <div className="mt-[59px] grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6 xl:gap-8 2xl:gap-[49px]">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="dash-mission-gradient-bg flex min-h-[135px] flex-col justify-center gap-2 rounded-[30px] border-[0.5px] border-dash-calendar-muted p-4 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-6 lg:p-8 2xl:p-10"
            >
              <div className="flex h-[50.65px] items-center gap-[10px]">
                <span className="flex h-[50.65px] w-[50.65px] shrink-0 items-center justify-center rounded-full bg-dash-refer-icon-bg">
                  <MetricIcon icon={metric.icon} />
                </span>
                <p className="flex h-[15px] items-center whitespace-nowrap font-outfit text-[16px] font-medium leading-[14.31px] tracking-normal text-auth-text">
                  {metric.label}
                </p>
              </div>
              <p
                className={`min-h-10 font-outfit font-medium leading-tight tracking-normal text-auth-text ${
                  metric.long ? 'text-[14px]' : 'text-[28px]'
                }`}
              >
                {metric.value}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[639fr_697fr] xl:gap-[54px]">
          <div className="flex flex-col gap-6">
            <section className="min-h-[744px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-[37px] pb-6 pt-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              {allStagesComplete ? (
                <div
                  className="flex h-[72px] w-full items-center gap-[10.79px] rounded-[13.49px] border-[0.67px] border-transparent py-[16.18px] pl-[26.55px] pr-[26.54px]"
                  style={{
                    backgroundImage:
                      'linear-gradient(#232C3A, #232C3A), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                    backgroundOrigin: 'border-box',
                    backgroundClip: 'padding-box, border-box',
                  }}
                >
                  <div className="min-w-0">
                    <h2 className="flex h-[33px] items-center whitespace-nowrap font-outfit text-[16px] font-normal leading-[32.36px] tracking-normal text-auth-text">
                      Roadmap Complete
                    </h2>
                    <p className="-mt-1.5 flex h-5 max-w-full items-center truncate font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
                      You&rsquo;ve finished every stage — congratulations!
                    </p>
                  </div>
                </div>
              ) : activeStage ? (
                <div
                  className="flex h-[72px] w-full items-center justify-between gap-[10.79px] rounded-[13.49px] border-[0.67px] border-transparent py-[16.18px] pl-[26.55px] pr-[26.54px]"
                  style={{
                    backgroundImage:
                      'linear-gradient(#232C3A, #232C3A), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                    backgroundOrigin: 'border-box',
                    backgroundClip: 'padding-box, border-box',
                  }}
                >
                  <div className="min-w-0">
                    <h2 className="flex h-[33px] items-center whitespace-nowrap font-outfit text-[16px] font-normal leading-[32.36px] tracking-normal text-auth-text">
                      Continue Stage {activeStage.number}
                    </h2>
                    <p className="-mt-1.5 flex h-5 max-w-full items-center truncate font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-text-role">
                      {activeStage.name}
                    </p>
                  </div>
                  <Link
                    href={`/stage-details?stageId=${encodeURIComponent(activeStage.id)}`}
                    className="inline-flex h-[34px] w-[117px] shrink-0 items-center justify-center gap-2 rounded-[12px] bg-auth-btn py-3 pl-[19.69px] pr-[19.68px] font-outfit text-[16px] font-normal leading-6 text-dash-btn-text-bright transition-colors hover:bg-white hover:text-dash-tab-active-text"
                  >
                    <span className="flex h-6 w-[60px] items-center justify-center whitespace-nowrap text-center">
                      Proceed
                    </span>
                  </Link>
                </div>
              ) : roadmap.isGated ? (
                <div className="min-h-[72px] w-full">
                  <UpgradePrompt message="Upgrade to Rise to see your active stage and next steps." />
                </div>
              ) : null}

              <div className="-mr-[37px] mt-[36px] h-0 w-[calc(100%+37px)] border-t-[0.67px] border-dash-card-divider" aria-hidden />

              <h2 className="mt-[35px] flex h-5 w-[395px] max-w-full items-center font-outfit text-[20px] font-semibold leading-[26.97px] tracking-normal text-auth-text">
                Your Roadmap
              </h2>

              {stages.length === 0 && roadmap.isGated ? (
                <div className="mt-6 min-h-[401px] w-full">
                  <UpgradePrompt message="Upgrade to Rise to unlock your full milestone roadmap." />
                </div>
              ) : stages.length === 0 ? (
                <p className="mt-6 min-h-[401px] font-outfit text-[14px] text-dash-text-quiet">
                  Your milestones will appear here once your roadmap finishes generating.
                </p>
              ) : (
              <ol className="relative mt-6 min-h-[401px] w-full space-y-0">
                {stages.map((stage, index) => {
                  const ui = stageUiStatus(stage, stages);
                  const label = stageStatusLabel(stage, stages);
                  const insightRationale = stageInsightRationale(stage, trajectory);
                  const hasReviewPending = stage.milestones.some(
                    (m) => m.status === 'review_pending',
                  );
                  return (
                    <li
                      key={stage.id}
                      className="relative flex gap-4 last:pb-0"
                      style={{ paddingBottom: index < stages.length - 1 ? 51 : 0 }}
                    >
                      {index < stages.length - 1 && (
                        <span
                          className="pointer-events-none absolute left-[26px] top-[61px] w-[2px]"
                          style={{ height: 56 }}
                          aria-hidden
                        >
                          <svg width="2" height={56} viewBox="0 0 2 56" fill="none" className="block">
                            <line
                              x1="1"
                              y1="0"
                              x2="1"
                              y2={56}
                              stroke="#707374"
                              strokeWidth="2"
                              strokeDasharray="3 3"
                            />
                          </svg>
                        </span>
                      )}
                      <span
                        className="relative z-10 flex h-[54.43px] w-[54.43px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg"
                        aria-hidden
                      >
                        <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                          <defs>
                            <linearGradient
                              id={`rise-stage-ring-${index}`}
                              x1="0"
                              y1="13"
                              x2="26"
                              y2="13"
                              gradientUnits="userSpaceOnUse"
                            >
                              <stop offset="1.1%" stopColor="#0B9BC1" />
                              <stop offset="101.2%" stopColor="#16F3A2" />
                            </linearGradient>
                          </defs>
                          <circle
                            cx="13"
                            cy="13"
                            r="10.5"
                            fill="none"
                            stroke={`url(#rise-stage-ring-${index})`}
                            strokeWidth="5"
                          />
                        </svg>
                        {ui === 'completed' && (
                          <CheckIcon className="absolute h-3 w-3 text-brand-green" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <h3 className="flex min-h-[22px] items-center font-outfit text-[20px] font-medium leading-5 tracking-normal text-auth-text">
                              Stage {stage.number} | {stage.name}
                            </h3>
                            {hasReviewPending && (
                              <Link
                                href={`/stage-details?stageId=${encodeURIComponent(stage.id)}`}
                                className="inline-flex h-[26px] items-center gap-1 rounded-[8.09px] bg-dash-badge-gray-bg px-3 font-outfit text-[13px] font-medium text-brand-cyan transition-opacity hover:opacity-80"
                              >
                                Milestone ready for review →
                              </Link>
                            )}
                          </div>
                          <StageBadge status={ui} label={label} />
                        </div>
                        <p className="mt-[11px] flex min-h-[19px] items-center font-outfit text-[16px] font-light leading-5 tracking-normal text-dash-text-description">
                          {stage.timelineLabel}
                          {stage.milestones.length
                            ? ` | ${stage.milestones.length} milestones`
                            : ''}
                        </p>

                        {stage.status === 'active' && insightRationale ? (
                          <div className="relative mt-4 min-h-[103px] w-full rounded-[21.47px] border-[0.36px] border-dash-card-border bg-dash-commitment-tile-bg p-4 shadow-[0px_0px_10.74px_0px_rgba(0,0,0,0.08)]">
                            <div className="flex items-center gap-2">
                              <span
                                className="inline-flex h-[22px] w-[83px] items-center justify-center gap-1 rounded-[6px] border-[0.5px] border-transparent"
                                style={{
                                  backgroundImage:
                                    'linear-gradient(#202732, #202732), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                                  backgroundOrigin: 'border-box',
                                  backgroundClip: 'padding-box, border-box',
                                }}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src="/images/ai-insights-sparkle.png"
                                  alt=""
                                  className="h-[12.88px] w-[12.88px] shrink-0 object-contain"
                                  aria-hidden
                                />
                                <span className="brand-gradient-text flex h-5 w-[51px] items-center justify-center whitespace-nowrap font-outfit text-[10px] font-semibold leading-[12.27px] tracking-normal">
                                  AI Insights
                                </span>
                              </span>
                            </div>
                            <p className="mt-[9px] w-[297px] max-w-full font-outfit text-[14px] font-normal leading-[19px] tracking-normal text-dash-text-body-muted">
                              {insightRationale}
                            </p>
                          </div>
                        ) : stage.status === 'active' && stage.milestones.length === 0 && trajectory?.isGated ? (
                          <div className="relative mt-4 min-h-[103px] w-full rounded-[21.47px] border-[0.36px] border-dash-card-border bg-dash-commitment-tile-bg p-4 shadow-[0px_0px_10.74px_0px_rgba(0,0,0,0.08)]">
                            <UpgradePrompt message="AI insights for this stage unlock on the Rise plan." />
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
              )}

            </section>

            <section className="min-h-[419px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg p-4 shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)] sm:p-6 lg:p-8 2xl:p-10">
              <h2 className="mt-2 flex min-h-[34px] w-[439px] max-w-full items-center font-outfit text-[30px] font-semibold leading-tight tracking-normal text-auth-text">
                {pulseCheckinLoaded && pulseCheckinGated
                  ? 'Monthly Pulse Checkin'
                  : pulseCheckinLoaded && !isPulseCheckinDue(pulseCheckin)
                    ? 'Pulse Checkin Complete'
                    : 'Monthly Pulse Checkin Due'}
              </h2>
              <p className="flex min-h-[34px] w-[463px] max-w-full items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-text-quiet">
                {pulseCheckinLoaded && pulseCheckinGated
                  ? 'Track your career progress every month with a quick pulse checkin.'
                  : pulseCheckinLoaded && !isPulseCheckinDue(pulseCheckin)
                    ? "You're all set for this month — see you next month!"
                    : '3 quick questions! Keep your roadmap honest & personalised'}
              </p>
              {pulseCheckinLoaded && pulseCheckinGated ? (
                <div className="mt-[30px] min-h-[127px] w-full rounded-[15px] border-[0.36px] border-dash-card-border bg-dash-commitment-tile-bg px-6 py-5 shadow-[0px_0px_10.74px_0px_rgba(0,0,0,0.08)]">
                  <UpgradePrompt
                    message={
                      pulseUnlockTier
                        ? `Monthly pulse checkins unlock on the ${pulseUnlockTier.charAt(0).toUpperCase()}${pulseUnlockTier.slice(1)} plan.`
                        : 'Monthly pulse checkins unlock on a higher plan.'
                    }
                  />
                </div>
              ) : (
                <>
                  <div className="mt-[30px] min-h-[127px] w-full rounded-[15px] border-[0.36px] border-dash-card-border bg-dash-commitment-tile-bg px-6 py-5 shadow-[0px_0px_10.74px_0px_rgba(0,0,0,0.08)]">
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/pulse-avatars.png"
                        alt=""
                        className="h-[39.89px] w-[130.31px] shrink-0 object-contain"
                        aria-hidden
                      />
                      <p className="brand-gradient-text flex min-h-[26px] min-w-0 flex-1 items-center font-outfit text-[20px] font-semibold leading-[26.59px] tracking-normal">
                        50+ risers did their pulse checkin today!
                      </p>
                    </div>
                    <p className="mt-2 flex min-h-[34px] w-[463px] max-w-full items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-text-quiet">
                      It only takes 2 minutes of your day!
                    </p>
                  </div>
                  {pulseCheckinLoaded && !isPulseCheckinDue(pulseCheckin) ? (
                    <div className="mt-[39px] flex h-[50px] w-full items-center justify-center gap-2 rounded-[10px] border border-brand-green bg-brand-green/10 px-5 font-outfit text-[16px] font-medium text-brand-green">
                      <svg viewBox="0 0 12 12" fill="none" className="h-4 w-4 shrink-0" aria-hidden>
                        <path d="M2.5 6.2l2.2 2.2 4.8-5" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      Checked in {pulseCheckin ? formatRoadmapDate(pulseCheckin.createdAt) : ''}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPulseModalOpen(true)}
                      className="mt-[39px] flex h-[50px] w-full items-center justify-center gap-[10px] rounded-[10px] bg-auth-btn px-5 py-3 font-outfit text-[16px] font-medium text-white transition-colors hover:bg-white hover:text-dash-tab-active-text"
                    >
                      <span className="flex h-[13px] w-[132px] items-center justify-center whitespace-nowrap text-center leading-[13px]">
                        Take Pulse (2 mins)
                      </span>
                    </button>
                  )}
                </>
              )}
            </section>
          </div>

          <div className="flex flex-col gap-6">
            <section className="min-h-[412px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-[37px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-auth-text">
                    This Week&rsquo;s Missions
                  </h2>
                  <p className="flex h-[34px] w-[191px] max-w-full items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-text-quiet">
                    {trajectory ? formatThisWeekRefreshLabel(trajectory.thisWeekActionsRefreshOn) : 'Refreshes weekly'}
                  </p>
                </div>
                {trajectory?.thisWeekActionsCanRegenerate && (
                  <button
                    type="button"
                    onClick={handleRegenerateMissions}
                    disabled={regeneratingMissions}
                    className="mt-2 shrink-0 rounded-[10px] bg-auth-btn px-4 py-2 font-outfit text-[14px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {regeneratingMissions ? 'Regenerating…' : 'Regenerate'}
                  </button>
                )}
              </div>
              {regeneratingMissions && (
                <p className="mt-2 font-outfit text-[13px] text-dash-text-quiet">
                  This can take up to a couple of minutes — hang tight.
                </p>
              )}
              {regenerateMissionsError && (
                <p className="mt-2 font-outfit text-[13px] text-red-400">{regenerateMissionsError}</p>
              )}
              <div className="mt-5 flex flex-col gap-4">
                {missions.length > 0 ? (
                  missions
                    .map((m, i) => ({
                      key: `${m.action}-${i}`,
                      title: m.action,
                      subtitle: `Stage ${m.stageNumber}: ${m.stageName}`,
                      icon: missionIcon(i).src,
                      iconSize: missionIcon(i).size,
                    }))
                    .map((mission, missionIndex) => (
                      <Fragment key={mission.key}>
                        {missionIndex > 0 && (
                          <div
                            className="w-[calc(100%+37px)] border-t-[0.67px] border-dash-card-divider"
                            aria-hidden
                          />
                        )}
                        <div className="flex flex-col gap-3 rounded-[20px] px-4 py-4 sm:flex-row sm:items-start sm:gap-4">
                          <div className="flex min-w-0 flex-1 items-start gap-4">
                            <span className="-mt-[5px] flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[11.54px] bg-dash-icon-bg">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={mission.icon}
                                alt=""
                                style={{ width: mission.iconSize, height: mission.iconSize }}
                                aria-hidden
                              />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="min-h-[29px] font-outfit text-[20px] font-semibold leading-5 tracking-normal text-dash-text-heading">
                                {mission.title}
                              </p>
                              <p className="min-h-[24px] max-w-full font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-insight-body">
                                {mission.subtitle}
                              </p>
                            </div>
                          </div>
                          <Link
                            href={
                              activeStage
                                ? `/stage-details?stageId=${encodeURIComponent(activeStage.id)}`
                                : '/stage-details'
                            }
                            className="flex h-[34px] w-[117px] shrink-0 items-center justify-center self-start rounded-[12px] bg-auth-btn font-outfit text-[16px] font-normal leading-6 tracking-normal text-dash-btn-text-bright transition-opacity hover:opacity-90 sm:self-end"
                          >
                            View Details
                          </Link>
                        </div>
                      </Fragment>
                    ))
                ) : allStagesComplete ? (
                  <p className="font-outfit text-[14px] text-dash-text-quiet">
                    You&rsquo;ve completed every stage of your roadmap — no missions left. Congratulations!
                  </p>
                ) : trajectory?.isGated ? (
                  <UpgradePrompt message="Your personalized weekly missions unlock on the Rise plan." />
                ) : (
                  <p className="font-outfit text-[14px] text-dash-text-quiet">
                    Still building your personalized missions — check back shortly.
                  </p>
                )}
              </div>
            </section>

            <section className="min-h-[196px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-decision-panel-bg px-[36px] py-[34px]">
              <div className="min-h-[68px] w-[463px] max-w-full">
                <h2 className="font-outfit text-[20px] font-semibold text-auth-text">Need Guidance?</h2>
                <p className="mt-2 font-outfit text-[14px] leading-relaxed text-dash-text-role">
                  Connect with an expert lifter who&apos;s been where you are.
                </p>
              </div>
              <div className="mt-4 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/guidance-avatars.png"
                  alt=""
                  className="h-[30px] w-[98px]"
                  aria-hidden
                />
                <p className="flex h-[29px] w-[170px] max-w-full items-center">
                  <span className="brand-gradient-text font-outfit text-[16px] font-semibold leading-5 tracking-normal">
                    {lifterCount != null ? `${lifterCount} ${lifterCount === 1 ? 'lifter' : 'lifters'}` : '—'}
                  </span>
                </p>
                <Link
                  href={recommendedLifterId ? `/lifter/${recommendedLifterId}` : '/connect-lifter'}
                  className="ml-auto flex h-[34px] w-[200px] shrink-0 items-center justify-center rounded-[12px] bg-auth-btn font-outfit text-[16px] font-normal leading-6 tracking-normal text-dash-btn-text-bright transition-opacity hover:opacity-90"
                >
                  Find a matching Lifter
                </Link>
              </div>
            </section>

            <section className="min-h-[520px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg px-[36px] pb-[36px] pt-[43px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="flex min-h-5 w-[417px] max-w-full items-center font-outfit text-[20px] font-normal leading-[26.97px] tracking-normal text-dash-text-heading">
                Career Outlook &amp; Earning Value Unlocked
              </h2>
              {yearByYear.length > 0 ? (
                <ol className="relative mt-[43px] min-h-[355px] w-full max-w-[587.5px]">
                  {yearByYear
                    .map((step, index) => ({
                      key: `${step.label}-${index}`,
                      label: step.label,
                      salary:
                        typeof step.salaryLpa === 'number'
                          ? `${step.salaryLpa} LPA`
                          : String(step.salaryLpa),
                      timing: step.growthPct ? `${step.growthPct}%` : null,
                    }))
                    .map((step, index, list) => (
                      <li key={step.key} className="relative flex gap-4 pb-[46px] last:pb-0">
                        {index < list.length - 1 && (
                          <span
                            className="pointer-events-none absolute left-[27.5px] top-[61px] h-[34px] w-[2px]"
                            aria-hidden
                          >
                            <svg width="2" height="34" viewBox="0 0 2 34" fill="none" className="block">
                              <line
                                x1="1"
                                y1="0"
                                x2="1"
                                y2="34"
                                stroke="#707374"
                                strokeWidth="2"
                                strokeDasharray="3 3"
                              />
                            </svg>
                          </span>
                        )}
                        <span
                          className="relative z-10 flex h-[54.43px] w-[57.41px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg"
                          aria-hidden
                        >
                          <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                            <defs>
                              <linearGradient
                                id={`career-step-ring-${index}`}
                                x1="0"
                                y1="13"
                                x2="26"
                                y2="13"
                                gradientUnits="userSpaceOnUse"
                              >
                                <stop offset="1.1%" stopColor="#0B9BC1" />
                                <stop offset="101.2%" stopColor="#16F3A2" />
                              </linearGradient>
                            </defs>
                            <circle
                              cx="13"
                              cy="13"
                              r="10.5"
                              fill="none"
                              stroke={`url(#career-step-ring-${index})`}
                              strokeWidth="5"
                            />
                          </svg>
                        </span>
                        <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
                          <p className="flex h-[22px] max-w-full items-center font-outfit text-[20px] font-medium leading-5 tracking-normal text-dash-text-heading">
                            {step.label}
                            {step.timing ? ` (${step.timing})` : ''}
                          </p>
                          <p className="flex h-[22px] shrink-0 items-center">
                            <span className="brand-gradient-text font-outfit text-[18px] font-medium leading-5 tracking-normal">
                              {step.salary}
                            </span>
                          </p>
                        </div>
                      </li>
                    ))}
                </ol>
              ) : allStagesComplete ? (
                <p className="mt-6 font-outfit text-[14px] text-dash-text-quiet">
                  You&rsquo;ve completed your entire roadmap — congratulations on unlocking your full earning potential!
                </p>
              ) : trajectory?.isGated ? (
                <UpgradePrompt message="Your year-by-year earning outlook unlocks on the Rise plan." />
              ) : (
                <p className="mt-6 font-outfit text-[14px] text-dash-text-quiet">
                  Your year-by-year earning outlook will appear here once your roadmap finishes generating.
                </p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
