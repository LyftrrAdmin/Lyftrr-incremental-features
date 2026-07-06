import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';

/**
 * Emitted whenever an admin promotes a user-submitted skill to the verified
 * catalog. There is deliberately NO worker for this queue: jobs accumulate in
 * the "waiting" state as a durable backlog (browsable in Bull Board). When a
 * consumer ships in the future (e.g. AI skill-embedding refresh, notifying the
 * submitter), it will drain the backlog from the start. The promotion itself
 * (DB write + catalog refresh) is already complete before the job is enqueued.
 */
export interface SkillPromotedJobData {
  key: string;
  label: string;
  category: string;
  /** users.id of the admin who promoted it (null if admin-by-Clerk-metadata only). */
  promotedBy: string | null;
  /** ISO timestamp of the promotion. */
  promotedAt: string;
  /** skills_catalog_meta.version after the promotion's catalog refresh. */
  catalogVersion: number | null;
}

const QUEUE_NAME = 'skill_promotions';

let _queue: Queue<SkillPromotedJobData> | null = null;

export function getSkillPromotionsQueue(): Queue<SkillPromotedJobData> {
  if (!_queue) {
    _queue = new Queue<SkillPromotedJobData>(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        // These only take effect once a consumer exists; until then jobs sit
        // untouched in "waiting". Keep a generous completed history so the
        // processed jobs remain a promotion audit trail afterwards.
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 1000,
        removeOnFail: 100,
      },
    });
  }
  return _queue;
}

/** Enqueue a skill.promoted event. Returns the BullMQ job ID. */
export async function enqueueSkillPromoted(data: SkillPromotedJobData): Promise<string> {
  const queue = getSkillPromotionsQueue();
  // ':' is BullMQ's Redis key separator and rejected in custom job IDs.
  const jobId = `skill-promoted-${data.key}-${Date.parse(data.promotedAt)}`;
  const job = await queue.add('skill.promoted', data, { jobId });
  return job.id ?? jobId;
}
