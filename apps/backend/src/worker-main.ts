import 'dotenv/config';

import http from 'http';
import type { Worker } from 'bullmq';
import { config } from './config';
import { startTrajectoryWorker } from './workers/trajectory.worker';
import { startEscrowReleaseWorker } from './workers/escrow-release.worker';
import { startSubscriptionActivationWorker } from './workers/subscription-activation.worker';
import { startSessionReliabilityWorker } from './workers/session-reliability.worker';
import { scheduleSessionReliabilitySweep } from './workers/session-reliability.queue';
import { startLifterMatchCacheWorker } from './workers/lifter-match-cache.worker';
import { startSessionResponseExpiryWorker } from './workers/session-response-expiry.worker';
import { scheduleSessionResponseExpirySweep } from './workers/session-response-expiry.queue';
import { startSubscriptionExpiryWorker } from './workers/subscription-expiry.worker';
import { scheduleSubscriptionExpirySweep } from './workers/subscription-expiry.queue';
import { startNotificationDispatchWorker } from './workers/notification-dispatch.worker';
import { startTransactionalEmailWorker } from './workers/transactional-email.worker';
import { startSessionReminderWorker } from './workers/session-reminder.worker';
import { startPeerMatchCacheWorker } from './workers/peer-match-cache.worker';
import { startRoleResolutionWorker } from './workers/role-resolution.worker';
import { startBaselineAnchorWorker } from './workers/baseline-anchor.worker';
import { startMediaScanWorker } from './workers/media-scan.worker';
import { startScheduledPostPublishWorker } from './workers/scheduled-post-publish.worker';
import { scheduleScheduledPostSweep } from './workers/scheduled-post-publish.queue';
import { startWebinarSweepWorker } from './workers/webinar-sweep.worker';
import { scheduleWebinarSweep } from './workers/webinar-sweep.queue';
import { startShareAttributionWorker } from './workers/share-attribution.worker';
import { startContentModerationWorker } from './workers/content-moderation.worker';
import { closeDb } from './db';
import { closeRedisClient } from './lib/redis';

// Dedicated worker entrypoint (Cloud Run service `lyftrr-worker`): runs the BullMQ
// consumers without the Express API. Cloud Run requires a listening port even for
// instance-billed services, so a bare /health responder is exposed on PORT.
// Locally/VPS this file is unused — the API starts workers in-process
// (WORKERS_ENABLED=true, the default).

process.on('unhandledRejection', (reason) => {
  console.error('[lyftrr-worker] unhandledRejection (process kept alive):', reason);
});

const workers: Worker[] = [];

function main() {
  workers.push(startTrajectoryWorker());
  console.log('[lyftrr-worker] trajectory worker started');

  workers.push(startEscrowReleaseWorker() as Worker);
  console.log('[lyftrr-worker] escrow release worker started');

  workers.push(startSubscriptionActivationWorker() as Worker);
  console.log('[lyftrr-worker] subscription activation worker started');

  workers.push(startSessionReliabilityWorker());
  // Repeatable-sweep registration is idempotent; the worker service owns it in prod.
  void scheduleSessionReliabilitySweep();
  console.log('[lyftrr-worker] session reliability worker started');

  workers.push(startLifterMatchCacheWorker() as Worker);
  console.log('[lyftrr-worker] lifter match cache worker started');

  workers.push(startSessionResponseExpiryWorker());
  void scheduleSessionResponseExpirySweep();
  console.log('[lyftrr-worker] session response-expiry worker started');

  workers.push(startSubscriptionExpiryWorker());
  void scheduleSubscriptionExpirySweep();
  console.log('[lyftrr-worker] subscription expiry worker started');

  workers.push(startNotificationDispatchWorker() as Worker);
  console.log('[lyftrr-worker] notification dispatch worker started');

  workers.push(startTransactionalEmailWorker() as Worker);
  console.log('[lyftrr-worker] transactional email worker started');

  workers.push(startSessionReminderWorker() as Worker);
  console.log('[lyftrr-worker] session reminder worker started');

  workers.push(startPeerMatchCacheWorker() as Worker);
  console.log('[lyftrr-worker] peer match cache worker started');

  workers.push(startRoleResolutionWorker() as Worker);
  console.log('[lyftrr-worker] role resolution worker started');

  workers.push(startBaselineAnchorWorker() as Worker);
  console.log('[lyftrr-worker] baseline anchor worker started');

  workers.push(startMediaScanWorker() as Worker);
  workers.push(startScheduledPostPublishWorker() as Worker);
  // Repeatable safety sweep: the database is the source of truth for scheduled posts (Redis Basic is not persistent).
  void scheduleScheduledPostSweep();
  workers.push(startShareAttributionWorker() as Worker);
  workers.push(startContentModerationWorker() as Worker);
  workers.push(startWebinarSweepWorker() as Worker);
  void scheduleWebinarSweep();
  console.log('[lyftrr-worker] feed workers started');

  const server = http.createServer((req, res) => {
    if (req.url === '/health' || req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', workers: workers.length }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(config.PORT, () => {
    console.log(`[lyftrr-worker] health listener on port ${config.PORT}`);
  });

  async function shutdown(signal: string) {
    console.log(`[lyftrr-worker] ${signal} — draining workers…`);
    server.close();
    // worker.close() waits for in-flight jobs to finish before resolving, so a
    // deploy rollover never kills an escrow payout or trajectory job mid-run.
    await Promise.allSettled(workers.map((w) => w.close()));
    await closeDb();
    await closeRedisClient();
    console.log('[lyftrr-worker] drained, exiting');
    process.exit(0);
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main();
