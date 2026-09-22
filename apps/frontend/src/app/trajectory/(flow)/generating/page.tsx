'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import {
  TRAJECTORY_SLOW_NOTICE_MS,
  TRAJECTORY_STALE_NOTICE_MS,
} from '@lyftrr/constants';
import Link from 'next/link';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { createAuthedSseFetch } from '@/lib/authed-sse-fetch';
import { createSseLiveness, pollAfterSseGrace, pollTrajectoryPaths, pollTrajectoryStatus } from '@/lib/trajectory-polling';
import { RISE_HOME_URL } from '@/lib/auth-redirect';
import { fetchTrajectorySummary, type TrajectorySummary } from '@/lib/trajectory-paths';
import { pathSourceBadge } from '@/lib/trajectory-card-display';

const PROGRESS_MESSAGES = [
  'Analyzing your career data...',
  'Mapping skill gaps...',
  'Generating trajectory options...',
  'Calculating ROI projections...',
];

const DID_YOU_KNOW = [
  'Our AI analyzes over 50,000 career trajectories to find the best path for you.',
  'Risers who set specific target roles get 3x more accurate trajectory matches.',
  'The average career trajectory has 4–6 pivot opportunities in a 10-year window.',
  'Skills from multiple sources produce trajectories with 40% higher confidence scores.',
];

type Phase = 'loading' | 'selecting' | 'paths' | 'done';

interface PathOption {
  id: string;
  pathName: string;
  salaryLpa: number;
  timelineLabel: string;
  roiIndicator: string;
  effortLevel: string;
  whyThisPath: string;
  skillGapCount: number;
  matchScorePct: number;
  isBestMatch: boolean;
  source?: 'curated' | 'ai';
  catalogTrajectoryId?: string;
}

const EFFORT_LABEL: Record<string, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  very_high: 'Very High',
};

const OPTION_LETTERS = ['Option A', 'Option B', 'Option C', 'Option D', 'Option E', 'Option F'];

function SourceBadgePill({ source }: { source: 'curated' | 'ai' }) {
  if (source === 'curated') {
    return (
      <span className="inline-flex h-[26px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-dash-tag-purple-bg px-3">
        <span className="text-center font-outfit text-[13px] font-normal text-dash-tag-purple-text">Curated</span>
      </span>
    );
  }
  return (
    <span
      className="inline-flex h-[26px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-3"
      style={{ background: 'linear-gradient(90deg, #0B9BC1 1.1%, #052E1F 101.2%)' }}
    >
      <span className="text-center font-outfit text-[13px] font-normal text-white">AI Assisted</span>
    </span>
  );
}

