'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { useAuth } from '@/lib/clerk-react';
import { createAuthedSseFetch } from '@/lib/authed-sse-fetch';
import { config } from '@/config';
import { LIFTER_HOME_URL } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import {
  fetchRefinementStatus,
  fetchRefinePreviewStatus,
  fetchRoadmap,
  fetchTrajectory,
  postCommitRefinePreview,
  postRefinePreview,
  postRefineTrajectory,
  type RefinementPreviewSummary,
  type RefinementStatus,
  type RefineTrajectoryBody,
  type RoadmapData,
} from '@/lib/rise-api';
import { RefinementPreviewModal } from '@/components/ui/RefinementPreviewModal';
import { UpgradePrompt } from '@/components/ui/UpgradePrompt';

function LockIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/profile-metric-padlock-icon.png" alt="" className={`${className} object-contain`} aria-hidden />
  );
}

const MIN_MONTHS = 36;
const MAX_MONTHS = 52;
const WEEKLY_HOURS = [2, 5, 6, 7, 8, 9, 10, 12, 15, 18, 20, 25] as const;

function DragHandleIcon() {
  return (
    <svg width="11" height="18" viewBox="0 0 11 18" fill="none" aria-hidden className="shrink-0">
      <circle cx="2.5" cy="3" r="1.5" fill="#BABABA" />
      <circle cx="8.5" cy="3" r="1.5" fill="#BABABA" />
      <circle cx="2.5" cy="9" r="1.5" fill="#BABABA" />
      <circle cx="8.5" cy="9" r="1.5" fill="#BABABA" />
      <circle cx="2.5" cy="15" r="1.5" fill="#BABABA" />
      <circle cx="8.5" cy="15" r="1.5" fill="#BABABA" />
    </svg>
  );
}

type StageRow = { id: string; number: number; name: string };

