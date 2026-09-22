'use client';

import { useEffect, useRef, useState } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import {
  TRAJECTORY_SLOW_NOTICE_MS,
  TRAJECTORY_STALE_NOTICE_MS,
} from '@lyftrr/constants';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { createAuthedSseFetch } from '@/lib/authed-sse-fetch';
import { createSseLiveness, pollAfterSseGrace, pollTrajectoryPaths, pollTrajectoryStatus } from '@/lib/trajectory-polling';

export interface TrajectoryPathOption {
  id: string;
  generationId: string;
  pathName: string;
  matchScorePct: number;
  isBestMatch: boolean;
  roiIndicator: string;
  salaryLpa: string;
  timelineLabel: string;
  skillGapCount: number;
  effortLevel: 'low' | 'medium' | 'high' | 'very_high';
  whyThisPath?: string;
  catalogTrajectoryId?: string;
  source?: 'curated' | 'ai';
  isSelected: boolean;
}

// Mirrors apps/backend/src/contracts/trajectory.ts's realityCheckSchema — a
// property of the whole generation batch (not any single path), surfaced by
// AI PR #120 (apps/AI/, not yet merged as of this writing).
export interface RealityCheckSuggestedTarget {
  title: string;
  timelineLabel: string;
  catalogTrajectoryId?: string | null;
  rationale: string;
}

export interface RealityCheck {
  aspirationRealismScore: number;
  requiresRealityCheck: boolean;
  edgeScenario?: string | null;
  headline: string;
  goalSummary: string;
  selectedTimelineLabel: string;
  typicalTimelineLabel: string;
  typicalTimelineCaption: string;
  achievedInTimelinePctLabel: string;
  achievedInTimelineCaption: string;
  realisticNearestStep: string;
  realisticNearestStepCaption: string;
  suggestedNearTermTargets: RealityCheckSuggestedTarget[];
}

export type RealityCheckChoice = 'nearer_goal' | 'recommended_path' | 'keep_original';

// Mirrors apps/backend/src/contracts/trajectory.ts's trajectorySummarySchema —
// a deterministic (no-LLM), per-path detail panel from the AI service's
// /internal/trajectory/summary. `null` (with a reason) for a generated/stub
// path with no catalog document, or if the AI service is unreachable.
export interface TrajectorySummaryCareerOutlookNode {
  kind: 'current' | 'stage';
  label: string;
  roleTitle: string;
  timelineLabel?: string | null;
  milestoneCount?: number | null;
  salaryLpaLabel?: string | null;
}

export interface TrajectorySummary {
  catalogTrajectoryId: string;
  header: {
    title: string;
    subtitle: string;
    transitionType: string;
    trackLabel: string;
    stageCount: number;
    typicalTimelineLabel: string;
    difficulty: string;
    provenance: string;
  };
  careerOutlook: {
    caption: string;
    nodes: TrajectorySummaryCareerOutlookNode[];
  };
  commitment: {
    learningInvestmentLabel: string;
    learningInvestmentCaption: string;
    averageTimelineLabel: string;
    averageTimelineCaption: string;
    weeklyEffortLabel: string;
    weeklyEffortCaption: string;
    successRateLabel: string;
    successRateCaption: string;
    footerNote: string;
  };
  skillsYouWillBuild: { name: string; category: string }[];
  thingsToKnow: {
    bullets: string[];
    aiImpact: { level: string; summary: string; detail: string };
  };
  decisionPoints: { afterStage: number; badge: string; summary: string }[];
}

export interface TrajectorySummaryResult {
  summary: TrajectorySummary | null;
  reason?: 'no_catalog_match' | 'ai_unavailable';
}

