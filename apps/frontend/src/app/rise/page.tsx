'use client';

import { useCallback, useEffect, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { config } from '@/config';

type TrajectoryPayload = {
  trajectory: {
    pathName: string;
    trajectoryProgressPct: number;
    trajectoryUpdated: boolean;
    trajectoryUpdateChanges: string[];
    sessionsCount: number;
    stages: { name: string; milestoneCount: number }[];
  } | null;
};

export default function RisePage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [data, setData] = useState<TrajectoryPayload | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshTrajectory = useCallback(async () => {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      setError(j.error ?? `Request failed (${res.status})`);
      return;
    }
    setData((await res.json()) as TrajectoryPayload);
    setError(null);
  }, [getToken]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    void (async () => {
      try {
        const token = await getToken();
        if (!token || ac.signal.aborted) return;
        const res = await fetch(
          `${config.NEXT_PUBLIC_API_URL}/api/trajectory`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: ac.signal,
          },
        );
        if (ac.signal.aborted) return;
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          setError(j.error ?? `Request failed (${res.status})`);
          return;
        }
        setData((await res.json()) as TrajectoryPayload);
        setError(null);
      } catch {
        if (!ac.signal.aborted) {
          setError('Could not load trajectory.');
        }
      }
    })();
    return () => ac.abort();
  }, [isLoaded, isSignedIn, getToken]);

  async function dismissUpdate() {
    const token = await getToken();
    if (!token) return;
    const res = await fetch(
      `${config.NEXT_PUBLIC_API_URL}/api/trajectory/dismiss-update`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (res.status === 204) {
      setPanelOpen(false);
      await refreshTrajectory();
    }
  }

  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-base px-6">
        <p className="text-sm text-zinc-400">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-base px-6">
        <p className="text-sm text-zinc-400">
          Sign in to view your Rise trajectory.
        </p>
      </div>
    );
  }

  const tr = data?.trajectory;
  const showBadge =
    Boolean(tr?.trajectoryUpdated) &&
    (tr?.trajectoryUpdateChanges?.length ?? 0) > 0;

  return (
    <div className="min-h-screen bg-base px-6 py-10">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-2xl font-bold text-white mb-2">Rise</h1>
        <p className="text-sm text-zinc-400 mb-8">
          Your career trajectory and milestones.
        </p>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        )}

        {!tr && !error && (
          <p className="text-zinc-400 text-sm">
            No trajectory yet. Complete onboarding or open trajectory
            generation.
          </p>
        )}

        {tr && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  {tr.pathName}
                </h2>
                <p className="text-sm text-zinc-500 mt-1">
                  Overall progress: {tr.trajectoryProgressPct}%
                </p>
                <p className="text-sm text-zinc-500">
                  Completed sessions: {tr.sessionsCount}
                </p>
              </div>
              {showBadge && (
                <button
                  type="button"
                  onClick={() => setPanelOpen(true)}
                  className="shrink-0 rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-medium text-cyan-400 ring-1 ring-cyan-500/40"
                >
                  Trajectory updated
                </button>
              )}
            </div>

            <ul className="space-y-2">
              {tr.stages.map((s) => (
                <li
                  key={s.name}
                  className="flex justify-between text-sm text-zinc-300 border-b border-zinc-800/80 pb-2"
                >
                  <span>{s.name}</span>
                  <span className="text-zinc-500">
                    {s.milestoneCount} milestones
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {panelOpen && tr && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="what-changed-title"
          >
            <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-900 p-6 shadow-xl">
              <h3
                id="what-changed-title"
                className="text-lg font-semibold text-white mb-3"
              >
                What changed
              </h3>
              <ul className="list-disc pl-5 space-y-2 text-sm text-zinc-300 mb-6">
                {tr.trajectoryUpdateChanges.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <div className="flex gap-3 justify-end">
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  className="text-sm text-zinc-400 hover:text-white"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => void dismissUpdate()}
                  className="rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-500"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
