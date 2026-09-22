'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import {
  TRAJECTORY_SLOW_NOTICE_MS,
  TRAJECTORY_STALE_NOTICE_MS,
} from '@lyftrr/constants';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';
import { createAuthedSseFetch } from '@/lib/authed-sse-fetch';
import { createSseLiveness, pollTrajectoryStatus } from '@/lib/trajectory-polling';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { fetchTrajectory, postTrajectoryPacing, postTrajectoryRetry } from '@/lib/rise-api';

const WEEKLY_HOURS = [2, 5, 6, 7, 8, 9, 10, 12, 15, 18, 20] as const;
const BUDGET_BANDS = ['2-5K', '5-10K', '10-20K', 'flexible'] as const;

function buildStatusMessages(salaryLpa: string | null): string[] {
  return [
    'Skipping what you already know',
    'Pacing your roadmap to your schedule',
    salaryLpa
      ? `Anchoring salary journey to ₹${salaryLpa}L…`
      : 'Anchoring your salary journey…',
    'Validating timelines & milestones..',
  ];
}

export default function RoadmapLoadingPage() {
  const router = useRouter();
  const { userId, getToken } = useAuth();
  const [statusIndex, setStatusIndex] = useState(0);
  // Truth lives on the backend only (CLAUDE.md) — `failed` is only ever set
  // by an authoritative signal (SSE failed/escalated), never by elapsed
  // client time or a poll batch merely running out (DRIFT-061).
  const [failed, setFailed] = useState(false);
  // Both purely cosmetic — change what's shown, never whether the wait ends.
  const [isSlow, setIsSlow] = useState(false);
  const [isStale, setIsStale] = useState(false);
  // Also cosmetic (not a truth signal) — set on the 'queued' SSE event, cleared
  // on 'progress'. Under concurrent load a job can sit queued for a while
  // before a worker slot frees up; without this the wait looked identical to
  // active generation, with no indication the Riser was just waiting in line.
  const [isQueued, setIsQueued] = useState(false);
  // Bumped to restart the SSE/poll subscription effect below after a retry —
  // an actual reconnect, not a page reload.
  const [retryNonce, setRetryNonce] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [salaryLpa, setSalaryLpa] = useState<string | null>(null);
  const [phase, setPhase] = useState<'loading' | 'pacing' | 'building'>('loading');
  const [weeklyHours, setWeeklyHours] = useState<(typeof WEEKLY_HOURS)[number]>(5);
  const [budgetBand, setBudgetBand] = useState<(typeof BUDGET_BANDS)[number]>('2-5K');
  const [pacingError, setPacingError] = useState<string | null>(null);
  const [savingPacing, setSavingPacing] = useState(false);
  const statusMessages = buildStatusMessages(salaryLpa);

  useEffect(() => {
    const ac = new AbortController();
    fetchTrajectory(ac.signal)
      .then((res) => {
        if (ac.signal.aborted) return;
        setSalaryLpa(res.trajectory?.salaryLpa ?? null);
        setPhase(res.trajectory?.stats.weeklyHoursCommitment == null ? 'pacing' : 'building');
      })
      .catch(() => {
        if (!ac.signal.aborted) {
          setSalaryLpa(null);
          setPhase('pacing');
        }
      });
    return () => ac.abort();
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setStatusIndex((i) => (i + 1) % statusMessages.length);
    }, 5000);
    return () => window.clearInterval(id);
  }, [statusMessages.length]);

  // Real-time completion via the same BullMQ-job -> Redis pub/sub -> SSE path
  // trajectory/generating already uses (publishTrajectoryGen 'complete' on
  // /api/trajectory/events). This is a fresh page load, so a new SSE
  // connection is opened here rather than reusing one — the bounded poll is
  // only a backstop for the race where the job finishes before the SSE
  // connection is established (Redis pub/sub has no replay).
  async function handlePacingContinue() {
    if (savingPacing) return;
    setSavingPacing(true);
    setPacingError(null);
    try {
      await postTrajectoryPacing({ weeklyHours, learningBudgetBand: budgetBand });
      setPhase('building');
    } catch {
      setPacingError('Could not save your pace. Try again.');
    } finally {
      setSavingPacing(false);
    }
  }

  useEffect(() => {
    if (!userId || phase !== 'building') return;

    const ctrl = new AbortController();
    const pollCtrl = new AbortController();
    const doneRef = { current: false };
    // Recency-based, not a sticky "ever alive" flag — a silent SSE reconnect
    // can swallow the one terminal event (Redis pub/sub has no replay), so
    // the poll loop below needs to notice the stream going quiet again, not
    // just that it once said hello (DRIFT-079). Still skips starting new
    // poll batches while the stream is genuinely, recently alive — avoiding
    // the hundreds of redundant /status requests a fully unconditional poll
    // used to send on a long (multi-minute/retried) generation.
    const sseLiveness = createSseLiveness();

    // Both timers below are purely cosmetic — they never end the wait.
    const slowNoticeTimer = setTimeout(() => {
      if (!doneRef.current) setIsSlow(true);
    }, TRAJECTORY_SLOW_NOTICE_MS);
    const staleNoticeTimer = setTimeout(() => {
      if (!doneRef.current) setIsStale(true);
    }, TRAJECTORY_STALE_NOTICE_MS);

    function finish(outcome: 'complete' | 'failed') {
      if (doneRef.current) return;
      doneRef.current = true;
      clearTimeout(slowNoticeTimer);
      clearTimeout(staleNoticeTimer);
      ctrl.abort();
      pollCtrl.abort();
      if (outcome === 'complete') {
        router.push(RISER_HOME_URL);
      } else {
        setFailed(true);
      }
    }

    function handleData(raw: string) {
      sseLiveness.markAlive();
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }
      if (msg['type'] === 'queued') setIsQueued(true);
      if (msg['type'] === 'progress') setIsQueued(false);
      if (msg['type'] === 'complete') finish('complete');
      if (msg['type'] === 'failed' || msg['type'] === 'escalated') finish('failed');
    }

    void (async () => {
      // Fail fast if there's no session at all — not reused below, where a
      // fresh token is fetched per poll batch instead (see that loop's comment).
      if (!(await getToken())) {
        finish('failed');
        return;
      }

      void fetchEventSource(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/events`, {
        fetch: createAuthedSseFetch(getToken),
        signal: ctrl.signal,
        openWhenHidden: true,
        onmessage: (ev) => handleData(ev.data),
        onerror: () => {
          // Retry with backoff — the poll backstop below covers a hard failure.
        },
      }).catch(() => {});

      // Give SSE a moment to prove itself before polling at all — the common
      // case (a healthy connection) then never polls a single time.
      await new Promise((r) => setTimeout(r, 3000));

      // A 'timeout' return means this batch didn't hear a terminal state
      // yet — not that anything failed — so it keeps polling rather than
      // giving up; only 'complete' or an authoritative 'failed' ends the
      // wait (DRIFT-061). Each batch fetches its OWN fresh token right
      // before use and deliberately uses pollTrajectoryStatus's default
      // (~29s) attempt budget rather than a much longer one — a Clerk
      // session token is only valid ~60s, and the previous code fetched one
      // token ONCE for the entire loop (batches of ~145s each, repeated for
      // as long as generation took), so every request went stale partway
      // into the very first batch and kept hitting 401 unauthorized for the
      // rest of the wait — harmless here only because SSE happened to still
      // be healthy and delivered the real completion signal itself.
      while (!pollCtrl.signal.aborted && !doneRef.current) {
        if (sseLiveness.isAlive()) {
          await new Promise((r) => setTimeout(r, 5000));
          continue;
        }
        const token = await getToken();
        if (pollCtrl.signal.aborted) return;
        if (!token) {
          await new Promise((r) => setTimeout(r, 5000));
          continue;
        }
        const outcome = await pollTrajectoryStatus(token, { signal: pollCtrl.signal });
        if (pollCtrl.signal.aborted) return;
        if (outcome === 'timeout') continue;
        finish(outcome);
        return;
      }
    })();

    return () => {
      clearTimeout(slowNoticeTimer);
      clearTimeout(staleNoticeTimer);
      ctrl.abort();
      pollCtrl.abort();
    };
  }, [userId, getToken, router, phase, retryNonce]);

  async function handleRetry() {
    if (retrying) return;
    setRetrying(true);
    setRetryError(null);
    try {
      await postTrajectoryRetry();
      // Restart the SSE/poll subscription effect for the new job, instead of
      // window.location.reload() — same page, same loading UI, no full reload.
      setFailed(false);
      setIsSlow(false);
      setIsStale(false);
      setIsQueued(false);
      setRetryNonce((n) => n + 1);
    } catch (err) {
      setRetryError(
        err instanceof Error && err.message === 'not_retryable'
          ? "This couldn't be automatically retried — please contact support."
          : err instanceof Error && err.message === 'generation_in_progress'
            ? 'Already retrying — this should finish shortly.'
            : 'Could not retry right now. Please try again in a moment.',
      );
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div className="relative min-h-[calc(100vh-74px)] overflow-hidden bg-dash-header-bg">
      <div className="relative mx-auto min-h-[calc(100vh-74px)] w-full max-w-[1440px]">
        {/* Ambient shades — same as questionnaire pages, above the dim so they read the same */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ellipse-5336.png"
          alt=""
          className="pointer-events-none absolute left-[1040px] top-[63px] z-[3] h-[363px] w-[363px] max-w-none origin-center scale-[1.75] opacity-100"
          aria-hidden
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/ellipse-5338.png"
          alt=""
          className="pointer-events-none absolute left-[900px] top-[718px] z-[3] h-[511px] w-[511px] max-w-none origin-center scale-125 opacity-100"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute left-[-65px] top-[565px] z-[3] h-[511px] w-[511px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]"
          aria-hidden
        />

        {phase === 'pacing' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center px-4">
            <form
              className="w-full max-w-[520px] rounded-[28px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-8 py-10"
              onSubmit={(e) => {
                e.preventDefault();
                void handlePacingContinue();
              }}
            >
              <h1 className="font-outfit text-[22px] font-semibold text-dash-text-heading">
                Pace your roadmap
              </h1>
              <p className="mt-2 font-outfit text-[14px] text-dash-filter-label">
                These answers personalise milestone timing before we build your Rise page.
              </p>
              <fieldset className="mt-8">
                <legend className="font-outfit text-[16px] font-medium text-dash-text-heading">
                  Time you can invest per week
                </legend>
                <div className="mt-4 flex flex-wrap gap-2">
                  {WEEKLY_HOURS.map((hours) => (
                    <button
                      key={hours}
                      type="button"
                      onClick={() => setWeeklyHours(hours)}
                      className={`rounded-[10px] px-3 py-2 font-outfit text-[14px] ${
                        weeklyHours === hours
                          ? 'bg-auth-btn text-white'
                          : 'bg-dash-select-bg text-dash-text-role'
                      }`}
                    >
                      {hours} hrs
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="mt-8 block font-outfit text-[16px] font-medium text-dash-text-heading">
                Learning budget
                <div className="relative mt-3">
                  <select
                    className="h-[50px] w-full appearance-none rounded-[12px] bg-dash-select-bg px-5 pr-10 font-outfit text-[16px] text-dash-text-heading"
                    value={budgetBand}
                    onChange={(e) =>
                      setBudgetBand(e.target.value as (typeof BUDGET_BANDS)[number])
                    }
                  >
                    {BUDGET_BANDS.map((band) => (
                      <option key={band} value={band}>
                        {band === 'flexible' ? 'Flexible / not sure' : `Rs ${band}`}
                      </option>
                    ))}
                  </select>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 20 20"
                    fill="none"
                    aria-hidden
                    className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2"
                  >
                    <path
                      d="M5 7.5L10 12.5L15 7.5"
                      stroke="#93A9A2"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </label>
              {pacingError && (
                <p className="mt-4 font-outfit text-[13px] text-dash-badge-red">{pacingError}</p>
              )}
              <button
                type="submit"
                disabled={savingPacing}
                className="mt-8 flex h-[50px] w-full items-center justify-center rounded-[10px] bg-dash-primary-btn-bg font-outfit text-[16px] font-medium text-white disabled:opacity-40"
              >
                {savingPacing ? 'Saving…' : 'Build my roadmap'}
              </button>
            </form>
          </div>
        )}

        {phase === 'building' && (
          <>
        {/* Soft dim so modal reads clearly */}
        <div className="absolute inset-0 z-[2] bg-dash-header-bg/45 backdrop-blur-[2px]" aria-hidden />

        {/* Loading modal — Figma center card */}
        <div className="absolute inset-0 z-10 flex items-center justify-center px-4">
          <div
            role="status"
            aria-live="polite"
            className="box-border flex h-[271px] w-[438px] max-w-[calc(100%-32px)] flex-col items-center overflow-visible rounded-[28px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-[23px] pb-12 pt-11 text-center"
          >
            <div className="flex h-[94px] w-[126px] items-center justify-center" aria-hidden>
              <span className="block h-7 w-7 rounded-[4px] bg-brand-green" />
            </div>
            <h1 className="h-6 w-[301px] max-w-full whitespace-nowrap text-center font-outfit text-[18px] font-semibold leading-6 tracking-normal text-dash-text-heading">
              Building Personalised Roadmap
            </h1>
            {failed ? (
              <>
                <p className="mt-3 text-center font-outfit text-[14px] font-light leading-6 tracking-normal text-dash-filter-label">
                  This is taking longer than expected.
                </p>
                <button
                  type="button"
                  onClick={() => void handleRetry()}
                  disabled={retrying}
                  className="mt-3 rounded-[10px] bg-dash-primary-btn-bg px-5 py-2.5 font-outfit text-[14px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {retrying ? 'Retrying…' : 'Try again'}
                </button>
                {retryError && (
                  <p className="mt-2 text-center font-outfit text-[13px] text-dash-badge-red">
                    {retryError}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 h-6 w-[392px] shrink-0 whitespace-nowrap text-center font-outfit text-[14px] font-light leading-6 tracking-normal text-dash-filter-label">
                {isQueued
                  ? 'Waiting for your turn — this can take a few minutes right now'
                  : isStale
                    ? "This is taking unusually long — still on it, feel free to check back"
                    : isSlow
                      ? 'Taking a little longer than usual — still working on it'
                      : statusMessages[statusIndex]}
              </p>
            )}
          </div>
        </div>
          </>
        )}
      </div>
    </div>
  );
}
