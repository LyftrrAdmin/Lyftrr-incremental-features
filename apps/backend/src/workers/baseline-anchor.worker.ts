import { Job, Worker } from 'bullmq';
import { config } from '../config';
import { getRedisConnection } from './redis-connection';
import type { BarsLadder, GenerateAnchorsJobData } from './baseline-anchor.queue';

// Cold-cache ladders involve a real LLM call + search grounding, which can
// legitimately take longer than a typical fast endpoint — confirmed live via
// SSH tunnel to the dev AI service, where a genuine cache-miss abandoned at
// 15s. Sized against this codebase's own precedent for LLM-calling routes
// (TRAJECTORY_JOB_DEADLINE_MS defaults to 60s).
const AI_FETCH_TIMEOUT_MS = 45_000;

async function callGenerateAnchors(
  data: GenerateAnchorsJobData,
): Promise<BarsLadder | null> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) return null;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), AI_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/internal/baseline/generate-anchors`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Api-Key': key,
      },
      body: JSON.stringify({
        skillKey: data.skillKey,
        domainTrack: data.domainTrack,
        roleProficiencyTarget: data.roleProficiencyTarget,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.warn('[baseline-anchor-worker] AI call failed', {
        skillKey: data.skillKey,
        status: res.status,
      });
      return null;
    }
    const json = (await res.json()) as { ladder: BarsLadder };
    return json.ladder;
  } catch (err) {
    console.warn('[baseline-anchor-worker] AI call error', {
      skillKey: data.skillKey,
      err: String(err),
    });
    return null;
  } finally {
    clearTimeout(t);
  }
}

export function startBaselineAnchorWorker(): Worker<GenerateAnchorsJobData, BarsLadder | null> {
  const worker = new Worker<GenerateAnchorsJobData, BarsLadder | null>(
    'baseline_generate_anchors',
    async (job: Job<GenerateAnchorsJobData>) => callGenerateAnchors(job.data),
    { connection: getRedisConnection(), concurrency: 5 },
  );

  worker.on('failed', (job, err) => {
    console.error('[baseline-anchor-worker] job failed', {
      jobId: job?.id,
      skillKey: job?.data.skillKey,
      err: err.message,
    });
  });

  return worker;
}