export async function fetchTrajectorySummary(
  pathId: string,
  signal?: AbortSignal,
): Promise<TrajectorySummaryResult> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/trajectory/paths/${encodeURIComponent(pathId)}/summary`,
    { signal },
  );
  if (!res.ok) return { summary: null, reason: 'ai_unavailable' };
  return res.json() as Promise<TrajectorySummaryResult>;
}

export type TrajectoryPathsStatus = 'loading' | 'ready' | 'error' | 'already_committed';

export interface TrajectoryPathGenerationResult {
  status: TrajectoryPathsStatus;
  paths: TrajectoryPathOption[];
  realityCheck: RealityCheck | null;
  realityCheckAcknowledgedAt: string | null;
  error: string | null;
  /**
   * Purely informational — the job is still processing longer than usual.
   * Never itself a failure signal, never stops the wait: only an
   * authoritative backend event (SSE `failed`/`escalated`, or the poll
   * backstop's `onFailed`) sets `status: 'error'`. Callers can use this to
   * show a non-blocking "still working" note without touching their loading
   * UI (DRIFT-061).
   */
  isSlow: boolean;
  /** Second, still non-blocking tier — "this is taking unusually long." */
  isStale: boolean;
}

/**
 * Triggers real trajectory path generation and resolves with the result —
 * same mechanics as trajectory/generating/page.tsx (SSE + bounded poll
 * backstop), factored out so every screen that needs real path options
 * (trajectory/matches, the compare overlay, etc.) shares one
 * implementation instead of duplicating SSE/abort handling.
 *
 * Truth about success/failure lives on the backend only (CLAUDE.md). Elapsed
 * client time never declares failure or stops the wait by itself — it used
 * to (a flat 60s client timer both showed an error and hard-aborted
 * SSE/polling even when the backend's own job deadline explicitly allows
 * longer, and AI's Gemini fallback routinely does — DRIFT-061). Only an
 * authoritative backend signal (SSE `failed`/`escalated`, or a poll response
 * reporting the job failed) ends the wait as a failure; the poll backstop
 * loops indefinitely otherwise rather than truncating after one batch.
 */
export function useTrajectoryPathGeneration(opts?: {
  /** Internal model-picker override (see apps/AI/app/llm/model_registry.py) —
   * forwarded for this generation only. Omitted uses the default model. */
  model?: string;
  /** When false, generation does not start yet (no SSE, no POST /generate).
   * Defaults to true — every existing caller keeps today's exact behavior of
   * generating immediately on mount. Only a caller that wants the user to
   * confirm something first (e.g. a model choice) passes false, then flips
   * it to true once ready. */
  ready?: boolean;
}): TrajectoryPathGenerationResult {
  const { userId, getToken } = useAuth();
  const model = opts?.model;
  const ready = opts?.ready ?? true;
  const [status, setStatus] = useState<TrajectoryPathsStatus>('loading');
  const [paths, setPaths] = useState<TrajectoryPathOption[]>([]);
  const [realityCheck, setRealityCheck] = useState<RealityCheck | null>(null);
  const [realityCheckAcknowledgedAt, setRealityCheckAcknowledgedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSlow, setIsSlow] = useState(false);
  const [isStale, setIsStale] = useState(false);
  const pathsShownRef = useRef(false);
  // Recency-based, not a sticky "ever alive" flag — a silent SSE reconnect
  // can swallow the one terminal event (Redis pub/sub has no replay), so the
  // REST poll backstop below needs to notice the stream going quiet again,
  // not just that it once said hello (DRIFT-079).
  const sseLivenessRef = useRef(createSseLiveness());

  useEffect(() => {
    if (!userId) return;
    if (!ready) return;

    const ctrl = new AbortController();
    const pollCtrl = new AbortController();

    // Both notices below are purely cosmetic — they change what's shown,
    // never whether SSE/polling keeps running or whether the wait ends.
    const slowNoticeTimer = setTimeout(() => {
      if (!pathsShownRef.current) setIsSlow(true);
    }, TRAJECTORY_SLOW_NOTICE_MS);
    const staleNoticeTimer = setTimeout(() => {
      if (!pathsShownRef.current) setIsStale(true);
    }, TRAJECTORY_STALE_NOTICE_MS);

    function showPaths(
      rawPaths: TrajectoryPathOption[],
      rawRealityCheck: RealityCheck | null = null,
      acknowledgedAt: string | null = null,
    ) {
      if (pathsShownRef.current) return;
      pathsShownRef.current = true;
      pollCtrl.abort();
      setPaths(rawPaths);
      setRealityCheck(rawRealityCheck);
      setRealityCheckAcknowledgedAt(acknowledgedAt);
      setStatus('ready');
      clearTimeout(slowNoticeTimer);
      clearTimeout(staleNoticeTimer);
    }

    function showFailed(message: string) {
      if (pathsShownRef.current) return;
      pathsShownRef.current = true;
      ctrl.abort();
      pollCtrl.abort();
      setError(message);
      setStatus('error');
      clearTimeout(slowNoticeTimer);
      clearTimeout(staleNoticeTimer);
    }

    function handleData(raw: string) {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }
      sseLivenessRef.current.markAlive();
      if (msg['type'] === 'paths_ready') {
        showPaths(
          (msg['paths'] as TrajectoryPathOption[]) ?? [],
          (msg['realityCheck'] as RealityCheck | undefined) ?? null,
        );
      }
      if (msg['type'] === 'failed') {
        showFailed('We could not build your trajectory paths. Please try again.');
      }
      if (msg['type'] === 'escalated') {
        showFailed("We've saved your profile and will email you when it's ready.");
      }
      // 'queued'/'progress'/'retrying' only matter for a status message UI —
      // callers here just show their own loading state, no per-message text.
    }

    void (async () => {
      let token: string | null = null;
      try {
        token = await getToken();
      } catch {
        /* handled below via the generate call's own failure path */
      }

      // UI-only guard for DRIFT-072: postGenerate() re-serves the original
      // path options + Reality Check even after a path has been selected and
      // a roadmap built — the backend is intentionally left as-is for now, so
      // this checks the one endpoint that already knows the real commitment
      // state (GET /api/trajectory/status) before ever calling /generate.
      // Failing this check open (falling through to the normal flow) is
      // deliberate — an errored/ambiguous status check must never itself
      // block a genuinely new user from generating their first trajectory.
      // Debug escape hatch: ?debugShowPaths=1 skips this guard entirely so
      // the real paths/Reality Check can still be inspected on a committed
      // account — default (no param) keeps the redirect.
      const debugShowPaths =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('debugShowPaths') === '1';
      if (token && !debugShowPaths) {
        try {
          const outcome = await pollTrajectoryStatus(token, { maxAttempts: 1, firstDelayMs: 0, signal: ctrl.signal });
          if (outcome === 'complete') {
            pathsShownRef.current = true;
            setStatus('already_committed');
            clearTimeout(slowNoticeTimer);
            clearTimeout(staleNoticeTimer);
            return;
          }
        } catch {
          if (ctrl.signal.aborted) return;
          /* network hiccup — fall through to the normal generate flow */
        }
      }

      // Native EventSource cannot send an Authorization header, so we use a
      // fetch-based SSE client that forwards the verified Clerk Bearer token —
      // refetched on every attempt (including internal reconnects) via
      // createAuthedSseFetch, since Clerk tokens are short-lived and a
      // static header baked in once here would 401 forever after expiry.
      void fetchEventSource(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/events`, {
        fetch: createAuthedSseFetch(getToken),
        signal: ctrl.signal,
        openWhenHidden: true,
        onmessage: (ev) => handleData(ev.data),
        onerror: () => {
          // Returning (not throwing) lets the client retry with backoff; a
          // terminal failure only ever comes from an authoritative signal
          // (a `failed`/`escalated` SSE message, the poll's onFailed, or the
          // hard timeout as a last resort) — never from this alone.
        },
      }).catch(() => {
        /* aborted or fatal — an authoritative failure signal or the hard
           timeout handles the user-facing error, not this rejection itself */
      });

      let generationId: string | null = null;
      try {
        const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(model ? { model } : {}),
        });
        if (!res.ok) {
          const data = (await res.json()) as { error?: string };
          if (data.error !== 'generation_in_progress') {
            setError(`Generation failed: ${data.error ?? 'unknown error'}`);
            setStatus('error');
            clearTimeout(slowNoticeTimer);
            clearTimeout(staleNoticeTimer);
            return;
          }
          // A previous run owns the job (e.g. page refresh mid-generation) —
          // its paths_ready event may have already fired, so the recovery
          // poll below is the only way to still reach the results.
        } else {
          const data = (await res.json()) as { generationId?: string };
          generationId = data.generationId ?? null;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError('Could not reach the server. Please check your connection.');
        setStatus('error');
        clearTimeout(slowNoticeTimer);
        clearTimeout(staleNoticeTimer);
        return;
      }

      // Backstop for a missed paths_ready event — but only once the SSE
      // stream has had a short grace period to prove it's alive; a stream
      // that's already delivering messages will also deliver paths_ready.
      // onFailed reacts to an authoritative backend failure immediately.
      // Loops indefinitely rather than truncating after one pass —
      // exhausting a batch with no ready/failed signal means we still don't
      // know the outcome, not that it failed (DRIFT-061); only unmount
      // (pollCtrl.abort()) or an authoritative signal ends this.
      //
      // Each batch fetches its OWN fresh token, rather than reusing the
      // `token` captured once above (fine for the immediate
      // already-committed check, not for this loop) — a generation that
      // outlives a Clerk session token (~60s) would otherwise keep polling
      // with an ever-staler token, hitting 401 unauthorized for the rest of
      // the wait. `sseAlive` is deliberately omitted from the
      // pollAfterSseGrace call below — this loop needs to keep reassessing
      // liveness on every iteration (via `sseLivenessRef.current.isAlive()`), not just
      // once before the loop starts (DRIFT-079).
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
              showPaths(
                snapshot.paths as TrajectoryPathOption[],
                (snapshot.realityCheck as RealityCheck | undefined) ?? null,
                snapshot.realityCheckAcknowledgedAt ?? null,
              );
              return null;
            }
          }
          return null;
        },
        { signal: pollCtrl.signal },
      );
    })();

    return () => {
      clearTimeout(slowNoticeTimer);
      clearTimeout(staleNoticeTimer);
      ctrl.abort();
      pollCtrl.abort();
    };
  }, [userId, getToken, ready, model]);

  return { status, paths, realityCheck, realityCheckAcknowledgedAt, error, isSlow, isStale };
}