function TrajectoryPathCard({ path, index }: { path: PathOption; index: number }) {
  const [summary, setSummary] = useState<TrajectorySummary | null>(null);
  const source = pathSourceBadge(path);
  const optionLabel = OPTION_LETTERS[index] ?? `Option ${index + 1}`;

  useEffect(() => {
    const ctrl = new AbortController();
    fetchTrajectorySummary(path.id, ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) setSummary(result.summary);
      })
      .catch(() => {
        /* no AI Impact block below if the summary fetch fails — rest of the card still renders */
      });
    return () => ctrl.abort();
  }, [path.id]);

  return (
    <article
      className={[
        'flex h-full w-full flex-col rounded-3xl bg-dash-card-bg p-6 shadow-[0px_0px_20px_0px_rgba(0,0,0,0.08)]',
        path.isBestMatch ? 'border-[1.5px] border-brand-green' : 'border border-dash-card-border',
      ].join(' ')}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="font-outfit text-[15px] font-light text-brand-green">{optionLabel}</span>
        <span className="inline-flex h-[26px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-dash-match-badge-bg bg-dash-match-badge-bg px-3">
          <span className="text-center font-outfit text-[13px] font-normal text-dash-match-pct-text">
            {path.matchScorePct}% Profile Fit
          </span>
        </span>
        {path.isBestMatch && (
          <span className="inline-flex h-[26px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-brand-green bg-brand-green/10 px-3">
            <span className="text-center font-outfit text-[13px] font-medium text-brand-green">Best Match</span>
          </span>
        )}
        <div className="ml-auto shrink-0">
          <SourceBadgePill source={source} />
        </div>
      </div>

      <h2 className="mt-3 font-outfit text-[18px] font-medium text-auth-text">{path.pathName}</h2>

      <div className="mt-4 h-0 w-full border-t border-dash-card-divider" aria-hidden />

      <div className="mt-4 grid grid-cols-2 gap-y-4">
        <div>
          <p className="font-outfit text-[13px] text-dash-text-role">Salary</p>
          <p className="mt-1 font-outfit text-[15px] font-light text-auth-text">
            Typ ₹{path.salaryLpa} LPA
          </p>
        </div>
        <div>
          <p className="font-outfit text-[13px] text-dash-text-role">Timeline</p>
          <p className="mt-1 font-outfit text-[15px] font-light text-auth-text">{path.timelineLabel}</p>
        </div>
        <div>
          <p className="font-outfit text-[13px] text-dash-text-role">Difficulty</p>
          <p className="mt-1 font-outfit text-[15px] font-light text-auth-text">
            {EFFORT_LABEL[path.effortLevel] ?? path.effortLevel}
          </p>
        </div>
        <div>
          <p className="font-outfit text-[13px] text-dash-text-role">Skill Gaps</p>
          <p className="mt-1 font-outfit text-[15px] font-light text-auth-text">{path.skillGapCount}</p>
        </div>
      </div>

      <div className="mt-4 h-0 w-full border-t border-dash-card-divider" aria-hidden />

      {path.whyThisPath && (
        <div className="mt-4 mb-4">
          <p className="font-outfit text-[13px] text-dash-text-role">The reason this fits you</p>
          <p className="brand-gradient-text mt-2 font-outfit text-[13px] leading-5">{path.whyThisPath}</p>
        </div>
      )}

      <div className="mt-auto flex flex-col gap-4">
        {summary && (
          <div
            className="flex min-h-[64px] w-full flex-col justify-start gap-2 rounded-xl border border-transparent px-5 py-3"
            style={{
              backgroundImage:
                'linear-gradient(var(--color-dash-view-profile-bg), var(--color-dash-view-profile-bg)), linear-gradient(90deg, #0B9BC1 1.1%, #16F3A2 101.2%)',
              backgroundOrigin: 'border-box',
              backgroundClip: 'padding-box, border-box',
            }}
          >
            <p className="font-outfit text-[15px] capitalize text-auth-text">
              AI Impact: {summary.thingsToKnow.aiImpact.level}
            </p>
            <p className="font-outfit text-[13px] text-dash-text-role">
              {summary.thingsToKnow.aiImpact.summary}
            </p>
          </div>
        )}

        <Link
          href={`/trajectory/detail?id=${encodeURIComponent(path.id)}`}
          className="flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-auth-btn px-5 py-3 transition-colors hover:bg-white"
        >
          <span className="font-outfit text-[15px] font-medium text-white transition-colors hover:text-dash-tab-active-text">
            View All Details
          </span>
        </Link>
      </div>
    </article>
  );
}

