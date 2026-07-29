import 'dotenv/config';

import http from 'http';
import type { Worker } from 'bullmq';
import { config } from './config';
import { startTrajectoryWorker } from './workers/trajectory.worker';
import { startEscrowReleaseWorker } from './workers/escrow-release.worker';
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
