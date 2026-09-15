'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { createAuthedSseFetch } from '@/lib/authed-sse-fetch';
import {
  CompleteMilestoneModal,
  type MilestoneCompletionInput,
} from '@/components/ui/CompleteMilestoneModal';
import { MilestoneCompletedModal } from '@/components/ui/MilestoneCompletedModal';
import { UpgradePrompt } from '@/components/ui/UpgradePrompt';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';
import { LIFTER_HOME_URL } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import { formatInr } from '@/lib/roi';
import { recordMilestoneOrStageEvent, type CelebrationType } from '@/lib/gamification-event';
import { fetchLifters, type LifterCard } from '@/lib/connect';
import {
  fetchRoadmap,
  fetchTrajectory,
  patchMilestoneStatus,
  patchTrajectoryActivity,
  type RoadmapData,
  type RoadmapMilestone,
  type RoadmapStage,
  type TrajectoryActivity,
  type TrajectoryMilestoneDetail,
  type TrajectoryPayload,
  type TrajectorySkillProgress,
} from '@/lib/rise-api';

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

function MilestoneBadge({
  status,
  label,
}: {
  status: 'in_progress' | 'upcoming' | 'locked' | 'completed';
  label: string;
}) {
  if (status === 'in_progress' || status === 'completed') {
    return (
      <span className="inline-flex h-[26px] items-center justify-center rounded-[8.09px] bg-dash-badge-green-bg px-3 font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-status-resolved">
        {label}
      </span>
    );
  }
  if (status === 'upcoming') {
    return (
      <span className="inline-flex h-[26px] w-[93px] items-center justify-center rounded-[8.09px] bg-dash-tag-purple-bg">
        <span className="flex h-[17px] w-[69px] items-center justify-center text-center font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-tag-purple-text">
          {label}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex h-[26px] w-[93px] items-center justify-center rounded-[8.09px] bg-dash-badge-gray-bg font-outfit text-[14px] font-normal leading-[26.97px] tracking-normal text-dash-badge-gray-text">
      {label}
    </span>
  );
}

function milestoneUiStatus(
  milestone: RoadmapMilestone,
  index: number,
  milestones: RoadmapMilestone[],
): 'in_progress' | 'upcoming' | 'locked' | 'completed' {
  if (milestone.status === 'done') return 'completed';
  // 'review_pending' has no work left, just an unreviewed Review action —
  // grouped with 'in_progress' for unlock purposes (never locked, never
  // blocks a later milestone once it's the one immediately before it).
  if (milestone.status === 'in_progress' || milestone.status === 'review_pending') {
    return 'in_progress';
  }
  // Unlock based on the immediately preceding milestone only — not the
  // stage's first non-done milestone. A milestone that's 'review_pending'
  // must not lock every later milestone in the stage just because it hasn't
  // been reviewed yet; only its own follow-on milestone is gated on it.
  if (index === 0) return 'in_progress';
  const prev = milestones[index - 1];
  return prev?.status === 'done' ? 'in_progress' : 'locked';
}

function milestoneStatusLabel(
  milestone: RoadmapMilestone,
  ui: ReturnType<typeof milestoneUiStatus>,
): string {
  if (ui === 'completed') return 'Completed';
  if (ui === 'locked') return 'Locked';
  if (ui === 'upcoming') return 'Upcoming';
  // Explicit status, not re-derived from completionPercent — distinct from
  // genuinely still-in-progress work.
  if (milestone.status === 'review_pending') return 'Ready for review';
  return `In progress (${milestone.completionPercent}%)`;
}

/**
 * The milestone to surface as "next" — prefers one with real incomplete
 * work over one that's only awaiting review, so a Riser who finished a
 * milestone's activities but hasn't clicked Review yet doesn't get stuck
 * seeing the same "next milestone" forever while later milestones with
 * actual work left sit unmentioned.
 */
function findNextMilestone(milestones: RoadmapMilestone[]): RoadmapMilestone | null {
  return (
    milestones.find((m) => m.status === 'not_started' || m.status === 'in_progress') ??
    milestones.find((m) => m.status !== 'done') ??
    null
  );
}

const SKILL_COLORS = ['#16F3A2', '#A78BFA', '#E8C547', '#0B9BC1'];

/** Catalog skill_keys are snake_case (e.g. "system_design") with no separate
 * display-name field returned by the trajectory API — this is the best
 * available proxy until the backend contract adds a real one. */
function humanizeSkillKey(skillKey: string): string {
  return skillKey
    .split('_')
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() + word.slice(1))
    .join(' ');
}

