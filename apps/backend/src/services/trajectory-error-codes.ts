/**
 * Classifies why a trajectory job failed, persisted on
 * `trajectory_generation_jobs.error_code` so a later, independent retry
 * request can tell these apart:
 *   - GEMINI_TIMEOUT / AI_UNAVAILABLE: apps/AI was slow, unreachable, or
 *     returned something unusable — transient, safe to retry.
 *   - PROCESSING_ERROR: our own code (a bad DB write, a bug) — retrying the
 *     exact same input will fail the exact same way, so it isn't offered.
 * Shared by trajectory-job-processor.ts (which sets it) and trajectory.service.ts
 * (which reads it to decide whether POST /api/trajectory/retry is allowed) —
 * kept in its own module so neither has to import the other.
 */
export type TrajectoryErrorCode =
  | 'GEMINI_TIMEOUT'
  | 'AI_UNAVAILABLE'
  | 'WORKER_CRASHED'
  | 'PROCESSING_ERROR';

const AI_UNAVAILABLE_MARKERS = [
  'ai_service_unreachable',
  'ai_service_http_error',
  'ai_service_empty_response',
  'milestones_ai_unavailable',
];

export function classifyJobError(err: unknown): TrajectoryErrorCode {
  const msg = String(err);
  if (msg.includes('trajectory_job_deadline_exceeded')) return 'GEMINI_TIMEOUT';
  if (AI_UNAVAILABLE_MARKERS.some((marker) => msg.includes(marker))) return 'AI_UNAVAILABLE';
  return 'PROCESSING_ERROR';
}

export function isRetryableErrorCode(code: string | null | undefined): boolean {
  return code === 'GEMINI_TIMEOUT' || code === 'AI_UNAVAILABLE' || code === 'WORKER_CRASHED';
}
