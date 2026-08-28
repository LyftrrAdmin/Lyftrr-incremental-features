'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import {
  TRAJECTORY_SLOW_NOTICE_MS,
  TRAJECTORY_STALE_NOTICE_MS,
  TRAJECTORY_POLL_MAX_ATTEMPTS,
} from '@lyftrr/constants';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';
import { createAuthedSseFetch } from '@/lib/authed-sse-fetch';
import { pollTrajectoryStatus } from '@/lib/trajectory-polling';
import { RISER_HOME_URL } from '@/lib/auth-redirect';
import { fetchTrajectory, postTrajectoryPacing } from '@/lib/rise-api';

const WEEKLY_HOURS = [2, 5, 6, 7, 8, 9, 10, 12, 15, 18, 20] as const;
const BUDGET_BANDS = ['2-5K', '5-10K', '10-20K', 'flexible'] as const;

const DESCRIBE_OPTIONS = [
  "I haven't designed systems beyond single components",
  "I've designed features within an existing architecture",
  "I've designed a multi-service system that senior engineers reviewed and approved",
  "I've owned architecture across teams; others build on my designs",
] as const;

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
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }
      if (msg['type'] === 'complete') finish('complete');
      if (msg['type'] === 'failed' || msg['type'] === 'escalated') finish('failed');
    }

    void (async () => {
      const token = await getToken();
      if (!token) {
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

      // A 'timeout' return means this batch (~75s) didn't hear a terminal
      // state yet — not that anything failed — so it keeps polling rather
      // than giving up; only 'complete' or an authoritative 'failed' ends
      // the wait (DRIFT-061).
      while (!pollCtrl.signal.aborted && !doneRef.current) {
        const outcome = await pollTrajectoryStatus(token, {
          signal: pollCtrl.signal,
          maxAttempts: TRAJECTORY_POLL_MAX_ATTEMPTS,
        });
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
  }, [userId, getToken, router, phase]);

  return (
    <div className="relative min-h-screen overflow-hidden bg-dash-header-bg">
      <div className="relative mx-auto min-h-screen w-full max-w-[1440px]">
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

        {/* Background questionnaire content — text + fields, no page header / no outer card border */}
        <div
          className="pointer-events-none absolute inset-0 z-[1] flex justify-center overflow-hidden px-6 pt-[72px]"
          aria-hidden
        >
          <div className="flex w-full max-w-[681px] flex-col gap-9 font-outfit opacity-50">
            {/* Q1 — Which best describes you today? */}
            <div className="flex flex-col gap-5">
              <p className="text-[20px] font-medium leading-none text-dash-text-heading">
                Which best describes you today?
              </p>
              <div className="flex flex-col gap-6">
                {DESCRIBE_OPTIONS.map((label, i) => {
                  const selected = i === 1;
                  return (
                    <div
                      key={label}
                      className={`box-border h-[65px] w-full rounded-[20px] p-px ${
                        selected
                          ? 'brand-gradient-bg'
                          : 'bg-transparent'
                      }`}
                    >
                      <div className="flex h-full w-full items-center gap-4 rounded-[19px] bg-dash-insight-tag-bg px-4">
                        <span
                          className={`relative flex h-5 w-5 shrink-0 rounded-[10px] ${
                            selected
                              ? 'brand-gradient-bg'
                              : 'bg-white/10'
                          }`}
                        >
                          {selected ? (
                            <span className="absolute left-[3px] top-[3px] h-3.5 w-3.5 rounded-[10px] bg-white" />
                          ) : null}
                        </span>
                        <span className="text-[16px] font-medium leading-none text-dash-radio-label">
                          {label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Q1 — shipped */}
            <div className="flex flex-col gap-5">
              <p className="text-[20px] font-medium leading-none text-dash-text-heading">
                Roughly how many such designs have shipped to production?
              </p>
              <div className="flex h-[50px] items-center justify-between rounded-[12px] bg-dash-select-bg px-5">
                <span className="text-[16px] text-dash-select-placeholder">Select</span>
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden>
                  <path
                    d="M5 7.5L10 12.5L15 7.5"
                    stroke="#93A9A2"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>

            {/* Q2 — time */}
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <p className="text-[20px] font-medium leading-none text-dash-text-heading">
                  Time you can invest per week
                </p>
                <p className="text-[13px] font-semibold leading-[13px] text-dash-label-text">
                  At 5 hrs/wk this path typically takes ~42 months. At 8 hrs/wk: ~34 months.
                </p>
              </div>
              <div className="relative h-[44px] w-full">
                <div className="absolute left-0 top-[10px] h-[6px] w-full rounded-full bg-dash-slider-track" />
                <div className="absolute left-[1.46px] top-[10px] h-[6px] w-[48px] rounded-full bg-brand-green" />
                <div className="absolute left-[48px] top-[5px] flex h-[15px] w-[15px] -translate-x-1/2 items-center justify-center">
                  <div className="absolute inset-0 rounded-full bg-white shadow-[0px_5.43px_5.43px_0px_rgba(0,0,0,0.25)]" />
                  <div className="relative z-[1] h-[11px] w-[11px] rounded-full brand-gradient-bg" />
                </div>
                <span className="absolute left-[48px] top-[28px] -translate-x-1/2 text-[14px] font-medium text-dash-slider-label">
                  ~5 hrs
                </span>
              </div>
            </div>

            {/* Q2 — learning budget */}
            <div className="flex flex-col gap-5">
              <p className="text-[20px] font-medium leading-none text-dash-text-heading">Learning budget</p>
              <div className="flex h-[50px] items-center justify-between rounded-[12px] bg-dash-select-bg px-5">
                <span className="text-[16px] text-dash-select-placeholder">Select</span>
                <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden>
                  <path
                    d="M5 7.5L10 12.5L15 7.5"
                    stroke="#93A9A2"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>
          </div>
        </div>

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
                <select
                  className="mt-3 h-[50px] w-full rounded-[12px] bg-dash-select-bg px-5 font-outfit text-[16px] text-dash-text-heading"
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
                  onClick={() => window.location.reload()}
                  className="mt-3 rounded-[10px] bg-dash-primary-btn-bg px-5 py-2.5 font-outfit text-[14px] font-medium text-white transition-opacity hover:opacity-90"
                >
                  Try again
                </button>
              </>
            ) : (
              <p className="mt-3 h-6 w-[392px] shrink-0 whitespace-nowrap text-center font-outfit text-[14px] font-light leading-6 tracking-normal text-dash-filter-label">
                {isStale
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
