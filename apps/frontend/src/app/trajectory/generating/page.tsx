'use client';

/**
 * Backlog: migrate from ``GET /api/trajectory/status`` polling to ``EventSource`` on
 * ``/api/trajectory/events`` (and ``/updates`` after milestone changes) per product contract.
 */

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { config } from '@/config';

const STATUS_MESSAGES = [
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

const POLL_INTERVAL_MS = 3000;
const STATUS_ROTATE_MS = 6000;
const TIMEOUT_MS = 60000;

export default function TrajectoryGeneratingPage() {
  const router = useRouter();
  const [msgIndex, setMsgIndex] = useState(0);
  const [factIndex, setFactIndex] = useState(0);
  const [progress, setProgress] = useState(5);
  const [timedOut, setTimedOut] = useState(false);
  const startedAt = useRef(Date.now());
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // Prevent browser back (generation in progress)
    history.replaceState(null, '', window.location.href);

    // Rotate status messages every 6 seconds
    const msgTimer = setInterval(() => {
      setMsgIndex((i) => (i + 1) % STATUS_MESSAGES.length);
    }, STATUS_ROTATE_MS);

    // Rotate facts every 10 seconds
    const factTimer = setInterval(() => {
      setFactIndex((i) => (i + 1) % DID_YOU_KNOW.length);
    }, 10000);

    // Animate progress bar forward (time-based estimate, 30–35s total)
    const progressTimer = setInterval(() => {
      const elapsed = Date.now() - startedAt.current;
      const estimated = Math.min(95, Math.round((elapsed / 33000) * 100));
      setProgress(estimated);
    }, 500);

    // Poll trajectory status
    pollRef.current = setInterval(async () => {
      const elapsed = Date.now() - startedAt.current;
      if (elapsed >= TIMEOUT_MS) {
        setTimedOut(true);
        clearAllTimers();
        return;
      }

      try {
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/status`, {
          credentials: 'include',
        });
        if (!res.ok) return;
        const data = await res.json() as { status?: string };
        if (data.status === 'complete') {
          setProgress(100);
          clearAllTimers();
          setTimeout(() => router.push('/rise'), 400);
        }
      } catch {
        // Silently retry on network errors
      }
    }, POLL_INTERVAL_MS);

    function clearAllTimers() {
      clearInterval(msgTimer);
      clearInterval(factTimer);
      clearInterval(progressTimer);
      if (pollRef.current) clearInterval(pollRef.current);
    }

    return () => clearAllTimers();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-base flex flex-col items-center justify-center px-6">
      {/* Concentric circle spinner */}
      <div className="relative w-48 h-48 mb-8">
        {/* Outer ring — slow spin */}
        <svg className="absolute inset-0 w-full h-full animate-spin" style={{ animationDuration: '8s' }} viewBox="0 0 192 192">
          <circle cx="96" cy="96" r="88" fill="none" stroke="#2a2a2a" strokeWidth="1.5" />
          <circle
            cx="96" cy="96" r="88"
            fill="none"
            stroke="url(#grad-outer)"
            strokeWidth="1.5"
            strokeDasharray="120 432"
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id="grad-outer" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#06b6d4" />
              <stop offset="100%" stopColor="#a855f7" />
            </linearGradient>
          </defs>
        </svg>

        {/* Middle ring — medium spin, reverse */}
        <svg className="absolute inset-0 w-full h-full" style={{ animation: 'spin 5s linear infinite reverse' }} viewBox="0 0 192 192">
          <circle cx="96" cy="96" r="64" fill="none" stroke="#222" strokeWidth="1.5" />
          <circle
            cx="96" cy="96" r="64"
            fill="none"
            stroke="url(#grad-mid)"
            strokeWidth="1.5"
            strokeDasharray="80 322"
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id="grad-mid" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>
        </svg>

        {/* Inner ring — fast spin */}
        <svg className="absolute inset-0 w-full h-full animate-spin" style={{ animationDuration: '3s' }} viewBox="0 0 192 192">
          <circle cx="96" cy="96" r="40" fill="none" stroke="#1a1a1a" strokeWidth="1.5" />
          <circle
            cx="96" cy="96" r="40"
            fill="none"
            stroke="url(#grad-inner)"
            strokeWidth="2"
            strokeDasharray="40 211"
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id="grad-inner" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#06b6d4" />
              <stop offset="100%" stopColor="#7c3aed" />
            </linearGradient>
          </defs>
        </svg>

        {/* Gradient center dot */}
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className="w-16 h-16 rounded-full"
            style={{ background: 'radial-gradient(circle at 40% 40%, #a855f7, #06b6d4 60%, #1a1a1a)' }}
          />
        </div>
      </div>

      {/* Progress bar */}
      <div className="w-full max-w-sm h-1.5 bg-zinc-800 rounded-sm mb-5 overflow-hidden">
        <div
          className="h-full rounded-sm transition-all duration-500"
          style={{
            width: `${progress}%`,
            background: 'linear-gradient(to right, #06b6d4, #a855f7)',
          }}
        />
      </div>

      {/* Rotating status message */}
      <p className="text-base font-medium text-accent-cyan mb-1 transition-opacity duration-500">
        {STATUS_MESSAGES[msgIndex]}
      </p>
      <p className="text-xs text-text-secondary mb-1">
        Status messages rotate: {STATUS_MESSAGES.map((m) => `"${m}"`).join(' / ')}
      </p>
      <p className="text-xs text-text-secondary mb-6">~30 seconds remaining</p>

      {/* Did you know */}
      <div className="max-w-sm bg-zinc-900 border border-zinc-700 rounded-xl px-6 py-4 text-center">
        <p className="text-sm text-text-secondary">{DID_YOU_KNOW[factIndex]}</p>
      </div>

      {/* Timeout retry */}
      {timedOut && (
        <div className="mt-8 text-center">
          <p className="text-sm text-red-400 mb-3">This is taking longer than expected.</p>
          <button
            onClick={() => {
              startedAt.current = Date.now();
              setTimedOut(false);
              setProgress(5);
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
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
