import { Worker } from 'bullmq';
import { getEmailProvider } from '../lib/email';
import { isEmailEventEnabled } from '../lib/email/event-registry';
import { getRedisConnection } from './redis-connection';
import type { TransactionalEmailJobData } from './transactional-email.queue';

/** Core job logic, extracted so it's unit-testable directly (mirrors
 * notification-dispatch.worker.ts's convention). Throws on failure — unlike
 * notification-dispatch's best-effort email channel, delivery IS the point of
 * this job, so an unconfigured/failing provider must fail the job (and let
 * BullMQ retry/log it), not silently no-op. A deliberate ops-off via the event
 * registry is different: that's an intentional skip, not a failure, so it
 * resolves normally instead of throwing. */
export async function processTransactionalEmailJob(data: TransactionalEmailJobData): Promise<void> {
  if (!isEmailEventEnabled(data.eventKey)) {
    console.log('[transactional-email-worker] skipped — event disabled in registry', {
      eventKey: data.eventKey,
      sourceId: data.sourceId,
    });
    return;
  }

  const provider = getEmailProvider();
  if (!provider.isConfigured()) {
    throw new Error('email_provider_not_configured');
  }
  await provider.send({
    to: data.to,
    subject: data.subject,
    htmlBody: data.htmlBody,
    textBody: data.textBody,
    attachments: data.attachments,
  });
}

export function startTransactionalEmailWorker(): Worker<TransactionalEmailJobData> {
  const worker = new Worker<TransactionalEmailJobData>(
    'transactional_email',
    (job) => processTransactionalEmailJob(job.data),
    { connection: getRedisConnection(), concurrency: 5 },
  );

  worker.on('failed', (job, err) => {
    console.error('[transactional-email-worker] job failed', {
      jobId: job?.id,
      sourceId: job?.data?.sourceId,
      eventKey: job?.data?.eventKey,
      attemptsMade: job?.attemptsMade,
      err: err.message,
    });
  });

  return worker;
}
