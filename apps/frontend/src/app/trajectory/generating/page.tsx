'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';
import { fetchSse } from '@/lib/fetch-sse';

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

type Phase = 'loading' | 'selecting' | 'done';

export default function TrajectoryGeneratingPage() {
  const router = useRouter();
  const { userId, getToken } = useAuth();

  const [phase, setPhase] = useState<Phase>('loading');
  const [progressPct, setProgressPct] = useState(5);
  const [statusMsg, setStatusMsg] = useState(PROGRESS_MESSAGES[0]);
  const [factIndex, setFactIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const startedAt = useRef<number>(0);

  useEffect(() => {
    if (!userId) return;

    const factTimer = setInterval(() => {
      setFactIndex(i => (i + 1) % DID_YOU_KNOW.length);
    }, 10_000);

    const timeoutTimer = setTimeout(() => {
      setTimedOut(true);
      abortRef.current?.abort();
    }, 60_000);

    void (async () => {
      try {
        const token = await getToken();
        if (!token) return;

        // POST generate first
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/generate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({}),
        });
        if (!res.ok) {
          const data = await res.json() as { error?: string };
          if (data.error !== 'generation_in_progress') {
            setError(`Generation failed: ${data.error ?? 'unknown error'}`);
            return;
          }
        }

        // Open SSE stream with auth via fetch
        const ac = new AbortController();
        abortRef.current = ac;

        const handleMessage = (raw: string) => {
          let msg: Record<string, unknown>;
          try { msg = JSON.parse(raw) as Record<string, unknown>; }
          catch { return; }

          const type = msg['type'] as string;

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
          }
          if (type === 'paths_ready') {
            setProgressPct(100);
            clearTimeout(timeoutTimer);
            ac.abort();
            router.push('/trajectory/options');
          }
          if (type === 'complete') {
            setProgressPct(100);
            setPhase('done');
            clearTimeout(timeoutTimer);
            ac.abort();
            setTimeout(() => router.push('/rise'), 400);
          }
        };

        await fetchSse(
          `${config.NEXT_PUBLIC_API_URL}/api/trajectory/events?userId=${encodeURIComponent(userId)}`,
          token,
          handleMessage,
          ac.signal,
        );
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError('Could not reach the server. Please check your connection.');
      }
    })();

    return () => {
      clearInterval(factTimer);
      clearTimeout(timeoutTimer);
      abortRef.current?.abort();
    };
  }, [userId, router, getToken]);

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
        {phase === 'selecting' ? '~10 seconds remaining' : '~30 seconds remaining'}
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
          <p className="text-sm text-red-400 mb-3">This is taking longer than expected.</p>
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
