'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import {
  TRAJECTORY_SLOW_NOTICE_MS,
  TRAJECTORY_STALE_NOTICE_MS,
  TRAJECTORY_POLL_MAX_ATTEMPTS,
} from '@lyftrr/constants';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { createAuthedSseFetch } from '@/lib/authed-sse-fetch';
import { pollAfterSseGrace, pollTrajectoryPaths, pollTrajectoryStatus } from '@/lib/trajectory-polling';
import { RISE_HOME_URL } from '@/lib/auth-redirect';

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
}

const EFFORT_LABEL: Record<string, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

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
  // Set as soon as any SSE message arrives — proof the stream is alive, so
  // the REST poll backstops below can skip themselves.
  const sseAliveRef = useRef(false);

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

    function showPaths(rawPaths: PathOption[]) {
      if (pathsShownRef.current) return;
      pathsShownRef.current = true;
      pollCtrl.abort();
      setPaths(rawPaths);
      setProgressPct(100);
      setPhase('paths');
      clearTimeout(slowNoticeTimer);
      clearTimeout(staleNoticeTimer);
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

      sseAliveRef.current = true;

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
      // immediately. Loops indefinitely (each batch ~74.5s) — exhausting a
      // batch with no ready/failed signal means we still don't know the
      // outcome, not that it failed (DRIFT-061); only unmount or an
      // authoritative signal ends this.
      if (!token) return;
      await pollAfterSseGrace(
        async () => {
          while (!pollCtrl.signal.aborted && !pathsShownRef.current) {
            const snapshot = await pollTrajectoryPaths(token, generationId, {
              signal: pollCtrl.signal,
              maxAttempts: TRAJECTORY_POLL_MAX_ATTEMPTS,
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
        { sseAlive: () => sseAliveRef.current, signal: pollCtrl.signal },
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
    const token = await getToken();
    if (!token) return;
    while (!doneRef.current) {
      const outcome = await pollAfterSseGrace(
        () => pollTrajectoryStatus(token, { maxAttempts: TRAJECTORY_POLL_MAX_ATTEMPTS }),
        { sseAlive: () => sseAliveRef.current },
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
      <div className="min-h-screen bg-base flex flex-col items-center px-6 py-12">
        <div className="w-full max-w-2xl">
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

          <div className="flex flex-col gap-4">
            {paths.map(path => (
              <button
                key={path.id}
                onClick={() => void handleSelectPath(path.id)}
                className={[
                  'text-left w-full bg-zinc-900 border rounded-xl p-5 transition-all hover:border-accent-cyan/60 hover:bg-zinc-800/60 active:scale-[0.99]',
                  path.isBestMatch ? 'border-accent-cyan/40' : 'border-zinc-800',
                ].join(' ')}
              >
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div>
                    {path.isBestMatch && (
                      <span className="inline-block text-[10px] font-bold uppercase tracking-widest text-accent-cyan bg-accent-cyan/10 border border-accent-cyan/30 rounded px-2 py-0.5 mb-2">
                        Best Match
                      </span>
                    )}
                    <h2 className="text-base font-bold text-white">{path.pathName}</h2>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-2xl font-bold text-accent-cyan">{path.matchScorePct}%</p>
                    <p className="text-[10px] text-zinc-500">match</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm mb-3">
                  <div>
                    <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-0.5">Salary</p>
                    <p className="text-white font-medium">₹{path.salaryLpa} LPA</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-0.5">Timeline</p>
                    <p className="text-white font-medium">{path.timelineLabel}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-0.5">ROI</p>
                    <p className="text-white font-medium">{path.roiIndicator}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-zinc-600 uppercase tracking-wider mb-0.5">Effort</p>
                    <p className="text-white font-medium">{EFFORT_LABEL[path.effortLevel] ?? path.effortLevel}</p>
                  </div>
                </div>

                <p className="text-xs text-zinc-400 leading-relaxed">{path.whyThisPath}</p>

                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs text-zinc-600">{path.skillGapCount} skill gaps to close</span>
                  <span className="text-xs font-semibold text-accent-cyan">Choose this path →</span>
                </div>
              </button>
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
