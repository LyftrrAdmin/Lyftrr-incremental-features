import { Queue } from 'bullmq';
import { getRedisConnection } from './redis-connection';

export interface ClerkEmailDeliveryJobData {
  to: string;
  subject: string;
  htmlBody?: string;
  textBody?: string;
  /** Clerk's template slug (e.g. "password_changed") — logging/traceability only. */
  templateSlug?: string | null;
  /** Clerk's own Email resource id — logging/traceability only. */
  clerkEmailId: string;
}

const QUEUE_NAME = 'clerk_email_delivery';

let _queue: Queue<ClerkEmailDeliveryJobData> | null = null;

export function getClerkEmailDeliveryQueue(): Queue<ClerkEmailDeliveryJobData> {
  if (!_queue) {
    _queue = new Queue<ClerkEmailDeliveryJobData>(QUEUE_NAME, {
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
 * Enqueue one Clerk-rendered email for self-delivery. jobId is the webhook's
 * svix-id so Clerk's automatic webhook redelivery on a slow/failed ack dedupes
 * for free instead of double-sending the same email.
 */
export async function enqueueClerkEmailDelivery(
  svixId: string,
  data: ClerkEmailDeliveryJobData,
): Promise<void> {
  const queue = getClerkEmailDeliveryQueue();
  await queue.add('deliver', data, { jobId: svixId });
}