function StageDetailsContent() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const searchParams = useSearchParams();
  const stageIdParam = searchParams.get('stageId');

  const [roadmap, setRoadmap] = useState<RoadmapData | null>(null);
  const [trajectory, setTrajectory] = useState<TrajectoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // A Lifter should never actually see this page — this only happens when a
  // role-blind redirect sends them here by mistake. Bounce them to their real
  // home instead of leaving them on a dead-end.
  useRedirectAwayIfWrongRole(error === 'riser_only', LIFTER_HOME_URL);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completedOpen, setCompletedOpen] = useState(false);
  const [activeMilestone, setActiveMilestone] = useState<RoadmapMilestone | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progressDelta, setProgressDelta] = useState<number | null>(null);
  const [valueLabel, setValueLabel] = useState<string | null>(null);
  const [completedMilestoneName, setCompletedMilestoneName] = useState<string | null>(null);
  const [celebrationType, setCelebrationType] = useState<CelebrationType>('milestone_confetti');
  const [activityBusyId, setActivityBusyId] = useState<string | null>(null);
  const [bestLifter, setBestLifter] = useState<LifterCard | null>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    const [rm, trajRes] = await Promise.all([
      fetchRoadmap(signal),
      fetchTrajectory(signal).catch(() => null),
      fetchLifters({ page: 1, limit: 1, sort: 'relevance' }, signal)
        .then((r) => setBestLifter(r.lifters[0] ?? null))
        .catch(() => setBestLifter(null)),
    ]);
    if (signal?.aborted) return null;
    setRoadmap(rm);
    setTrajectory(trajRes?.trajectory ?? null);
    return rm;
  }, []);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const rm = await load(ac.signal);
        if (ac.signal.aborted || !rm) return;
        const preferred =
          (stageIdParam && rm.stages.find((s) => s.id === stageIdParam)) ||
          rm.stages.find((s) => s.status === 'active') ||
          rm.stages[0];
        const nextOpen = preferred ? findNextMilestone(preferred.milestones) : null;
        setExpandedId(nextOpen?.id ?? preferred?.milestones[0]?.id ?? null);
      } catch (err: unknown) {
        if (ac.signal.aborted) return;
        if (err instanceof Error && err.message === 'no_trajectory') setError('no_trajectory');
        else if (err instanceof Error && err.message === 'riser_only') setError('riser_only');
        else setError('generic');
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, stageIdParam, load]);

  // Live updates for already-committed DB state (milestone/stats/roi/focus/
  // skill changes made elsewhere) — same fetchEventSource pattern
  // trajectory/generating and roadmap-loading use for generation progress,
  // pointed at the general-purpose updates channel instead. No REST-poll
  // backstop: unlike generation, there is no "job in progress" terminal state
  // to detect here, so a dropped connection reconnecting on its own
  // (fetchEventSource's built-in retry) is enough.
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

  const stage: RoadmapStage | null = useMemo(() => {
    if (!roadmap) return null;
    if (stageIdParam) {
      const found = roadmap.stages.find((s) => s.id === stageIdParam);
      if (found) return found;
    }
    return roadmap.stages.find((s) => s.status === 'active') ?? roadmap.stages[0] ?? null;
  }, [roadmap, stageIdParam]);

  const trajStage = useMemo(() => {
    if (!trajectory || !stage) return null;
    return (
      trajectory.stages.find((s) => s.id === stage.id) ??
      trajectory.stages.find((s) => s.number === stage.number) ??
      null
    );
  }, [trajectory, stage]);

  const actionsByMilestoneId = useMemo(() => {
    const map = new Map<string, TrajectoryMilestoneDetail>();
    for (const m of trajStage?.milestones ?? []) {
      map.set(m.id, m);
    }
    return map;
  }, [trajStage]);

  // All of the CURRENT stage's skills (trajStage.skills — live, un-capped,
  // correctly stage-scoped). acquiredPct is computed backend-side
  // (trajectory.service.ts) with real priority ordering: explicit
  // 'acquired' status, then proficiency measured from completed milestone
  // activities (incremental — moves as activities complete, not just a
  // binary jump), then the frozen AI-cached estimate as a last resort — so
  // this can just read it straight through. etaLabel isn't computed
  // per-stage-skill backend-side; opportunistically reused from the
  // top-level AI-cached skillProgress by name match where available, blank
  // otherwise.
  const stageSkillProgress: TrajectorySkillProgress[] = useMemo(() => {
    const norm = (s: string) => s.trim().toLowerCase();
    const etaLabelByName = new Map(
      (trajectory?.skillProgress ?? []).map((s) => [norm(s.skill), s.etaLabel]),
    );
    return (trajStage?.skills ?? []).map((s) => ({
      skill: s.name,
      acquiredPct: s.acquiredPct,
      etaLabel: etaLabelByName.get(norm(s.name)) ?? '',
    }));
  }, [trajectory, trajStage]);

  // The specific milestone being completed's own skills — sourced from its
  // trajectory_activities (each has a real catalog skill_key), a narrower,
  // separate identifier space from the stage-level skills above. The API
  // does not expose a human-readable display name for a skill_key, so the
  // key itself is humanized for display; the raw skill_key is what's
  // actually submitted in the rating.
  const activeMilestoneSkills = useMemo(() => {
    if (!activeMilestone) return [];
    const activities = actionsByMilestoneId.get(activeMilestone.id)?.activities ?? [];
    const seen = new Set<string>();
    const skills: { skillKey: string; label: string }[] = [];
    for (const activity of activities) {
      if (!activity.skillKey || seen.has(activity.skillKey)) continue;
      seen.add(activity.skillKey);
      skills.push({ skillKey: activity.skillKey, label: humanizeSkillKey(activity.skillKey) });
    }
    if (skills.length === 0) {
      for (const stageSkill of trajStage?.skills ?? []) {
        const name = stageSkill.name.trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        skills.push({ skillKey: name, label: name });
      }
    }
    return skills;
  }, [activeMilestone, actionsByMilestoneId, trajStage]);

  // Defensive, same rule as the Review button's own gate above — this modal
  // is only ever opened from that gated button today, but keep it honest in
  // case that ever changes. Real trajectory_activities only (see
  // allActivitiesDone above); no persisted activities means nothing to block.
  const activeMilestoneActivitiesDone = useMemo(() => {
    if (!activeMilestone) return true;
    const activities = actionsByMilestoneId.get(activeMilestone.id)?.activities ?? [];
    return activities.every((a) => a.status === 'done');
  }, [activeMilestone, actionsByMilestoneId]);

  const nextMilestone = stage ? findNextMilestone(stage.milestones) : null;
  const nextDetail = nextMilestone ? actionsByMilestoneId.get(nextMilestone.id) : null;

  const openComplete = (milestone: RoadmapMilestone) => {
    setActiveMilestone(milestone);
    setCompleteOpen(true);
  };

  const toggleActivity = async (activity: TrajectoryActivity) => {
    if (activityBusyId) return;
    const nextStatus = activity.status === 'done' ? 'not_started' : 'done';
    setActivityBusyId(activity.id);
    try {
      await patchTrajectoryActivity(activity.id, nextStatus);
      await load();
    } catch {
      // leave state as-is; user can retry the checkbox
    } finally {
      setActivityBusyId(null);
    }
  };

  const handleComplete = async (evidence: MilestoneCompletionInput) => {
    if (!activeMilestone || submitting) return;
    setSubmitting(true);
    const before = roadmap?.summary.progressPct ?? 0;
    try {
      const patchResult = await patchMilestoneStatus(activeMilestone.id, 'done', evidence);
      const fresh = await load();
      if (!fresh) return;
      const after = fresh.summary.progressPct;
      setProgressDelta(Math.max(0, after - before));
      setValueLabel(
        activeMilestone.careerValueInr > 0 ? formatInr(activeMilestone.careerValueInr) : null,
      );
      setCompletedMilestoneName(activeMilestone.name);

      // Best-effort — celebration/badge feedback must never block the
      // milestone completion that was just successfully saved above.
      const eventType = patchResult.stageCompleted ? 'stage_complete' : 'milestone_complete';
      const gamificationResult = await recordMilestoneOrStageEvent(eventType, activeMilestone.id);
      const fallbackCelebration: CelebrationType =
        eventType === 'stage_complete' ? 'stage_celebration' : 'milestone_confetti';
      setCelebrationType(gamificationResult?.celebration_type ?? fallbackCelebration);

      setCompleteOpen(false);
      setCompletedOpen(true);
      setActiveMilestone(null);
      const stillOpen = stage
        ? fresh.stages.find((s) => s.id === stage.id)?.milestones.find((m) => m.status !== 'done')
        : null;
      setExpandedId(stillOpen?.id ?? null);
    } catch {
      // keep modal open on failure
    } finally {
      setSubmitting(false);
    }
  };

  if (!isLoaded || (isSignedIn && loading && !roadmap)) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-dash-header-bg">
        <p className="font-outfit text-sm text-dash-text-faint">Loading…</p>
      </div>
    );
  }

  if (error === 'no_trajectory' || error === 'riser_only' || error || !roadmap || !stage) {
    return (
      <div className="relative min-h-screen bg-dash-header-bg pb-16">
        <div className="mx-auto mt-24 max-w-lg px-4 text-center">
          <p className="font-outfit text-lg text-dash-text-heading">
            {error === 'no_trajectory'
              ? 'Your trajectory is being generated.'
              : error === 'riser_only'
                ? 'Redirecting…' // redirect is already in flight — see the effect above
                : 'Could not load this stage.'}
          </p>
          {error !== 'riser_only' && (
            <Link href="/rise" className="mt-4 inline-block text-brand-green underline">
              Back to Rise
            </Link>
          )}
        </div>
      </div>
    );
  }

  const stageOf = stage.number;

  return (
    <div className="relative min-h-screen bg-dash-header-bg pb-16">
      <CompleteMilestoneModal
        open={completeOpen}
        onClose={() => {
          if (!submitting) {
            setCompleteOpen(false);
            setActiveMilestone(null);
          }
        }}
        onComplete={handleComplete}
        milestoneTitle={activeMilestone?.name}
        skills={activeMilestoneSkills}
        submitting={submitting}
        activitiesIncomplete={!activeMilestoneActivitiesDone}
      />

      <MilestoneCompletedModal
        open={completedOpen}
        onClose={() => setCompletedOpen(false)}
        progressDeltaPct={progressDelta}
        valueUnlockedLabel={valueLabel}
        milestoneName={completedMilestoneName}
        celebrationType={celebrationType}
      />

      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
        <div className="absolute left-[-172px] top-[531px] h-[763px] w-[763px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        <div className="absolute left-[903px] top-[1112px] h-[765px] w-[765px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <header className="animate-fade-up mt-[53px] box-border flex min-h-[92px] w-full flex-col justify-center border border-transparent lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-col gap-3">
            <p className="font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
              Stage {stageOf} of {roadmap.stages.length}
            </p>
            <h1 className="font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-dash-text-heading">
              {stage.name}
            </h1>
            <p className="font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
              {stage.timelineLabel}
              {stage.milestones.length ? ` | ${stage.milestones.length} milestones` : ''}
            </p>
          </div>
          <Link
            href="/rise"
            className="inline-flex h-[50px] w-[180px] shrink-0 items-center justify-center gap-[10px] self-start rounded-[10px] border border-transparent px-5 py-3 font-outfit text-[16px] font-normal text-dash-view-profile-text transition-opacity hover:opacity-90 lg:self-center"
            style={{
              backgroundImage:
                'linear-gradient(#232C3A, #232C3A), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
              backgroundOrigin: 'border-box',
              backgroundClip: 'padding-box, border-box',
            }}
          >
            View Full Roadmap
          </Link>
        </header>

        <div
          className="relative mt-[40px] box-border grid min-h-[255px] w-full grid-cols-1 rounded-[40px] lg:grid-cols-[657px_1fr]"
          style={{ background: 'linear-gradient(90deg, #011E28 0%, #00333D 100%)' }}
        >
          <div
            className="pointer-events-none absolute left-[657px] top-[34px] hidden h-[190px] border-l-[0.67px] border-dash-card-divider lg:block"
            aria-hidden
          />
          <section className="py-7 pl-[48px] pr-8">
            <h2 className="font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
              Stage Progress
            </h2>
            <div className="mt-4 flex w-full max-w-[566px] items-end justify-between gap-4">
              <p className="font-outfit text-[40px] font-semibold capitalize leading-4 tracking-normal text-dash-text-heading">
                {stage.stageCompletionPct}%
              </p>
              <p className="text-right font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal text-dash-text-heading">
                {stage.milestones.filter((m) => m.status === 'done').length}/
                {stage.milestones.length} milestones completed
              </p>
            </div>
            <div className="mt-[17px] h-[11px] w-full max-w-[566px] overflow-hidden rounded-[100px] bg-dash-track-bg">
              <div
                className="h-full rounded-[100px]"
                style={{
                  width: `${stage.stageCompletionPct}%`,
                  background: 'linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                }}
              />
            </div>
            {roadmap.isGated ? (
              <div className="mt-[33px] w-full max-w-[566px]">
                <UpgradePrompt message="Your stage progress unlocks on the Rise plan." />
              </div>
            ) : (
              <div className="mt-[33px] flex h-[29px] w-full max-w-[566px] items-center justify-center rounded-[6px] bg-dash-insight-tag-bg">
                <p className="brand-gradient-text flex h-[21px] w-[354px] max-w-full items-center justify-center text-center font-outfit text-[12px] font-normal leading-5 tracking-normal">
                  {/* D161: this used to show unconditionally, including
                      under a stage already marked completed/100%. */}
                  {stage.status === 'completed' ? 'Stage complete!' : 'Keep going! You are on great track.'}
                </p>
              </div>
            )}
          </section>

          <section className="py-7 pl-[38px] pr-[48px]">
            <p className="font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal text-brand-green">
              Next Milestone
            </p>
            {roadmap.isGated ? (
              <div className="mt-6">
                <UpgradePrompt message="Your next milestone unlocks on the Rise plan." />
              </div>
            ) : nextMilestone && nextMilestone.status !== 'review_pending' ? (
              <>
                <div className="mt-[21px] flex items-end justify-between gap-4">
                  <div className="max-w-full">
                    <h2 className="font-outfit text-[24px] font-semibold leading-[32px] tracking-normal text-dash-text-heading">
                      {nextMilestone.name}
                    </h2>
                    {nextMilestone.completionCriteria ? (
                      <p className="mt-[5px] font-outfit text-[14px] leading-5 text-dash-text-quiet">
                        {nextMilestone.completionCriteria}
                      </p>
                    ) : null}
                  </div>
                </div>
                {nextDetail?.rationale ? (
                  <div className="mt-6 flex min-h-[44px] w-full max-w-[634px] items-center gap-3 rounded-[15px] bg-dash-info-box-bg py-1 pl-[19px] pr-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/why-matters-icon.png"
                      alt=""
                      className="h-[29.31px] w-[29.31px] shrink-0"
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <p className="font-outfit text-[14px] font-normal leading-5 tracking-normal text-dash-text-heading">
                        Why this matters
                      </p>
                      <p className="font-outfit text-[12px] font-light leading-5 tracking-normal text-dash-text-muted-alt">
                        {nextDetail.rationale}
                      </p>
                    </div>
                  </div>
                ) : null}
              </>
            ) : stage.milestones.every((m) => m.status === 'done') ? (
              <p className="mt-6 font-outfit text-[16px] text-dash-text-quiet">
                All milestones in this stage are complete.
              </p>
            ) : (
              // Nothing has real work left, but not everything is formally
              // 'done' yet — the remaining ones are 100%-complete and
              // awaiting Review (see milestoneStatusLabel). Pointing at one
              // of those as "Next Milestone" reads as if there's new work
              // when there isn't; nudge toward reviewing instead.
              <p className="mt-6 font-outfit text-[16px] text-dash-text-quiet">
                All milestones in this stage are ready for review — review them below to keep moving.
              </p>
            )}
          </section>
        </div>

        <div className="mt-[40px] grid min-h-[400px] w-full grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-[54px]">
          <section className="min-h-[400px] w-full rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-[37px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
            <h2 className="font-outfit text-[24px] font-semibold leading-5 text-auth-text">
              Your Milestones
            </h2>

            {roadmap.isGated ? (
              <div className="mt-12">
                <UpgradePrompt message="Detailed milestones and skill gaps unlock on the Rise plan." />
              </div>
            ) : (
            <div className="relative mt-12 flex flex-col gap-2">
              <span
                className="pointer-events-none absolute bottom-[27px] left-[26px] top-[27px] z-0 w-[2px]"
                style={{
                  backgroundImage: 'linear-gradient(#707374 0 3px, transparent 3px 6px)',
                  backgroundSize: '2px 6px',
                  backgroundRepeat: 'repeat-y',
                }}
                aria-hidden
              />

              {stage.milestones.map((milestone, index) => {
                const ui = milestoneUiStatus(milestone, index, stage.milestones);
                const label = milestoneStatusLabel(milestone, ui);
                const expanded = expandedId === milestone.id;
                const detail = actionsByMilestoneId.get(milestone.id);
                const activities = detail?.activities ?? [];
                const actions = detail?.recommendedActions ?? [];
                const rewardValueLabel =
                  milestone.careerValueInr > 0 ? formatInr(milestone.careerValueInr) : null;
                const milestoneDone = milestone.status === 'done';
                // No persisted activities yet (e.g. right after a refine) means
                // nothing to block Review on — only real trajectory_activities
                // rows (not the recommendedActions fallback's local-only
                // checkboxes) count, matching the backend's own gate. Still
                // used below for the "complete all tasks" inline message.
                const allActivitiesDone = activities.every((a) => a.status === 'done');
                // Explicit status, not re-derived from activities — the
                // backend's rollup (trajectory-activity-rollup.ts) and
                // zero-activity generation case (trajectory-job-processor.ts)
                // are the only things that ever set 'review_pending'; this
                // just reflects that single source of truth. The backend's
                // own check on PATCH /milestones/:id remains the real gate
                // regardless of what this button shows.
                const canReview = milestone.status === 'review_pending';

                return (
                  <div key={milestone.id} className="relative z-[1] flex gap-4 pb-10 last:pb-0">
                    <span className="relative z-10 flex h-[54.43px] w-[54.43px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg">
                      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden>
                        <defs>
                          <linearGradient
                            id={`stage-milestone-ring-${index}`}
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
                          stroke={`url(#stage-milestone-ring-${index})`}
                          strokeWidth="5"
                        />
                      </svg>
                      {ui === 'completed' && (
                        <CheckIcon className="absolute h-3 w-3 text-brand-green" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        className="flex w-full flex-wrap items-start justify-between gap-3 text-left"
                        onClick={() =>
                          setExpandedId((id) => (id === milestone.id ? null : milestone.id))
                        }
                      >
                        <h3 className="max-w-full font-outfit text-[20px] font-medium leading-[27px] tracking-normal text-dash-text-heading">
                          {milestone.name}
                        </h3>
                        <div className="flex items-center gap-[13px]">
                          <MilestoneBadge status={ui} label={label} />
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={
                              expanded
                                ? '/images/milestone-chevron-up.png'
                                : '/images/milestone-chevron.png'
                            }
                            alt=""
                            className="h-[9.6px] w-[19.2px] shrink-0"
                            aria-hidden
                          />
                        </div>
                      </button>
                      {milestone.completionCriteria ? (
                        <p className="mt-[14px] font-outfit text-[16px] font-light leading-5 tracking-normal text-dash-text-description">
                          {milestone.completionCriteria}
                        </p>
                      ) : null}

                      {expanded && (
                        <div className="mt-7 box-border flex w-full max-w-full flex-col overflow-hidden rounded-[21.47px] border-[0.36px] border-dash-card-border bg-dash-question-card-bg pt-[28px] shadow-[0px_0px_10.74px_0px_rgba(0,0,0,0.08)]">
                          {activities.length > 0 ? (
                            <ul className="mx-5 mb-4 flex max-w-full flex-col gap-4">
                              {activities.map((activity, actionIndex) => {
                                const done = activity.status === 'done';
                                const busy = activityBusyId === activity.id;
                                return (
                                  <li key={activity.id} className="flex flex-col gap-3">
                                    <div className="flex min-h-[44px] items-center justify-between gap-3">
                                      <button
                                        type="button"
                                        role="checkbox"
                                        aria-checked={done}
                                        aria-disabled={milestoneDone}
                                        disabled={busy || milestoneDone}
                                        onClick={
                                          milestoneDone ? undefined : () => void toggleActivity(activity)
                                        }
                                        className="flex items-center gap-3 text-left disabled:opacity-50"
                                      >
                                        <span
                                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border text-[12px] ${
                                            done
                                              ? 'border-brand-green bg-brand-green text-dash-tab-active-text'
                                              : 'border-dash-card-divider text-transparent'
                                          }`}
                                          aria-hidden
                                        >
                                          ✓
                                        </span>
                                        <span
                                          className={`font-outfit text-[14px] font-medium leading-5 tracking-normal ${
                                            done
                                              ? 'text-dash-text-description line-through'
                                              : 'text-dash-text-heading'
                                          }`}
                                        >
                                          {activity.action}
                                        </span>
                                      </button>
                                    </div>
                                    {/*
                                      Detail lines and the gain line are scope,
                                      not tasks: no checkbox, no click handler,
                                      no checkbox role, and they never affect
                                      completion. Only the action row above is
                                      checkable.
                                    */}
                                    {activity.details && activity.details.length > 0 ? (
                                      <ul className="ml-8 flex list-disc flex-col gap-1 pl-4 marker:text-dash-card-divider">
                                        {activity.details.map((detail) => (
                                          <li
                                            key={detail}
                                            className="font-outfit text-[13px] font-light leading-5 tracking-normal text-dash-text-description"
                                          >
                                            {detail}
                                          </li>
                                        ))}
                                      </ul>
                                    ) : null}
                                    {activity.gain ? (
                                      <p className="ml-8 font-outfit text-[12px] font-normal leading-4 tracking-normal text-dash-text-description">
                                        <span className="font-medium">Outcome: </span>
                                        {activity.gain}
                                      </p>
                                    ) : null}
                                    {actionIndex < activities.length - 1 && (
                                      <div
                                        className="h-0 border-t-[0.67px] border-solid border-dash-card-divider"
                                        aria-hidden
                                      />
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          ) : actions.length === 0 ? (
                            <p className="mx-5 mb-6 font-outfit text-[14px] text-dash-text-description">
                              Recommended actions will appear when available.
                            </p>
                          ) : (
                            /*
                              Read-only fallback. These rows come from the
                              milestone's flat `recommendedActions` and have no
                              activity row behind them, so a tick had nowhere
                              to be saved: it lived in React state and was
                              silently discarded on reload. Presenting a
                              checkbox that never persists is worse than
                              presenting none, so the list is now plainly a
                              preview and says so.
                            */
                            <div className="mx-5 mb-4 flex max-w-full flex-col gap-3">
                              <p className="font-outfit text-[12px] font-normal leading-4 tracking-normal text-dash-text-description">
                                Preview only — this milestone has no trackable
                                actions yet.
                              </p>
                              <ul className="flex max-w-full flex-col gap-4">
                                {actions.map((action, actionIndex) => (
                                  <li
                                    key={`${milestone.id}:${actionIndex}`}
                                    className="flex flex-col gap-3"
                                  >
                                    <div className="flex min-h-[44px] items-center gap-3">
                                      <span
                                        className="h-5 w-5 shrink-0 rounded-[4px] border border-dash-card-divider"
                                        aria-hidden
                                      />
                                      <span className="font-outfit text-[14px] font-medium leading-5 tracking-normal text-dash-text-description">
                                        {action}
                                      </span>
                                    </div>
                                    {actionIndex < actions.length - 1 && (
                                      <div
                                        className="h-0 border-t-[0.67px] border-solid border-dash-card-divider"
                                        aria-hidden
                                      />
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {milestone.status !== 'done' ? (
                            <div className="mt-auto flex flex-col items-center px-[18px] pb-[30px]">
                              <div className="box-border flex min-h-[62px] w-full max-w-[492px] items-center justify-between gap-3 rounded-[15px] bg-dash-ai-badge-alt-bg pl-[14px] pr-[10px] py-2">
                                <div className="flex items-center gap-[9px]">
                                  <span className="relative flex h-[35px] w-[35px] shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-alt2-bg">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src="/images/trophy-xp-icon.png"
                                      alt=""
                                      className="h-[15.26px] w-[15.26px]"
                                      aria-hidden
                                    />
                                  </span>
                                  <div className="flex min-w-0 flex-col justify-center leading-none">
                                    <p className="font-outfit text-[14px] font-light leading-5 tracking-normal text-dash-text-muted-alt">
                                      Complete all actions to finish this milestone
                                    </p>
                                    {rewardValueLabel && (
                                      <div className="flex h-6 items-center gap-[11px]">
                                        <p className="font-outfit text-[16px] font-normal leading-5 tracking-normal text-brand-green">
                                          + {rewardValueLabel}
                                        </p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={!canReview}
                                  aria-disabled={!canReview}
                                  onClick={canReview ? () => openComplete(milestone) : undefined}
                                  className="box-border flex h-[34px] w-[117px] shrink-0 items-center justify-center gap-2 rounded-[12px] bg-dash-primary-btn-bg px-[19.69px] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:opacity-50"
                                >
                                  <span className="font-outfit text-[16px] font-normal leading-6 tracking-normal text-dash-btn-text-bright">
                                    Review
                                  </span>
                                </button>
                              </div>
                              {!allActivitiesDone && (
                                <p
                                  role="alert"
                                  className="mt-2 w-full max-w-[492px] font-outfit text-[13px] font-normal leading-5 tracking-normal text-red-400"
                                >
                                  Complete all tasks before you can review this milestone
                                </p>
                              )}
                            </div>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </section>

          <div className="flex w-full flex-col gap-[52px]">
            <section className="box-border min-h-[200px] w-full rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-[36px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
              <h2 className="font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
                Skills Progress in Current Stage
              </h2>
              {roadmap.isGated ? (
                <UpgradePrompt message="Detailed milestones and skill gaps unlock on the Rise plan." />
              ) : stageSkillProgress.length === 0 ? (
                <p className="mt-6 font-outfit text-[14px] text-dash-insight-body">No skill data yet.</p>
              ) : (
                <div className="mt-6 flex flex-col gap-5">
                  {stageSkillProgress.map((skill, i) => (
                    <div key={skill.skill} className="min-h-[41.33px] w-full">
                      <div className="relative flex items-center justify-between gap-2">
                        <p className="font-outfit text-[15px] font-medium text-dash-text-heading">
                          {skill.skill}
                        </p>
                        <span className="brand-gradient-text font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal">
                          {skill.acquiredPct}%
                        </span>
                      </div>
                      <div className="mt-[13px] h-[8px] w-full overflow-hidden rounded-[100px] bg-dash-badge-gray-bg">
                        <div
                          className="h-full rounded-[100px]"
                          style={{
                            width: `${skill.acquiredPct}%`,
                            backgroundColor: SKILL_COLORS[i % SKILL_COLORS.length],
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {bestLifter && (
              <section className="relative box-border min-h-[294px] w-full max-w-[669px] rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-decision-panel-bg px-[36px] py-[33px]">
                <h2 className="flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
                  Stage Lifter
                </h2>
                <div className="mt-5 flex items-start gap-4">
                  {bestLifter.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={bestLifter.photo_url}
                      alt={bestLifter.name}
                      className="h-[99px] w-[99px] shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div
                      role="img"
                      aria-label={bestLifter.name}
                      className="flex h-[99px] w-[99px] shrink-0 items-center justify-center rounded-full bg-dash-insight-tag-bg font-outfit text-[28px] font-medium text-dash-text-heading"
                    >
                      {bestLifter.name
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase())
                        .join('')}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="flex h-[22px] max-w-full items-center font-outfit text-[20px] font-medium leading-5 tracking-normal text-dash-text-heading">
                      {bestLifter.name}
                    </p>
                    <p className="mt-[3px] flex h-[22px] max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-5 tracking-normal text-dash-text-role">
                      {bestLifter.title}
                    </p>
                    {bestLifter.expertise_tags.length > 0 && (
                      <>
                        <p className="mt-[7px] flex h-[22px] w-[93px] max-w-full items-center whitespace-nowrap font-outfit text-[14px] font-normal leading-5 tracking-normal text-dash-text-role">
                          Specialises in:
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {bestLifter.expertise_tags.slice(0, 2).map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex h-[25px] min-w-[105px] items-center justify-center rounded-[6px] bg-dash-insight-tag-bg px-3"
                            >
                              <span className="brand-gradient-text text-center font-outfit text-[12px] font-normal leading-5 tracking-normal">
                                {tag}
                              </span>
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>
                <Link
                  href={`/lifter/${bestLifter.lifter_id}`}
                  className="absolute right-[36px] top-[164px] flex h-[34px] w-[131px] items-center justify-center rounded-[12px] bg-white text-center font-outfit text-[16px] font-normal leading-6 text-dash-tab-active-text transition-opacity hover:opacity-90"
                >
                  Book Session
                </Link>
              </section>
            )}
          </div>
        </div>

        {stage.blockers.length > 0 && (
          <section className="mt-[64px] box-border min-h-[241px] w-full rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-[37px] py-[33px] shadow-[0px_0px_20.23px_0px_rgba(0,0,0,0.08)]">
            <h2 className="flex h-[34px] w-[439px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
              Things that slow people down
            </h2>
            <ul className="mt-[14px] flex min-h-[133px] w-full max-w-[1239px] flex-col">
              {stage.blockers.map((b) => (
                <li key={b.blocker} className="flex items-start gap-3">
                  <span
                    className="mt-[12.5px] h-[3px] w-[3px] shrink-0 rounded-full bg-dash-text-dimmer"
                    aria-hidden
                  />
                  <p className="font-outfit text-[16px] font-normal leading-7 tracking-normal text-dash-text-dimmer">
                    {b.blocker}
                    {b.howToOvercome ? ` — ${b.howToOvercome}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

export default function StageDetailsPage() {
  return (
    <Suspense
      fallback={
        <div className="relative flex min-h-screen items-center justify-center bg-dash-header-bg">
          <p className="font-outfit text-sm text-dash-text-faint">Loading…</p>
        </div>
      }
    >
      <StageDetailsContent />
    </Suspense>
  );
}
