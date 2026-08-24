import { Worker } from 'bullmq';
import { getEmailProvider } from '../lib/email';
import { getRedisConnection } from './redis-connection';
import type { ClerkEmailDeliveryJobData } from './clerk-email-delivery.queue';

/** Core job logic, extracted so it's unit-testable directly (mirrors
 * notification-dispatch.worker.ts's convention). Throws on failure — unlike
 * notification dispatch's best-effort email channel, delivery IS the point of
 * this job, so an unconfigured/failing provider must fail the job (and let
 * BullMQ retry/log it), not silently no-op. */
export async function processClerkEmailDeliveryJob(data: ClerkEmailDeliveryJobData): Promise<void> {
  const provider = getEmailProvider();
  if (!provider.isConfigured()) {
    throw new Error('email_provider_not_configured');
  }
  await provider.send({
    to: data.to,
    subject: data.subject,
    htmlBody: data.htmlBody,
    textBody: data.textBody,
  });
}

export function startClerkEmailDeliveryWorker(): Worker<ClerkEmailDeliveryJobData> {
  const worker = new Worker<ClerkEmailDeliveryJobData>(
    'clerk_email_delivery',
    (job) => processClerkEmailDeliveryJob(job.data),
    { connection: getRedisConnection(), concurrency: 5 },
  );

  worker.on('failed', (job, err) => {
    console.error('[clerk-email-delivery-worker] job failed', {
      jobId: job?.id,
      clerkEmailId: job?.data?.clerkEmailId,
      templateSlug: job?.data?.templateSlug,
      attemptsMade: job?.attemptsMade,
      err: err.message,
    });
  });

  return worker;
}