export default function TrajectoryGeneratingPage() {
  const router = useRouter();
  const { userId, getToken } = useAuth();

  const [phase, setPhase] = useState<Phase>('loading');
  const [progressPct, setProgressPct] = useState(5);
  const [statusMsg, setStatusMsg] = useState(PROGRESS_MESSAGES[0]);
  const [factIndex, setFactIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Truth lives on the backend only (CLAUDE.md). `timedOut` is only ever set
  // by an authoritative signal (SSE failed/escalated, or the poll's
  // onFailed) — never by elapsed client time alone (DRIFT-061).
  const [timedOut, setTimedOut] = useState(false);
  // Both purely cosmetic — change what's shown, never whether the wait ends.
  const [isSlow, setIsSlow] = useState(false);
  const [isStale, setIsStale] = useState(false);
  const [paths, setPaths] = useState<PathOption[]>([]);
  const [selectedPathId, setSelectedPathId] = useState<string | null>(null);

  // const abortRef = useRef<AbortController | null>(null);
  const startedAt = useRef<number>(0);
  const pathsShownRef = useRef(false);
  const doneRef = useRef(false);
  // Recency-based, not a sticky "ever alive" flag — a silent SSE reconnect
  // can swallow the one terminal event (Redis pub/sub has no replay), so the
  // REST poll backstops below need to notice the stream going quiet again,
  // not just that it once said hello (DRIFT-079).
  const sseLivenessRef = useRef(createSseLiveness());

  useEffect(() => {
    if (!userId) return;

    const factTimer = setInterval(() => {
      setFactIndex(i => (i + 1) % DID_YOU_KNOW.length);
    }, 10_000);

    const ctrl = new AbortController();
    // abortRef.current = ctrl;
    const pollCtrl = new AbortController();

    // Both timers below are purely cosmetic — they never abort anything or
    // declare failure, only change what's shown while genuinely waiting.
    const slowNoticeTimer = setTimeout(() => {
      if (!pathsShownRef.current) setIsSlow(true);
    }, TRAJECTORY_SLOW_NOTICE_MS);
    const staleNoticeTimer = setTimeout(() => {
      if (!pathsShownRef.current) setIsStale(true);
    }, TRAJECTORY_STALE_NOTICE_MS);

    // Hands off to /trajectory/matches instead of rendering the path cards
    // itself. This page predates the Reality Check feature (RealityCheckModal
    // + the requiresRealityCheck gate both live only in
    // trajectory/matches/page.tsx via useTrajectoryPathGeneration) and was
    // never updated when that feature was added -- it used to show cards
    // directly via setPhase('paths'), which meant a Riser routed here (the
    // /rise dashboard's "Continue setup" link when error === 'no_trajectory',
    // or change-career-goal's "Build My New Roadmap") could see an ambitious
    // target's trajectory cards with NO Reality Check at all, even though the
    // exact same generation reached via /trajectory/matches shows one.
    // Confirmed live: cancel a Reality Check on /trajectory/matches (no path
    // selected), go back to the dashboard, click "Continue setup" -- the
    // backend's postGenerate() idempotency guard (trajectory.service.ts) sees
    // status='ready' with existing path options and replays the SAME
    // paths+realityCheck with no new LLM call, but this page's old
    // handleData only ever read msg['paths'], silently dropping
    // msg['realityCheck'] on the floor. Redirecting to /trajectory/matches
    // instead re-runs the exact same idempotent (cheap, no-LLM) generate call
    // through the one place that actually implements the Reality Check gate,
    // matching what change-career-goal/page.tsx's own docstring already
    // assumed this page did ("the exact same /trajectory/generating ->
    // /trajectory/matches -> baseline-assessment flow").
    function showPaths(_rawPaths: PathOption[]) {
      if (pathsShownRef.current) return;
      pathsShownRef.current = true;
      ctrl.abort();
      pollCtrl.abort();
      clearTimeout(slowNoticeTimer);
      clearTimeout(staleNoticeTimer);
      router.replace('/trajectory/matches');
    }

    function showFailed(message: string) {
      if (pathsShownRef.current || doneRef.current) return;
      pathsShownRef.current = true;
      ctrl.abort();
      pollCtrl.abort();
      clearTimeout(slowNoticeTimer);
      clearTimeout(staleNoticeTimer);
      setError(message);
      setTimedOut(true);
    }

    function handleData(raw: string) {
      let msg: Record<string, unknown>;
      try { msg = JSON.parse(raw) as Record<string, unknown>; }
      catch { return; }

      sseLivenessRef.current.markAlive();

      const type = msg['type'] as string;

      if (type === 'failed') {
        showFailed('We could not build your trajectory paths. Please try again.');
      }

      if (type === 'escalated') {
        showFailed("We've saved your profile and will email you when it's ready.");
      }

      if (type === 'queued') {
        setStatusMsg('Queued — starting generation…');
        setProgressPct(5);
      }

      if (type === 'progress') {
        const pct = msg['pct'] as number | undefined;
        const message = msg['message'] as string | undefined;
        if (pct != null) setProgressPct(Math.min(95, pct));
        if (message) setStatusMsg(message);
      }

      if (type === 'retrying') {
        const message = msg['message'] as string | undefined;
        if (message) setStatusMsg(message);
        // Do not show error — worker is still processing
      }

      if (type === 'paths_ready') {
        showPaths((msg['paths'] as PathOption[]) ?? []);
      }

      if (type === 'complete') {
        if (doneRef.current) return;
        doneRef.current = true;
        setProgressPct(100);
        setPhase('done');
        ctrl.abort();
        pollCtrl.abort();
        clearTimeout(slowNoticeTimer);
        clearTimeout(staleNoticeTimer);
        setTimeout(() => router.push(RISE_HOME_URL), 400);
      }
    }

    void (async () => {
      // Native EventSource cannot send an Authorization header, so we use a
      // fetch-based SSE client that forwards the verified Clerk Bearer token.
      let token: string | null = null;
      try { token = await getToken(); } catch { /* handled below */ }

      // UI-only guard for DRIFT-072: postGenerate() re-serves the original
      // path options even after a path has been selected and a roadmap
      // built — the backend is intentionally left as-is for now, so this
      // checks real commitment state via GET /api/trajectory/status before
      // ever calling /generate. Failing this check open (falling through to
      // the normal flow) is deliberate — never block a genuinely new user's
      // first generation on an errored/ambiguous status check.
      // Debug escape hatch: ?debugShowPaths=1 skips this guard entirely so
      // the real paths can still be inspected on a committed account —
      // default (no param) keeps the redirect.
      const debugShowPaths =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('debugShowPaths') === '1';
      if (token && !debugShowPaths) {
        try {
          const outcome = await pollTrajectoryStatus(token, { maxAttempts: 1, firstDelayMs: 0 });
          if (outcome === 'complete') {
            doneRef.current = true;
            pathsShownRef.current = true;
            clearTimeout(slowNoticeTimer);
            clearTimeout(staleNoticeTimer);
            router.replace(RISE_HOME_URL);
            return;
          }
        } catch {
          if (ctrl.signal.aborted) return;
          /* network hiccup — fall through to the normal generate flow */
        }
      }

      // Open the authenticated stream first (don't await — it resolves on close).
      void fetchEventSource(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/events`, {
        fetch: createAuthedSseFetch(getToken),
        signal: ctrl.signal,
        openWhenHidden: true,
        onmessage: (ev) => handleData(ev.data),
        onerror: () => {
          // Returning (not throwing) lets the client retry with backoff; a
          // terminal failure only ever comes from an authoritative signal
          // (a failed/escalated SSE message, the poll's onFailed, or the
          // hard timeout as a last resort) — never from this alone.
        },
      }).catch(() => { /* aborted or fatal — an authoritative signal or the hard timeout handles it */ });

      // Kick off generation now that the stream is opening.
      let generationId: string | null = null;
      try {
        const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/generate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        });
        if (!res.ok) {
          const data = await res.json() as { error?: string };
          if (data.error !== 'generation_in_progress') {
            setError(`Generation failed: ${data.error ?? 'unknown error'}`);
            return;
          }
          // A previous run owns the job (e.g. page refresh mid-generation).
          // Its paths_ready event may have fired before this stream connected,
          // so the recovery poll below is the only way to reach the cards.
        } else {
          const data = await res.json() as { generationId?: string };
          generationId = data.generationId ?? null;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError('Could not reach the server. Please check your connection.');
        return;
      }

      // Backstop for a missed paths_ready event — but only once the SSE stream
      // has had a short grace period to prove it's alive; a stream that's
      // already delivering messages will also deliver paths_ready. Scoped to
      // this run's generationId when we started a fresh one, so stale results
      // are never shown. onFailed reacts to an authoritative backend failure
      // immediately. Loops indefinitely — exhausting a batch with no
      // ready/failed signal means we still don't know the outcome, not that
      // it failed (DRIFT-061); only unmount or an authoritative signal ends
      // this.
      //
      // Each batch fetches its OWN fresh token, rather than reusing `token`
      // (captured once above, fine for the immediate already-committed
      // check, not for this loop) — a generation that outlives a Clerk
      // session token (~60s) would otherwise keep polling with an
      // ever-staler token, hitting 401 unauthorized for the rest of the
      // wait. `sseAlive` is deliberately omitted from the pollAfterSseGrace
      // call below — this loop needs to keep reassessing liveness on every
      // iteration (via `sseLivenessRef.current.isAlive()`), not just once before the
      // loop starts (DRIFT-079).
      await pollAfterSseGrace(
        async () => {
          while (!pollCtrl.signal.aborted && !pathsShownRef.current) {
            if (sseLivenessRef.current.isAlive()) {
              await new Promise((r) => setTimeout(r, 5000));
              continue;
            }
            const freshToken = await getToken();
            if (pollCtrl.signal.aborted) return null;
            if (!freshToken) {
              await new Promise((r) => setTimeout(r, 5000));
              continue;
            }
            const snapshot = await pollTrajectoryPaths(freshToken, generationId, {
              signal: pollCtrl.signal,
              maxAttempts: 15,
              onFailed: () =>
                showFailed('We could not build your trajectory paths. Please try again.'),
            });
            if (snapshot) {
              showPaths(snapshot.paths as PathOption[]);
              return null;
            }
          }
          return null;
        },
        { signal: pollCtrl.signal },
      );
    })();

    return () => {
      clearInterval(factTimer);
      clearTimeout(slowNoticeTimer);
      clearTimeout(staleNoticeTimer);
      ctrl.abort();
      pollCtrl.abort();
    };
  }, [userId, router, getToken]);

  async function handleSelectPath(pathId: string) {
    if (!userId || selectedPathId) return;
    setSelectedPathId(pathId);
    setPhase('selecting');
    setProgressPct(10);
    setStatusMsg('Building your personalised roadmap…');

    try {
      const res = await authedFetch(
        `${config.NEXT_PUBLIC_API_URL}/api/trajectory/paths/${encodeURIComponent(pathId)}/select`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }
      );
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        setError(`Path selection failed: ${data.error ?? 'unknown error'}`);
        setPhase('paths');
        setSelectedPathId(null);
        return;
      }
    } catch {
      setError('Could not reach the server. Please try again.');
      setPhase('paths');
      setSelectedPathId(null);
      return;
    }

    // The SSE stream (still open from the main effect — showPaths only aborts
    // pollCtrl, not ctrl) fires progress + complete and is the real backstop
    // via handleData's 'complete'/'failed'/'escalated' handling. This poll is
    // just a faster-path backup for the common case where the milestone job
    // (~1–3s) finishes before events reach a freshly opened stream. A
    // 'timeout' outcome here only means this local poll doesn't know yet —
    // not that anything failed — so it keeps checking rather than giving up;
    // the still-live SSE handler resolves it either way (DRIFT-061).
    //
    // Fetches a fresh token on every iteration instead of once outside this
    // loop, and keeps each pollTrajectoryStatus batch short (~29s, not
    // TRAJECTORY_POLL_MAX_ATTEMPTS's ~145s) — a token captured once would go
    // stale (Clerk tokens last ~60s) long before a slow/retried build
    // finishes, hitting 401 unauthorized for the rest of the wait.
    while (!doneRef.current) {
      const outcome = await pollAfterSseGrace(
        async () => {
          const freshToken = await getToken();
          if (!freshToken) return null;
          return pollTrajectoryStatus(freshToken, { maxAttempts: 15 });
        },
        { sseAlive: () => sseLivenessRef.current.isAlive() },
      );
      if (doneRef.current) return;
      if (outcome === null || outcome === 'timeout') continue;
      if (outcome === 'complete') {
        doneRef.current = true;
        setProgressPct(100);
        setPhase('done');
        setTimeout(() => router.push(RISE_HOME_URL), 400);
      } else {
        setError('We could not build this roadmap. Please try again.');
        setPhase('paths');
        setSelectedPathId(null);
      }
      return;
    }
  }

  // ── Path selection screen ──────────────────────────────────────────────────
  if (phase === 'paths') {
    return (
      <div className="relative min-h-screen bg-dash-header-bg px-6 py-12">
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
          <div className="absolute left-[1104px] top-[63px] h-[363px] w-[363px] rounded-full bg-dash-glow-teal-dark opacity-100 blur-[160px]" />
          <div className="absolute left-[-65px] top-[726px] h-[553px] w-[553px] rounded-full bg-dash-glow-slate opacity-100 blur-[160px]" />
        </div>

        <div className="relative mx-auto w-full max-w-4xl">
          <div className="mb-8 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-accent-cyan mb-2">Step 4 of 4</p>
            <h1 className="text-2xl font-bold text-white mb-2">Choose your trajectory</h1>
            <p className="text-sm text-zinc-400">
              Our AI found {paths.length} {paths.length === 1 ? 'path' : 'paths'}. Pick the one that fits your ambition.
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3">
              <p className="text-sm text-red-400">{error}</p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {paths.map((path, index) => (
              <TrajectoryPathCard key={path.id} path={path} index={index} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Loading / selecting screen (spinner) ──────────────────────────────────
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
      <div className="relative w-48 h-48 mb-8">
        <svg className="absolute inset-0 w-full h-full animate-spin" style={{ animationDuration: '8s' }} viewBox="0 0 192 192">
          <circle cx="96" cy="96" r="88" fill="none" stroke="#2a2a2a" strokeWidth="1.5" />
          <circle cx="96" cy="96" r="88" fill="none" stroke="url(#grad-outer)" strokeWidth="1.5" strokeDasharray="120 432" strokeLinecap="round" />
          <defs>
            <linearGradient id="grad-outer" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#06b6d4" />
              <stop offset="100%" stopColor="#a855f7" />
            </linearGradient>
          </defs>
        </svg>

        <svg className="absolute inset-0 w-full h-full" style={{ animation: 'spin 5s linear infinite reverse' }} viewBox="0 0 192 192">
          <circle cx="96" cy="96" r="64" fill="none" stroke="#222" strokeWidth="1.5" />
          <circle cx="96" cy="96" r="64" fill="none" stroke="url(#grad-mid)" strokeWidth="1.5" strokeDasharray="80 322" strokeLinecap="round" />
          <defs>
            <linearGradient id="grad-mid" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>
        </svg>

        <svg className="absolute inset-0 w-full h-full animate-spin" style={{ animationDuration: '3s' }} viewBox="0 0 192 192">
          <circle cx="96" cy="96" r="40" fill="none" stroke="#1a1a1a" strokeWidth="1.5" />
          <circle cx="96" cy="96" r="40" fill="none" stroke="url(#grad-inner)" strokeWidth="2" strokeDasharray="40 211" strokeLinecap="round" />
          <defs>
            <linearGradient id="grad-inner" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#06b6d4" />
              <stop offset="100%" stopColor="#7c3aed" />
            </linearGradient>
          </defs>
        </svg>

        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-16 h-16 rounded-full" style={{ background: 'radial-gradient(circle at 40% 40%, #a855f7, #06b6d4 60%, #1a1a1a)' }} />
        </div>
      </div>

      <div className="w-full max-w-sm h-1.5 bg-zinc-800 rounded-sm mb-5 overflow-hidden">
        <div
          className="h-full rounded-sm transition-all duration-700"
          style={{ width: `${progressPct}%`, background: 'linear-gradient(to right, #06b6d4, #a855f7)' }}
        />
      </div>

      <p className="text-base font-medium text-accent-cyan mb-1">{statusMsg}</p>
      <p className="text-xs text-zinc-600 mb-6">
        {phase === 'selecting'
          ? '~10 seconds remaining'
          : isStale
            ? "This is taking unusually long — we're still on it, feel free to check back"
            : isSlow
              ? 'Taking a little longer than usual — still working on it'
              : '~30 seconds remaining'}
      </p>

      <div className="max-w-sm bg-zinc-900 border border-zinc-700 rounded-xl px-6 py-4 text-center">
        <p className="text-sm text-zinc-400">{DID_YOU_KNOW[factIndex]}</p>
      </div>

      {error && (
        <div className="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 max-w-sm w-full">
          <p className="text-sm text-red-400 text-center">{error}</p>
        </div>
      )}

      {timedOut && (
        <div className="mt-8 text-center">
          {!error && (
            <p className="text-sm text-red-400 mb-3">This is taking longer than expected.</p>
          )}
          <button
            onClick={() => {
              startedAt.current = Date.now();
              setTimedOut(false);
              setProgressPct(5);
              window.location.reload();
            }}
            className="px-6 py-3 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90"
          >
            Retry
          </button>
        </div>
      )}

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
