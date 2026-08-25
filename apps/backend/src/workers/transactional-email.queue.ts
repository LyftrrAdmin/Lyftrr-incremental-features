import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';
import type { EmailEventKey } from '../lib/email/event-registry';
import type { EmailAttachment } from '../lib/email/types';

export interface TransactionalEmailJobData {
  to: string;
  subject: string;
  htmlBody?: string;
  textBody?: string;
  attachments?: EmailAttachment[];
  /** Checked against EMAIL_EVENT_REGISTRY inside the worker before sending. */
  eventKey: EmailEventKey;
  /** Clerk's own Email resource id, a sessionPaymentId, etc. — logging/traceability only. */
  sourceId: string;
}

const QUEUE_NAME = 'transactional_email';

let _queue: Queue<TransactionalEmailJobData> | null = null;

export function getTransactionalEmailQueue(): Queue<TransactionalEmailJobData> {
  if (!_queue) {
    _queue = new Queue<TransactionalEmailJobData>(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 15_000 },
        removeOnComplete: 100,
        removeOnFail: 50,
      },
    });
  }
  return _queue;
}

/**
 * Enqueue one already-rendered transactional email for delivery. Shared by
 * every "this MUST be sent, retry until it is" producer (Clerk's self-
 * delivered templates, the session-payment receipt, anything similar added
 * later) — as opposed to notification-dispatch's best-effort push+email
 * channel, which stays a separate queue on purpose (see event-registry.ts's
 * header comment / the plan this was built from).
 *
 * jobId dedupes: pass the webhook's svix-id for Clerk-sourced emails so
 * automatic webhook redelivery never double-sends, or any other stable id
 * (e.g. sessionPaymentId) for everything else.
 */
export async function enqueueTransactionalEmail(
  jobId: string,
  data: TransactionalEmailJobData,
): Promise<void> {
  const queue = getTransactionalEmailQueue();
  await queue.add('deliver', data, { jobId });
}
