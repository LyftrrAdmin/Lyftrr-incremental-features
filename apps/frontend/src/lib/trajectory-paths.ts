'use client';

import { useEffect, useRef, useState } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import {
  TRAJECTORY_SLOW_NOTICE_MS,
  TRAJECTORY_HARD_TIMEOUT_MS,
  TRAJECTORY_POLL_MAX_ATTEMPTS,
} from '@lyftrr/constants';
import { useAuth } from '@/lib/clerk-react';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { pollAfterSseGrace, pollTrajectoryPaths } from '@/lib/trajectory-polling';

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

export type TrajectoryPathsStatus = 'loading' | 'ready' | 'error';

export interface TrajectoryPathGenerationResult {
  status: TrajectoryPathsStatus;
  paths: TrajectoryPathOption[];
  realityCheck: RealityCheck | null;
  realityCheckAcknowledgedAt: string | null;
  error: string | null;
  /**
   * Purely informational — the job is still processing longer than usual.
   * Never itself a failure signal; only an authoritative backend event
   * (SSE `failed`/`escalated`, or the poll backstop's `onFailed`) sets
   * `status: 'error'`. Callers can use this to show a non-blocking "still
   * working" note without touching their loading UI (DRIFT-061).
   */
  isSlow: boolean;
}

/**
 * Triggers real trajectory path generation and resolves with the result —
 * same mechanics as trajectory/generating/page.tsx (SSE + bounded poll
 * backstop), factored out so every screen that needs real path options
 * (your-trajectory-matches, the compare overlay, etc.) shares one
 * implementation instead of duplicating SSE/abort handling.
 *
 * Waiting vs. failing are deliberately separate: elapsed client time alone
 * never declares failure (it used to — a flat 60s client timer would both
 * show an error and hard-abort SSE/polling even when the backend's own job
 * deadline explicitly allows longer, and AI's Gemini fallback routinely does
 * — DRIFT-061, command-center/drift-log.md). Only a real backend signal ends
 * the wait as a failure.
 */
export function useTrajectoryPathGeneration(): TrajectoryPathGenerationResult {
  const { userId, getToken } = useAuth();
  const [status, setStatus] = useState<TrajectoryPathsStatus>('loading');
  const [paths, setPaths] = useState<TrajectoryPathOption[]>([]);
  const [realityCheck, setRealityCheck] = useState<RealityCheck | null>(null);
  const [realityCheckAcknowledgedAt, setRealityCheckAcknowledgedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSlow, setIsSlow] = useState(false);
  const pathsShownRef = useRef(false);
  // Set as soon as any SSE message arrives — proof the stream is alive, so
  // the REST poll backstop below can skip itself.
  const sseAliveRef = useRef(false);

  useEffect(() => {
    if (!userId) return;

    const ctrl = new AbortController();
    const pollCtrl = new AbortController();

    // Non-blocking notice only — never ends the wait or declares failure.
    const slowNoticeTimer = setTimeout(() => {
      if (!pathsShownRef.current) setIsSlow(true);
    }, TRAJECTORY_SLOW_NOTICE_MS);

    // Real give-up point — well past the backend's own job deadline
    // (TRAJECTORY_JOB_DEADLINE_MS), not an arbitrary shorter client guess.
    const hardTimeoutTimer = setTimeout(() => {
      if (!pathsShownRef.current) {
        setError('This is taking longer than expected.');
        setStatus('error');
      }
      ctrl.abort();
      pollCtrl.abort();
    }, TRAJECTORY_HARD_TIMEOUT_MS);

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
      clearTimeout(hardTimeoutTimer);
    }

    function showFailed(message: string) {
      if (pathsShownRef.current) return;
      pathsShownRef.current = true;
      ctrl.abort();
      pollCtrl.abort();
      setError(message);
      setStatus('error');
      clearTimeout(slowNoticeTimer);
      clearTimeout(hardTimeoutTimer);
    }

    function handleData(raw: string) {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }
      sseAliveRef.current = true;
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

      // Native EventSource cannot send an Authorization header, so we use a
      // fetch-based SSE client that forwards the verified Clerk Bearer token.
      void fetchEventSource(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/events`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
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
          body: JSON.stringify({}),
        });
        if (!res.ok) {
          const data = (await res.json()) as { error?: string };
          if (data.error !== 'generation_in_progress') {
            setError(`Generation failed: ${data.error ?? 'unknown error'}`);
            setStatus('error');
            clearTimeout(slowNoticeTimer);
            clearTimeout(hardTimeoutTimer);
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
        clearTimeout(hardTimeoutTimer);
        return;
      }

      // Backstop for a missed paths_ready event — but only once the SSE
      // stream has had a short grace period to prove it's alive; a stream
      // that's already delivering messages will also deliver paths_ready.
      // Sized to cover TRAJECTORY_HARD_TIMEOUT_MS, and onFailed reacts to an
      // authoritative backend failure immediately rather than only ever
      // timing out blind to it (DRIFT-061).
      if (!token) return;
      const snapshot = await pollAfterSseGrace(
        () =>
          pollTrajectoryPaths(token, generationId, {
            signal: pollCtrl.signal,
            maxAttempts: TRAJECTORY_POLL_MAX_ATTEMPTS,
            onFailed: () =>
              showFailed('We could not build your trajectory paths. Please try again.'),
          }),
        { sseAlive: () => sseAliveRef.current, signal: pollCtrl.signal },
      );
      if (snapshot) {
        showPaths(
          snapshot.paths as TrajectoryPathOption[],
          (snapshot.realityCheck as RealityCheck | undefined) ?? null,
          snapshot.realityCheckAcknowledgedAt ?? null,
        );
      }
    })();

    return () => {
      clearTimeout(slowNoticeTimer);
      clearTimeout(hardTimeoutTimer);
      ctrl.abort();
      pollCtrl.abort();
    };
  }, [userId, getToken]);

  return { status, paths, realityCheck, realityCheckAcknowledgedAt, error, isSlow };
}
