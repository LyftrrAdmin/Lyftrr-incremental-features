import { config } from '@/config';

export type TrajectoryJobOutcome = 'complete' | 'failed' | 'timeout';

interface PollOptions {
  signal?: AbortSignal;
  firstDelayMs?: number;
  intervalMs?: number;
  maxAttempts?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

/**
 * Tracks whether an SSE stream has delivered a message *recently*, not just
 * "ever". A plain sticky boolean (set true on the first message, never reset)
 * used to gate REST-poll fallback here — but `fetchEventSource` reconnects
 * silently on any transient hiccup, and the backend's terminal publish goes
 * out over Redis pub/sub with no replay, so a publish that lands during
 * exactly that reconnect gap is lost forever. A caller trusting a sticky
 * "was alive once" flag then never polls again even though the job finished
 * server-side — the generating screen spins forever until a manual refresh
 * (DRIFT-079). `staleMs` should comfortably exceed the backend's normal
 * message cadence during a generation.
 */
export function createSseLiveness(staleMs = 15_000) {
  let lastMessageAt = 0;
  return {
    markAlive(): void {
      lastMessageAt = Date.now();
    },
    isAlive(): boolean {
      return lastMessageAt > 0 && Date.now() - lastMessageAt < staleMs;
    },
  };
}

/**
 * Gives the SSE stream a short grace period to prove it's alive (deliver at
 * least one message) before running a poll at all. An SSE connection that's
 * already receiving messages will also deliver the terminal event, so there's
 * no need to additionally hit a REST endpoint on a fixed interval for the rest
 * of the run — that was previously happening unconditionally alongside a
 * healthy SSE stream (~20 redundant `/paths` requests over a ~60s generation).
 *
 * `sseAlive` is optional: a caller whose own `poll` is a single bounded call
 * re-invoked periodically by its own retry loop (so a stale/dead SSE stream
 * gets a fresh reassessment every cycle) should pass it, keeping the
 * skip-while-healthy saving. A caller whose `poll` is itself an indefinite
 * loop that needs to keep reassessing liveness on every iteration should omit
 * it — `poll` always runs, and the loop's own (recency-based) checks decide
 * per-iteration whether to actually hit the network. Passing a *sticky*
 * "ever alive" flag as `sseAlive` for a call that only fires once (no outer
 * retry loop of its own) reintroduces DRIFT-079 — use `createSseLiveness()`.
 */
export async function pollAfterSseGrace<T>(
  poll: () => Promise<T | null>,
  opts: { sseAlive?: () => boolean; signal?: AbortSignal; graceMs?: number },
): Promise<T | null> {
  await sleep(opts.graceMs ?? 3000);
  if (opts.signal?.aborted || opts.sseAlive?.()) return null;
  return poll();
}

/**
 * Bounded fallback for SSE completion events. Fast jobs (milestone build and
 * refine finish in ~1–3s) can complete before the browser's SSE connection is
 * established, and Redis pub/sub has no replay — the `complete` event is then
 * lost forever. Polls GET /api/trajectory/status until the job reaches a
 * terminal state or the attempt budget runs out (default ~31s).
 */
export async function pollTrajectoryStatus(
  token: string,
  { signal, firstDelayMs = 1000, intervalMs = 2000, maxAttempts = 15 }: PollOptions = {},
): Promise<TrajectoryJobOutcome> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await sleep(attempt === 0 ? firstDelayMs : intervalMs);
    if (signal?.aborted) return 'timeout';
    try {
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/status`, {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (res.ok) {
        const data = (await res.json()) as { status?: string };
        if (data.status === 'complete') return 'complete';
        if (data.status === 'failed') return 'failed';
      }
    } catch {
      if (signal?.aborted) return 'timeout';
      // network hiccup — keep polling
    }
  }
  return 'timeout';
}

export interface TrajectoryPathsSnapshot {
  generationId: string;
  status: 'ready' | 'generating' | 'failed';
  paths: unknown[];
  realityCheck?: unknown | null;
  realityCheckAcknowledgedAt?: string | null;
}

/**
 * Bounded recovery poll for the generating page: resolves with the paths
 * snapshot once GET /api/trajectory/paths reports ready. When a generationId
 * is given, only that generation's paths are accepted, so a fresh run never
 * resurrects a previous generation's results.
 *
 * `onFailed` is opt-in: GET /api/trajectory/paths already reports
 * `status: 'failed'` for a genuinely failed job (trajectory.service.ts's
 * getPathsResponse), but callers that don't pass it keep the exact prior
 * behavior (silently treated the same as still-generating, i.e. `null` once
 * attempts run out) — added so a caller can react to a real failure signal
 * immediately instead of only ever timing out blind to it (DRIFT-061).
 */
export async function pollTrajectoryPaths(
  token: string,
  generationId: string | null,
  {
    signal,
    firstDelayMs = 2000,
    intervalMs = 2500,
    maxAttempts = 24,
    onFailed,
  }: PollOptions & { onFailed?: () => void } = {},
): Promise<TrajectoryPathsSnapshot | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await sleep(attempt === 0 ? firstDelayMs : intervalMs);
    if (signal?.aborted) return null;
    try {
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/trajectory/paths`, {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (res.ok) {
        const data = (await res.json()) as TrajectoryPathsSnapshot;
        if (
          data.status === 'ready' &&
          Array.isArray(data.paths) &&
          data.paths.length > 0 &&
          (!generationId || data.generationId === generationId)
        ) {
          return data;
        }
        if (data.status === 'failed') {
          onFailed?.();
          return null;
        }
      }
    } catch {
      if (signal?.aborted) return null;
      // network hiccup — keep polling
    }
  }
  return null;
}
