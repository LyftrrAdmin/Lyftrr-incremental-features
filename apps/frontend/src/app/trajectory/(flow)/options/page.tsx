'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { TRAJECTORY_STALE_NOTICE_MS } from '@lyftrr/constants';
import { config } from '@/config';
import { fetchSse } from '@/lib/fetch-sse';
import { pollAfterSseGrace, pollTrajectoryStatus } from '@/lib/trajectory-polling';

interface PathOption {
  id: string;
  pathName: string;
  matchScorePct: number;
  isBestMatch: boolean;
  roiIndicator: string;
  salaryLpa: string;
  timelineLabel: string;
  skillGapCount: number;
  effortLevel: string;
  whyThisPath: string;
}

interface PathsResponse {
  generationId: string;
  status: 'ready' | 'generating';
  paths: PathOption[];
}

const EFFORT_LABEL: Record<string, string> = {
  low: 'Low effort',
  medium: 'Medium effort',
  high: 'High effort',
  very_high: 'Very high effort',
};

function matchColor(pct: number): string {
  if (pct >= 90) return 'text-accent-cyan';
  if (pct >= 80) return 'text-accent-purple';
  if (pct >= 75) return 'text-amber-400';
  return 'text-blue-400';
}

export default function TrajectoryOptionsPage() {
  const router = useRouter();
  const { userId, getToken } = useAuth();

  const [paths, setPaths] = useState<PathOption[]>([]);
  const [status, setStatus] = useState<'loading' | 'generating' | 'ready' | 'error'>('loading');
  const [selecting, setSelecting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [buildMsg, setBuildMsg] = useState('Building your personalised roadmap…');

  const abortRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      abortRef.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (!userId) return;

    void (async () => {
      try {
        const token = await getToken();
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/paths`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          setStatus('error');
          setError('Could not load trajectory paths.');
          return;
        }
        const data = (await res.json()) as PathsResponse;
        if (data.status === 'generating') {
          setStatus('generating');
        } else {
          setPaths(data.paths);
          setStatus('ready');
        }
      } catch {
        setStatus('error');
        setError('Could not reach the server.');
      }
    })();
  }, [userId, getToken]);

  async function handleSelectPath(pathId: string) {
    if (!userId || selecting) return;
    setSelectedId(pathId);
    setSelecting(true);
    setBuildMsg('Building your personalised roadmap…');

    try {
      const token = await getToken();
      const res = await fetch(
        `${config.NEXT_PUBLIC_API_URL}/api/trajectory/paths/${encodeURIComponent(pathId)}/select`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({}),
        }
      );
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(`Path selection failed: ${data.error ?? 'unknown error'}`);
        setSelecting(false);
        setSelectedId(null);
        return;
      }
    } catch {
      setError('Could not reach the server. Please try again.');
      setSelecting(false);
      setSelectedId(null);
      return;
    }

    const token = await getToken();
    if (!token) return;

    const ac = new AbortController();
    abortRef.current = ac;

    // Cosmetic only — mirrors DRIFT-061/DRIFT-079 elsewhere: elapsed client
    // time never ends the wait or aborts SSE/polling by itself, it only
    // changes what's shown. The user's own "Retry" button (rendered when
    // timedOut is true) is the sole way this screen's wait is user-abortable
    // on a timer; nothing here auto-aborts. Only an authoritative signal
    // (SSE `complete`, or the poll's 'complete'/'failed' outcome) ends it.
    timeoutRef.current = setTimeout(() => setTimedOut(true), TRAJECTORY_STALE_NOTICE_MS);

    // SSE is the fast path; the status poll below is the backstop. Whichever
    // observes completion first wins — settle() makes the outcome single-shot.
    let settled = false;
    function settle(): boolean {
      if (settled) return false;
      settled = true;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      ac.abort();
      return true;
    }

    void fetchSse(
      `${config.NEXT_PUBLIC_API_URL}/api/trajectory/events?userId=${encodeURIComponent(userId)}`,
      token,
      (raw) => {
        let msg: Record<string, unknown>;
        try { msg = JSON.parse(raw) as Record<string, unknown>; }
        catch { return; }
        const type = msg['type'] as string;
        if (type === 'progress') {
          const message = msg['message'] as string | undefined;
          if (message) setBuildMsg(message);
        }
        if (type === 'complete') {
          if (settle()) router.push('/trajectory/summary');
        }
      },
      ac.signal,
    );

    // Backstop: the milestone job typically finishes in ~1–3s, sometimes
    // before the SSE connection is established — in which case `complete`
    // is never delivered and only this poll can resolve the screen. Also
    // covers `fetchSse` above, which (unlike fetchEventSource elsewhere)
    // never auto-reconnects on a dropped connection — so this loop is the
    // only thing keeping the wait alive once that happens, not just a fast
    // path for the earliest moment. Loops indefinitely rather than giving up
    // after one bounded pass: a 'timeout' outcome means this batch didn't
    // hear a terminal state yet, not that anything failed (DRIFT-061) — only
    // unmount (`settle()`/effect cleanup aborting `ac`) or an authoritative
    // 'complete'/'failed' ends it. Each iteration fetches its own fresh
    // token rather than reusing the one captured above — a build slow enough
    // to need more than one ~31s poll batch would otherwise outlive a Clerk
    // session token (~60s) and 401 for the rest of the wait.
    void (async () => {
      while (!settled) {
        const freshToken = await getToken();
        if (settled) return;
        if (!freshToken) {
          await new Promise((r) => setTimeout(r, 5000));
          continue;
        }
        const outcome = await pollAfterSseGrace(
          () => pollTrajectoryStatus(freshToken, { signal: ac.signal }),
          { signal: ac.signal },
        );
        if (settled) return;
        if (outcome === 'complete') {
          if (settle()) router.push('/trajectory/summary');
          return;
        }
        if (outcome === 'failed') {
          if (settle()) {
            setError('We could not build this roadmap. Please try again.');
            setSelecting(false);
            setSelectedId(null);
          }
          return;
        }
        // null (grace period only, SSE already alive) or 'timeout' — not a
        // failure, just still waiting; loop again.
      }
    })();
  }

  if (selecting) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        <div className="relative w-40 h-40 mb-8">
          <svg className="absolute inset-0 w-full h-full animate-spin" style={{ animationDuration: '8s' }} viewBox="0 0 160 160">
            <circle cx="80" cy="80" r="72" fill="none" stroke="#2a2a2a" strokeWidth="1.5" />
            <circle cx="80" cy="80" r="72" fill="none" stroke="url(#g-outer)" strokeWidth="1.5" strokeDasharray="100 352" strokeLinecap="round" />
            <defs>
              <linearGradient id="g-outer" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#06b6d4" />
                <stop offset="100%" stopColor="#a855f7" />
              </linearGradient>
            </defs>
          </svg>
          <svg className="absolute inset-0 w-full h-full" style={{ animation: 'spin 5s linear infinite reverse' }} viewBox="0 0 160 160">
            <circle cx="80" cy="80" r="50" fill="none" stroke="#222" strokeWidth="1.5" />
            <circle cx="80" cy="80" r="50" fill="none" stroke="url(#g-mid)" strokeWidth="1.5" strokeDasharray="65 254" strokeLinecap="round" />
            <defs>
              <linearGradient id="g-mid" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a855f7" />
                <stop offset="100%" stopColor="#06b6d4" />
              </linearGradient>
            </defs>
          </svg>
          <svg className="absolute inset-0 w-full h-full animate-spin" style={{ animationDuration: '3s' }} viewBox="0 0 160 160">
            <circle cx="80" cy="80" r="30" fill="none" stroke="#1a1a1a" strokeWidth="1.5" />
            <circle cx="80" cy="80" r="30" fill="none" stroke="url(#g-inner)" strokeWidth="2" strokeDasharray="30 159" strokeLinecap="round" />
            <defs>
              <linearGradient id="g-inner" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stopColor="#06b6d4" />
                <stop offset="100%" stopColor="#7c3aed" />
              </linearGradient>
            </defs>
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-12 h-12 rounded-full" style={{ background: 'radial-gradient(circle at 40% 40%, #a855f7, #06b6d4 60%, #1a1a1a)' }} />
          </div>
        </div>

        <p className="text-base font-medium text-accent-cyan mb-1">{buildMsg}</p>
        <p className="text-xs text-zinc-600 mb-6">~10 seconds remaining</p>

        {timedOut && (
          <div className="mt-6 text-center">
            <p className="text-sm text-red-400 mb-3">This is taking longer than expected.</p>
            <button
              onClick={() => { abortRef.current?.abort(); setTimedOut(false); window.location.reload(); }}
              className="px-6 py-3 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90"
            >
              Retry
            </button>
          </div>
        )}

        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (status === 'loading') {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sm text-zinc-400">Loading trajectories…</p>
      </div>
    );
  }

  if (status === 'generating') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        <div className="w-8 h-8 border-2 border-accent-cyan border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm text-zinc-400">Your trajectories are still being generated…</p>
        <p className="text-xs text-zinc-600 mt-1">This usually takes under 60 seconds. Refresh when ready.</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6">
        <p className="text-sm text-red-400 mb-4">{error ?? 'Something went wrong.'}</p>
        <button
          onClick={() => window.location.reload()}
          className="px-6 py-3 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="px-6 py-12">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-white mb-2">Your Career Trajectories</h1>
          <p className="text-sm text-zinc-400">
            We generated {paths.length} personalized paths based on your profile. Select one to explore.
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3">
            <p className="text-sm text-red-400">{error}</p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {paths.map((path) => {
            const isBest = path.isBestMatch;
            const mColor = matchColor(path.matchScorePct);
            const gapWidth = Math.min(100, (path.skillGapCount / 10) * 100);

            return (
              <div
                key={path.id}
                className={[
                  'bg-zinc-900 border rounded-xl p-5 flex flex-col',
                  isBest ? 'border-accent-cyan/40' : 'border-zinc-800',
                ].join(' ')}
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <p className={`text-2xl font-bold ${mColor}`}>{path.matchScorePct}%</p>
                    <p className="text-[10px] text-zinc-500 mb-1">match</p>
                    <h2 className="text-sm font-bold text-white">{path.pathName}</h2>
                  </div>
                  {isBest && (
                    <span className="shrink-0 inline-block text-[10px] font-bold uppercase tracking-widest text-accent-cyan bg-accent-cyan/10 border border-accent-cyan/30 rounded px-2 py-0.5">
                      Best Match
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs mb-4">
                  <span className="text-zinc-400">
                    <span className={`font-semibold ${matchColor(path.matchScorePct)}`}>{path.roiIndicator}</span>
                    {' '}ROI
                  </span>
                  <span className="text-zinc-400">
                    <span className="text-white font-semibold">
                      {path.salaryLpa ? `₹${path.salaryLpa} LPA` : '—'}
                    </span>
                  </span>
                  <span className="text-zinc-400">
                    <span className="text-white font-semibold">{path.timelineLabel}</span>
                  </span>
                </div>

                <div className="mb-4">
                  <div className="flex justify-between text-[10px] text-zinc-500 mb-1">
                    <span>Skill gaps: {path.skillGapCount}</span>
                    <span>{EFFORT_LABEL[path.effortLevel] ?? path.effortLevel}</span>
                  </div>
                  <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isBest ? 'bg-accent-cyan' : 'bg-zinc-500'}`}
                      style={{ width: `${gapWidth}%` }}
                    />
                  </div>
                </div>

                <p className="text-xs text-zinc-500 leading-relaxed mb-4 flex-1">{path.whyThisPath}</p>

                <button
                  onClick={() => void handleSelectPath(path.id)}
                  disabled={!!selectedId}
                  className={[
                    'w-full py-2.5 text-sm font-semibold rounded-xl transition-all disabled:opacity-50',
                    isBest
                      ? 'bg-accent-cyan text-black hover:opacity-90'
                      : 'border border-zinc-700 text-zinc-300 hover:border-zinc-500',
                  ].join(' ')}
                >
                  Select This Path
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-8 text-center">
          <button
            onClick={() => router.push('/trajectory/refine')}
            className="text-sm text-zinc-500 hover:text-accent-cyan transition-colors"
          >
            Not what you expected? Tell us what you&apos;re looking for
          </button>
        </div>
      </div>
    </div>
  );
}
