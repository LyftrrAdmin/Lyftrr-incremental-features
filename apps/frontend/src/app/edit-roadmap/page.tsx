'use client';

import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';
import { LIFTER_HOME_URL } from '@/lib/auth-redirect';
import { useRedirectAwayIfWrongRole } from '@/hooks/useRedirectAwayIfWrongRole';
import {
  fetchRefinementStatus,
  fetchRoadmap,
  fetchTrajectory,
  postRefineTrajectory,
  type RefinementStatus,
  type RoadmapData,
} from '@/lib/rise-api';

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
  const [weeklyEffort, setWeeklyEffort] = useState<(typeof WEEKLY_HOURS)[number]>(5);
  const [stages, setStages] = useState<StageRow[]>([]);
  const [feedback, setFeedback] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [isDraggingTimeline, setIsDraggingTimeline] = useState(false);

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
      setStages(
        rm.stages.map((s) => ({
          id: s.id,
          name: s.name,
          number: s.number,
        })),
      );
      const est = trajRes?.trajectory?.stats.estCompletionMonths;
      if (est != null) {
        // Show the real estimate, never a fabricated stand-in. The
        // MIN_MONTHS/MAX_MONTHS window is only a sensible default range for
        // the slider control itself — if the real estimate falls outside
        // it, widen the control's range to include it rather than
        // discarding the real value.
        setTimelineMonths(est);
        setSliderMin(Math.min(MIN_MONTHS, est));
        setSliderMax(Math.max(MAX_MONTHS, est));
      } else {
        // No estimate is available at all (not an out-of-range real value) —
        // fall back to the default window's midpoint purely so the control
        // has something to render.
        setTimelineMonths(Math.round((MIN_MONTHS + MAX_MONTHS) / 2));
        setSliderMin(MIN_MONTHS);
        setSliderMax(MAX_MONTHS);
      }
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
            void load();
          }
        },
        onerror: () => {
          // Returning (not throwing) lets the client retry with backoff.
        },
      }).catch(() => { /* aborted on unmount */ });
    })();

    return () => ctrl.abort();
  }, [isLoaded, isSignedIn, getToken, load]);

  const timelinePct = useMemo(
    () => ((timelineMonths - sliderMin) / (sliderMax - sliderMin)) * 100,
    [timelineMonths, sliderMin, sliderMax],
  );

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
    try {
      const body = {
        timelineMonths,
        weeklyHours: weeklyEffort,
        stageOrder: stages.map((s) => s.name),
        ...(feedback.trim() ? { freeTextRequest: feedback.trim() } : {}),
      };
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
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'refine_failed';
      if (msg.startsWith('cooldown:')) {
        setSubmitMsg(`Cooldown active until ${new Date(msg.slice(9)).toLocaleString('en-IN')}.`);
      } else if (msg === 'PLAN_CANNOT_REFINE') {
        setSubmitMsg('Your plan cannot refine the roadmap.');
      } else {
        setSubmitMsg('Could not apply changes. Try again.');
      }
    } finally {
      setSubmitting(false);
    }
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

      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <header className="mt-[53px] flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h1 className="flex min-h-7 max-w-full items-center font-outfit text-[30px] font-medium leading-[26.97px] tracking-normal text-dash-text-heading">
              Edit Roadmap
            </h1>
            <p className="mt-3 flex min-h-5 max-w-full items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-dash-text-faint">
              Make changes to personalise your journey. Review your changes before saving
            </p>
            {refinement ? (
              <p className="mt-2 font-outfit text-[14px] text-dash-insight-body">
                Refinements remaining: {refinement.refinementsRemaining}/{refinement.refinementsTotal}
                {!refinement.canRefine && refinement.nextRefineAt
                  ? ` · Next: ${new Date(refinement.nextRefineAt).toLocaleDateString('en-IN')}`
                  : ''}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void handleApplyChanges()}
            disabled={submitting || (refinement != null && !refinement.canRefine)}
            className="inline-flex h-[50px] w-[216px] shrink-0 items-center justify-center gap-2.5 rounded-[10px] bg-dash-primary-btn-bg px-5 py-3 font-outfit text-[16px] font-medium leading-[13px] tracking-normal text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <span className="flex h-[13px] min-w-[123px] items-center justify-center text-center">
              {submitting ? 'Applying…' : 'Save Changes'}
            </span>
          </button>
        </header>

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
                  aria-label="Overall timeline in months"
                  className="edit-roadmap-range absolute left-0 top-1/2 z-30 h-[24.44px] w-full -translate-y-1/2 cursor-pointer appearance-none bg-transparent"
                />
              </div>
              <div className="relative mt-3 h-[29px]">
                <span
                  className="absolute flex h-[29px] w-[131px] -translate-x-1/2 items-center justify-center whitespace-nowrap font-outfit text-[16px] font-normal leading-5 tracking-normal text-dash-insight-body"
                  style={{ left: `clamp(65.5px, ${timelinePct}%, calc(100% - 65.5px))` }}
                >
                  {isDraggingTimeline ? `${timelineMonths} months` : 'Current Roadmap'}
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
                    className={`box-border flex h-[38px] w-[85px] shrink-0 items-center justify-center gap-2.5 rounded-[10px] px-5 py-3 font-outfit text-[14px] font-normal leading-[13px] tracking-normal outline-none transition-opacity hover:opacity-90 focus:outline-none ${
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
              {stages.map((stage, index) => (
                <div
                  key={stage.id}
                  draggable
                  onDragStart={() => handleStageDragStart(index)}
                  onDragOver={(event) => handleStageDragOver(event, index)}
                  onDragEnd={handleStageDragEnd}
                  className={`box-border flex h-[60px] w-full max-w-[607px] cursor-grab items-center gap-4 rounded-[15px] border-[0.36px] border-[#1E2227] bg-[#202732] px-5 shadow-[0px_0px_10.74px_0px_#00000014] active:cursor-grabbing ${
                    dragIndex === index ? 'opacity-70' : ''
                  }`}
                >
                  <DragHandleIcon />
                  <span className="flex h-6 shrink-0 items-center font-outfit text-[14px] font-normal leading-[19px] tracking-normal text-dash-text-light-gray">
                    Stage {stage.number}-
                  </span>
                  <input
                    type="text"
                    value={stage.name}
                    onChange={(e) => {
                      const value = e.target.value;
                      setStages((prev) =>
                        prev.map((s, i) => (i === index ? { ...s, name: value } : s)),
                      );
                    }}
                    aria-label={`Stage ${stage.number} name`}
                    className="h-6 min-w-0 flex-1 border-none bg-transparent font-outfit text-[14px] font-normal leading-[19px] tracking-normal text-dash-text-light-gray outline-none focus:outline-none"
                  />
                </div>
              ))}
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
              className="mt-auto ml-auto flex h-[34px] w-[174px] items-center justify-end text-right font-outfit text-[18px] font-normal leading-5 tracking-normal text-brand-green transition-opacity hover:opacity-90"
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
                placeholder='e.g. "I want more system design practice, fewer theory-based tasks, and a roadmap focused on hands-on projects."'
                className="mt-8 box-border h-[109px] w-full max-w-[594px] resize-none rounded-[12px] border-none bg-dash-select-bg px-4 py-3 font-outfit text-[16px] font-normal leading-none tracking-normal text-dash-text-heading outline-none placeholder:text-dash-select-placeholder focus:outline-none"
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
                href="/rise"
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
                disabled={submitting || (refinement != null && !refinement.canRefine)}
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
                className="mt-3 inline-flex h-[40px] w-full max-w-[589px] items-center justify-center font-outfit text-[14px] font-normal text-brand-green transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                Reset to Original Path
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