export default function EditRoadmapPage() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const router = useRouter();

  const [roadmap, setRoadmap] = useState<RoadmapData | null>(null);
  const [refinement, setRefinement] = useState<RefinementStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState<string | null>(null);

  // A Lifter should never actually see this page — this only happens when a
  // role-blind redirect sends them here by mistake. Bounce them to their real
  // home instead of leaving them on a dead-end.
  useRedirectAwayIfWrongRole(error === 'riser_only', LIFTER_HOME_URL);

  const [timelineMonths, setTimelineMonths] = useState(44);
  const [sliderMin, setSliderMin] = useState(MIN_MONTHS);
  const [sliderMax, setSliderMax] = useState(MAX_MONTHS);
  // null = no real committed value on record yet — never a fabricated
  // default. Only ever sent to the backend once the Riser actually picks one.
  const [weeklyEffort, setWeeklyEffort] = useState<(typeof WEEKLY_HOURS)[number] | null>(null);
  const [stages, setStages] = useState<StageRow[]>([]);
  const [feedback, setFeedback] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [, setIsDraggingTimeline] = useState(false);
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  // Baselines from the last load — timelineMonths/weeklyEffort are only sent
  // on save if they actually differ from these, so an unrelated edit (e.g.
  // just reordering stages) can't silently overwrite either with whatever
  // the control happens to be showing.
  const baselineTimelineMonthsRef = useRef<number | null>(null);
  const baselineWeeklyEffortRef = useRef<number | null>(null);
  const baselineStagesRef = useRef<StageRow[]>([]);
  // Lets "Keep Editing" stop an in-flight preview poll from re-enabling
  // Save Changes late — the poll itself keeps running harmlessly in the
  // background (nothing to cancel server-side, it's just a status read),
  // this only stops it from writing into state once the modal is gone.
  const previewAbortedRef = useRef(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewSummary, setPreviewSummary] = useState<RefinementPreviewSummary | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [confirmingCommit, setConfirmingCommit] = useState(false);

  // Named so the SSE handler below can trigger the same reload the initial
  // mount effect performs, instead of hand-merging partial event payloads.
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [rm, ref, trajRes] = await Promise.all([
        fetchRoadmap(signal),
        fetchRefinementStatus(signal).catch(() => null),
        fetchTrajectory(signal).catch(() => null),
      ]);
      if (signal?.aborted) return;
      setRoadmap(rm);
      setRefinement(ref);
      const loadedStages = rm.stages.map((s) => ({
        id: s.id,
        name: s.name,
        number: s.number,
      }));
      setStages(loadedStages);
      baselineStagesRef.current = loadedStages;
      const est = trajRes?.trajectory?.stats.estCompletionMonths;
      let loadedTimelineMonths: number;
      if (est != null) {
        // Show the real estimate, never a fabricated stand-in. The
        // MIN_MONTHS/MAX_MONTHS window is only a sensible default range for
        // the slider control itself — if the real estimate falls outside
        // it, widen the control's range to include it rather than
        // discarding the real value.
        loadedTimelineMonths = est;
        setSliderMin(Math.min(MIN_MONTHS, est));
        setSliderMax(Math.max(MAX_MONTHS, est));
      } else {
        // No estimate is available at all (not an out-of-range real value) —
        // fall back to the default window's midpoint purely so the control
        // has something to render.
        loadedTimelineMonths = Math.round((MIN_MONTHS + MAX_MONTHS) / 2);
        setSliderMin(MIN_MONTHS);
        setSliderMax(MAX_MONTHS);
      }
      setTimelineMonths(loadedTimelineMonths);
      baselineTimelineMonthsRef.current = loadedTimelineMonths;

      // Real committed weekly-hours pace, if the Riser has ever set one via
      // a refine — never a fabricated default (see the state comment above).
      const rawWeeklyCommitment = trajRes?.trajectory?.stats.weeklyHoursCommitment ?? null;
      const weeklyCommitment =
        rawWeeklyCommitment != null &&
        (WEEKLY_HOURS as readonly number[]).includes(rawWeeklyCommitment)
          ? (rawWeeklyCommitment as (typeof WEEKLY_HOURS)[number])
          : null;
      setWeeklyEffort(weeklyCommitment);
      baselineWeeklyEffortRef.current = weeklyCommitment;
    } catch (err: unknown) {
      if (signal?.aborted) return;
      if (err instanceof Error && err.message === 'no_trajectory') setError('no_trajectory');
      else if (err instanceof Error && err.message === 'riser_only') setError('riser_only');
      else setError('generic');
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

  const timelinePct = useMemo(
    () => ((timelineMonths - sliderMin) / (sliderMax - sliderMin)) * 100,
    [timelineMonths, sliderMin, sliderMax],
  );

  // Same condition both action buttons already gated on — named once so the
  // rest of the page (the editing controls themselves, the lock icon/copy)
  // can react to it consistently instead of only the two buttons at the end
  // silently refusing to do anything.
  const isLocked = refinement != null && !refinement.canRefine;
  // Plan doesn't include refinement at all (Discover: refinementsTotal is
  // always 0) vs. a Rise/Accelerate user who's simply used this cycle's
  // quota — different messaging, since only the first is an upsell.
  const isPlanGated = refinement != null && !refinement.canRefine && refinement.refinementsTotal === 0;
  const lockTitle = !isLocked
    ? undefined
    : isPlanGated
      ? 'Upgrade to Rise to edit your roadmap'
      : refinement?.nextRefineAt
        ? `Next refinement available ${new Date(refinement.nextRefineAt).toLocaleDateString('en-IN')}`
        : 'Refinement is not available right now';

  function handleStageDragStart(index: number) {
    setDragIndex(index);
  }

  function handleStageDragOver(event: DragEvent, index: number) {
    event.preventDefault();
    if (dragIndex === null || dragIndex === index) return;
    setStages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(index, 0, moved);
      return next;
    });
    setDragIndex(index);
  }

  function handleStageDragEnd() {
    setDragIndex(null);
  }

  function removeStage(index: number) {
    setStages((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  }

  // True only when the saved stage list is the loaded one reordered — same
  // ids, same names, nothing added/removed/renamed. Nothing new needs
  // generating in that case, so it commits immediately like today rather
  // than opening a review screen with nothing substantive to review.
  function isPureStageReorder(current: StageRow[], baseline: StageRow[]): boolean {
    if (current.length !== baseline.length) return false;
    const remaining = new Map(baseline.map((s) => [s.id, s.name]));
    for (const s of current) {
      const baseName = remaining.get(s.id);
      if (baseName === undefined) return false;
      if (baseName.trim().toLowerCase() !== s.name.trim().toLowerCase()) return false;
      remaining.delete(s.id);
    }
    return remaining.size === 0;
  }

  function reportRefineError(err: unknown) {
    const msg = err instanceof Error ? err.message : 'refine_failed';
    if (msg.startsWith('cooldown:')) {
      setSubmitMsg(`Cooldown active until ${new Date(msg.slice(9)).toLocaleString('en-IN')}.`);
    } else if (msg === 'PLAN_CANNOT_REFINE') {
      setSubmitMsg('Your plan cannot refine the roadmap.');
    } else {
      setSubmitMsg('Could not apply changes. Try again.');
    }
  }

  async function pollPreview(id: string) {
    const maxAttempts = 45; // ~90s at 2s intervals — matches typical AI refine latency
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await new Promise((r) => setTimeout(r, 2000));
      if (previewAbortedRef.current) return;
      let status;
      try {
        status = await fetchRefinePreviewStatus(id);
      } catch {
        continue; // transient network hiccup — keep polling, never give up on our own
      }
      if (previewAbortedRef.current) return;
      if (status.status === 'ready') {
        setPreviewSummary(status.summary);
        return;
      }
      if (status.status === 'failed' || status.status === 'expired') {
        setPreviewError(
          status.status === 'expired'
            ? 'This preview expired. Close this and try Save Changes again.'
            : 'Could not generate a preview. Close this and try again.',
        );
        return;
      }
      // 'pending' — keep polling.
    }
    if (!previewAbortedRef.current) {
      setPreviewError(
        "Still working — this is taking longer than usual. You can close this and check back on Edit Roadmap shortly; nothing has been saved yet.",
      );
    }
  }

  async function handleApplyChanges() {
    if (submitting) return;
    if (refinement && !refinement.canRefine) {
      setSubmitMsg(
        refinement.nextRefineAt
          ? `Refine available after ${new Date(refinement.nextRefineAt).toLocaleDateString('en-IN')}.`
          : 'Refinement is not available right now.',
      );
      return;
    }
    setSubmitting(true);
    setSubmitMsg(null);
    const body: RefineTrajectoryBody = {
      stages: stages.map((s) => ({ id: s.id, name: s.name })),
      ...(feedback.trim() ? { freeTextRequest: feedback.trim() } : {}),
      // Only sent when actually changed from what was loaded — an
      // unrelated edit (reorder/rename/add/delete a stage) must not
      // silently re-stamp the timeline/effort pacing nothing here touched.
      ...(timelineMonths !== baselineTimelineMonthsRef.current ? { timelineMonths } : {}),
      ...(weeklyEffort !== null && weeklyEffort !== baselineWeeklyEffortRef.current
        ? { weeklyHours: weeklyEffort }
        : {}),
    };
    const pureReorder =
      isPureStageReorder(stages, baselineStagesRef.current) &&
      body.timelineMonths === undefined &&
      body.weeklyHours === undefined &&
      body.freeTextRequest === undefined;

    if (pureReorder) {
      try {
        const result = await postRefineTrajectory(body);
        if (result.reset) {
          setSubmitMsg('Roadmap reset applied.');
          router.push('/rise');
          return;
        }
        setSubmitMsg(
          result.estimatedSeconds
            ? `Changes queued. Estimated ~${result.estimatedSeconds}s.`
            : 'Changes submitted.',
        );
        router.push('/rise');
      } catch (err) {
        reportRefineError(err);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Anything substantive (new/renamed stage, timeline/effort change, or a
    // free-text request) gets reviewed before it's committed. The header
    // button's own "submitting" state only covers kicking the preview job
    // off — the modal's own generating/confirming state takes over once
    // it's open, so "Keep Editing" isn't stuck waiting on a ~90s poll.
    previewAbortedRef.current = false;
    try {
      const { previewId: newPreviewId } = await postRefinePreview(body);
      setPreviewId(newPreviewId);
      setPreviewSummary(null);
      setPreviewError(null);
      setPreviewOpen(true);
      void pollPreview(newPreviewId);
    } catch (err) {
      reportRefineError(err);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmPreview() {
    if (!previewId || confirmingCommit) return;
    setConfirmingCommit(true);
    setPreviewError(null);
    try {
      await postCommitRefinePreview(previewId);
      setPreviewOpen(false);
      router.push('/rise');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'commit_failed';
      setPreviewError(
        msg === 'preview_expired'
          ? 'This preview expired. Close this and try Save Changes again.'
          : 'Could not save your changes. Try again.',
      );
    } finally {
      setConfirmingCommit(false);
    }
  }

  function handleClosePreview() {
    if (confirmingCommit) return;
    previewAbortedRef.current = true;
    setPreviewOpen(false);
    setPreviewId(null);
    setPreviewSummary(null);
    setPreviewError(null);
  }

  if (!isLoaded || (isSignedIn && loading && !roadmap)) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-dash-header-bg">
        <p className="font-outfit text-sm text-dash-text-faint">Loading…</p>
      </div>
    );
  }

  if (error || !roadmap) {
    return (
      <div className="relative min-h-screen bg-dash-header-bg pb-16">
        <div className="mx-auto mt-24 max-w-lg px-4 text-center">
          <p className="font-outfit text-lg text-dash-text-heading">
            {error === 'no_trajectory'
              ? 'Your trajectory is being generated.'
              : error === 'riser_only'
                ? 'Redirecting…' // redirect is already in flight — see the effect above
                : 'Could not load your roadmap.'}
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

  return (
    <div className="relative min-h-screen bg-dash-header-bg pb-16">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
        <div className="absolute left-[-172px] top-[531px] h-[763px] w-[763px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        <div className="absolute left-[922px] top-[1127px] h-[545px] w-[545px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[400px]" />
      </div>

      <RefinementPreviewModal
        open={previewOpen}
        onClose={handleClosePreview}
        summary={previewSummary}
        onConfirm={() => void handleConfirmPreview()}
        confirming={confirmingCommit}
        error={previewError}
      />

      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <header className="mt-[53px] flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 className="flex min-h-7 max-w-full items-center font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-dash-text-heading">
              Edit Roadmap
            </h1>
            <p className="mt-3 flex min-h-5 max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
              Make changes to personalise your journey. Review your changes before saving
            </p>
            {refinement && !isLocked ? (
              <p className="mt-2 font-outfit text-[14px] text-dash-insight-body">
                Refinements remaining:{' '}
                {refinement.isUnlimited
                  ? 'Unlimited'
                  : `${refinement.refinementsRemaining}/${refinement.refinementsTotal}`}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void handleApplyChanges()}
            disabled={submitting || previewOpen || isLocked}
            title={lockTitle}
            className="inline-flex h-[50px] w-[216px] shrink-0 items-center justify-center gap-2.5 rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <span className="flex h-[13px] min-w-[123px] items-center justify-center gap-2 text-center">
              {isLocked ? (
                <>
                  <LockIcon />
                  Locked
                </>
              ) : submitting ? (
                'Applying…'
              ) : (
                'Save Changes'
              )}
            </span>
          </button>
        </header>

        {/* Locked-state banner — explains *why* nothing on this page can be
            saved before the Riser spends time editing, not just at the
            Save button. Plan-gated (Discover, refinementsTotal always 0)
            gets an upsell; a Rise/Accelerate user who's used this cycle's
            quota gets a cooldown date instead — never the upsell, they
            already have the feature. */}
        {isLocked && refinement && (
          isPlanGated ? (
            <UpgradePrompt
              icon={<LockIcon className="h-4 w-4 shrink-0" />}
              message="Editing your roadmap (timeline, weekly effort, stages) is a Rise plan feature — you're on the free Discover plan."
            />
          ) : (
            <p className="mt-4 flex items-center gap-2 font-outfit text-[14px] text-dash-insight-body">
              <LockIcon className="h-4 w-4 shrink-0" />
              <span>
                {refinement.refinementsRemaining === 0
                  ? `You've used all ${refinement.refinementsTotal} refinements this cycle`
                  : "You're in the cooldown period after your last refinement"}
                {' — the controls below are locked until your next one is available'}
                {refinement.nextRefineAt
                  ? ` on ${new Date(refinement.nextRefineAt).toLocaleDateString('en-IN')}`
                  : ''}
                .
              </span>
            </p>
          )
        )}

        {submitMsg ? (
          <p className="mt-4 font-outfit text-[14px] text-brand-green">{submitMsg}</p>
        ) : null}

        <div className="mt-10 grid grid-cols-1 gap-6 xl:grid-cols-2 xl:gap-[54px]">
          <section
            className="relative box-border flex min-h-[255px] w-full max-w-[673px] flex-col overflow-hidden rounded-bl-[40px] rounded-tl-[40px] bg-cover bg-center bg-no-repeat px-8 py-7"
            style={{
              backgroundImage: 'url(/images/edit-roadmap-timeline-bg.png)',
            }}
          >
            <h2 className="flex h-[34px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
              Overall Timeline
            </h2>
            <p className="mt-2 flex min-h-[29px] max-w-full items-center font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-insight-body">
              Drag to compress or relax timeline. Milestones will respace proportionally
            </p>
            <div className="relative mt-8 w-full max-w-[596px]">
              <div className="mb-[22px] flex items-center justify-between">
                <span className="font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal text-dash-text-heading">
                  {sliderMin} months
                </span>
                <span className="text-right font-outfit text-[16px] font-normal capitalize leading-4 tracking-normal text-dash-text-heading">
                  {sliderMax} months
                </span>
              </div>
              <div className="relative">
                <div className="relative h-[11px] w-full overflow-hidden rounded-[100px] bg-dash-track-bg">
                  <div
                    className="absolute left-0 top-1/2 h-[10.84px] max-w-full -translate-y-1/2 rounded-[100px]"
                    style={{
                      width: `${timelinePct}%`,
                      background: 'linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                    }}
                  />
                </div>
                <span
                  className="pointer-events-none absolute top-1/2 z-20 flex h-[24.44px] w-[24.44px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-0 bg-white outline-none ring-0 shadow-[0px_5.43px_5.43px_0px_var(--color-dash-shadow-medium)]"
                  style={{ left: `clamp(12.22px, ${timelinePct}%, calc(100% - 12.22px))` }}
                  aria-hidden
                >
                  <span
                    className="h-[13.58px] w-[13.58px] rounded-full"
                    style={{
                      background: 'linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                    }}
                  />
                </span>
                <input
                  type="range"
                  min={sliderMin}
                  max={sliderMax}
                  value={timelineMonths}
                  onChange={(e) => setTimelineMonths(Number(e.target.value))}
                  onPointerDown={() => setIsDraggingTimeline(true)}
                  onPointerUp={() => setIsDraggingTimeline(false)}
                  disabled={isLocked}
                  title={lockTitle}
                  aria-label="Overall timeline in months"
                  className="edit-roadmap-range absolute left-0 top-1/2 z-30 h-[24.44px] w-full -translate-y-1/2 cursor-pointer appearance-none bg-transparent disabled:cursor-not-allowed"
                />
              </div>
              <div className="relative mt-3 h-[29px]">
                <span
                  className="absolute flex h-[29px] w-[131px] -translate-x-1/2 items-center justify-center whitespace-nowrap font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-insight-body"
                  style={{ left: `clamp(65.5px, ${timelinePct}%, calc(100% - 65.5px))` }}
                >
                  {timelineMonths !== baselineTimelineMonthsRef.current
                    ? `${timelineMonths} months`
                    : 'Current Roadmap'}
                </span>
              </div>
            </div>
          </section>

          <section className="box-border flex min-h-[255px] w-full max-w-[654px] flex-col rounded-[40px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-8 py-7 shadow-[0px_0px_15px_0px_var(--color-dash-shadow-soft)]">
            <h2 className="flex h-[34px] max-w-full items-center font-outfit text-[24px] font-semibold leading-5 tracking-normal text-dash-text-heading">
              Weekly Effort
            </h2>
            <p className="mt-2 flex min-h-[56px] max-w-full items-start font-outfit text-[16px] font-normal leading-6 tracking-normal text-dash-insight-body">
              Update the pacing constraint you set at setup. More hours per week means shorter
              stages, denser action items
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {WEEKLY_HOURS.map((hours) => {
                const selected = weeklyEffort === hours;
                return (
                  <button
                    key={hours}
                    type="button"
                    onClick={() => setWeeklyEffort(hours)}
                    disabled={isLocked}
                    title={lockTitle}
                    className={`box-border flex h-[38px] w-[85px] shrink-0 items-center justify-center gap-2.5 rounded-[10px] px-5 py-3 font-outfit text-[14px] font-normal leading-[13px] tracking-normal outline-none transition-opacity hover:opacity-90 focus:outline-none disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:opacity-40 ${
                      selected
                        ? 'border-0 text-white'
                        : 'border border-solid border-dash-outline-border bg-dash-view-profile-bg text-dash-view-profile-text'
                    }`}
                    style={
                      selected
                        ? {
                            background: 'linear-gradient(90deg, #0B9BC1 1.1%, #052E1F 101.2%)',
                          }
                        : undefined
                    }
                  >
                    <span className="flex h-[13px] min-w-[45px] items-center justify-center whitespace-nowrap text-center">
                      {hours} hours
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="box-border flex min-h-[430px] w-full max-w-[674px] flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-8 py-7 shadow-[0px_0px_20.23px_0px_var(--color-dash-shadow-soft)]">
            <h2 className="flex h-5 max-w-full items-center font-outfit text-[24px] font-semibold leading-[26.97px] tracking-normal text-dash-text-heading">
              Stages
            </h2>
            <p className="mt-3 flex h-[19px] max-w-full items-center font-outfit text-[16px] font-light leading-5 tracking-normal text-dash-text-description">
              Drag to reorder the stages
            </p>
            <div className="mt-8 flex flex-col gap-4">
              {stages.map((stage, index) => {
                const isEditing = editingStageId === stage.id;
                return (
                  <div
                    key={stage.id}
                    draggable={!isEditing && !isLocked}
                    onDragStart={() => handleStageDragStart(index)}
                    onDragOver={(event) => handleStageDragOver(event, index)}
                    onDragEnd={handleStageDragEnd}
                    title={isLocked ? lockTitle : undefined}
                    className={`box-border flex h-[60px] w-full max-w-[607px] items-center gap-4 rounded-[15px] border-[0.36px] border-[#1E2227] bg-[#202732] px-5 shadow-[0px_0px_10.74px_0px_#00000014] ${
                      isLocked ? 'cursor-not-allowed opacity-50' : 'cursor-grab active:cursor-grabbing'
                    } ${dragIndex === index ? 'opacity-70' : ''}`}
                  >
                    <DragHandleIcon />
                    <span className="flex h-6 shrink-0 items-center font-outfit text-[14px] font-normal leading-[19px] tracking-normal text-dash-text-light-gray">
                      Stage {stage.number}-
                    </span>
                    {isEditing ? (
                      <input
                        type="text"
                        autoFocus
                        value={stage.name}
                        onChange={(e) => {
                          const value = e.target.value;
                          setStages((prev) =>
                            prev.map((s, i) => (i === index ? { ...s, name: value } : s)),
                          );
                        }}
                        onBlur={() => setEditingStageId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') setEditingStageId(null);
                        }}
                        aria-label={`Stage ${stage.number} name`}
                        className="h-6 min-w-0 flex-1 border-none bg-transparent font-outfit text-[14px] font-normal leading-[19px] tracking-normal text-dash-text-light-gray outline-none focus:outline-none"
                      />
                    ) : (
                      <span className="h-6 min-w-0 flex-1 truncate font-outfit text-[14px] font-normal leading-[19px] tracking-normal text-dash-text-light-gray">
                        {stage.name}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingStageId(isEditing ? null : stage.id)}
                      disabled={isLocked}
                      title={lockTitle}
                      aria-label={isEditing ? 'Done editing stage name' : `Edit stage ${stage.number} name`}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-dash-text-light-gray transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      {isEditing ? (
                        <svg viewBox="0 0 12 12" fill="none" className="h-3 w-3" aria-hidden>
                          <path d="M2.5 6.2l2.2 2.2 4.8-5" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src="/images/edit-icon.png" alt="" className="h-3.5 w-3.5 object-contain" aria-hidden />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeStage(index)}
                      disabled={stages.length <= 1 || isLocked}
                      title={lockTitle}
                      aria-label={`Delete stage ${stage.number}`}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-dash-text-light-gray transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                    >
                      <svg viewBox="0 0 14 14" fill="none" className="h-3.5 w-3.5" aria-hidden>
                        <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" />
                      </svg>
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() =>
                setStages((prev) => [
                  ...prev,
                  {
                    id: `custom-${Date.now()}`,
                    number: prev.length + 1,
                    name: `Custom stage ${prev.length + 1}`,
                  },
                ])
              }
              disabled={isLocked}
              title={lockTitle}
              className="mt-auto ml-auto flex h-[34px] w-[174px] items-center justify-end text-right font-outfit text-[18px] font-normal leading-5 tracking-normal text-brand-green transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:opacity-40"
            >
              + Add Custom Stage
            </button>
          </section>

          <section className="box-border flex min-h-[430px] w-full max-w-[655px] flex-col rounded-[40.46px] border-[0.67px] border-dash-card-border bg-dash-card-bg/70 px-8 py-7 shadow-[0px_0px_20.23px_0px_var(--color-dash-shadow-soft)]">
            <label className="block">
              <span className="flex min-h-5 max-w-full items-center font-outfit text-[24px] font-semibold leading-[26.97px] tracking-normal text-dash-text-heading">
                Let us know what you&apos;d like to change (optional)
              </span>
              <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                disabled={isLocked}
                title={lockTitle}
                placeholder='e.g. "I want more system design practice, fewer theory-based tasks, and a roadmap focused on hands-on projects."'
                className="mt-8 box-border h-[109px] w-full max-w-[594px] resize-none rounded-[12px] border-none bg-dash-select-bg px-4 py-3 font-outfit text-[16px] font-normal leading-none tracking-normal text-dash-text-heading outline-none placeholder:text-dash-select-placeholder focus:outline-none disabled:cursor-not-allowed disabled:opacity-40"
              />
            </label>

            <div
              className="mt-6 mr-[-32px] h-0 w-[calc(100%+32px)] border-t-[0.67px] border-solid border-dash-card-divider"
              aria-hidden
            />

            <div className="mt-auto pt-6">
              <p className="flex h-[34px] w-[453px] max-w-full items-center font-outfit text-[20px] font-normal leading-5 tracking-normal text-dash-text-heading">
                Changed your goal?
              </p>
              <p className="mt-1 flex min-h-[56px] w-[595px] max-w-full items-start font-outfit text-[16px] font-normal leading-6 tracking-normal text-dash-insight-body">
                Update your goal and we&apos;ll create a revised roadmap based on your experience and
                progress so far.
              </p>
              <Link
                href="/change-career-goal"
                className="mt-4 inline-flex h-[50px] w-full max-w-[589px] items-center justify-center gap-2.5 rounded-[10px] border border-transparent px-5 py-3 font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-dash-view-profile-text transition-opacity hover:opacity-90"
                style={{
                  backgroundImage:
                    'linear-gradient(#232C3A, #232C3A), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
                  backgroundOrigin: 'border-box',
                  backgroundClip: 'padding-box, border-box',
                }}
              >
                <span className="flex h-[13px] w-[147px] items-center justify-center text-center">
                  Change Career Goal
                </span>
              </Link>
              <button
                type="button"
                disabled={submitting || isLocked}
                title={lockTitle}
                onClick={() =>
                  void (async () => {
                    setSubmitting(true);
                    setSubmitMsg(null);
                    try {
                      await postRefineTrajectory({ resetToOriginal: true });
                      router.push('/rise');
                    } catch {
                      setSubmitMsg('Could not reset roadmap.');
                    } finally {
                      setSubmitting(false);
                    }
                  })()
                }
                className="mt-3 inline-flex h-[40px] w-full max-w-[589px] items-center justify-center gap-2 font-outfit text-[14px] font-normal text-brand-green transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {isLocked ? (
                  <>
                    <LockIcon className="h-3 w-3" />
                    Locked
                  </>
                ) : (
                  'Reset to Original Path'
                )}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
