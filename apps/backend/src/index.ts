import 'dotenv/config';

import path from 'path';
import express from 'express';
import cors from 'cors';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { config } from './config';
import { loggingMiddleware } from './middleware/logging';
import { createRateLimitMiddleware } from './middleware/rate-limit';
import { healthRouter, dbStatusRouter } from './routes/health';
import { onboardingRouter } from './routes/onboarding';
import { paymentsRouter } from './routes/payments';
import { clerkWebhookRouter } from './routes/webhooks/clerk';
import { razorpayWebhookRouter } from './routes/webhooks/razorpay';
import { callbackRouter } from './routes/auth/callback';
import { statusRouter } from './routes/auth/status';
import { linkRouter } from './routes/auth/link';
import { linkConfirmRouter } from './routes/auth/link-confirm';
import { signOutRouter } from './routes/auth/sign-out';
import { trajectoryRouter } from './routes/trajectory';
import { schedulePlanSelectionsCleanup } from './workers';
import { startTrajectoryWorker } from './workers/trajectory.worker';
import { getDb, closeDb, ensureAuditTrigger } from './db';

const app = express();

const ALLOWED_ORIGINS = (config.FRONTEND_URL)
  .split(',')
  .map((o) => o.trim());

// Webhook routes must use raw body BEFORE global express.json()
// Required for HMAC/Svix signature verification
app.use('/api/webhooks/clerk', express.raw({ type: 'application/json' }), clerkWebhookRouter);
app.use('/api/webhooks/razorpay', express.raw({ type: 'application/json' }), razorpayWebhookRouter);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    callback(new Error(`CORS: origin ${origin} not allowed`));
  },
}));
app.use(express.json());

// Middleware order:
// 1. Logging — generates reqId on every request (must run first)
// 2. Health — must not be rate-limited
// 3. Rate limit — applied to all API routes
app.use(loggingMiddleware);
app.use('/health', healthRouter);
app.use('/api/db-status', dbStatusRouter);
app.use(createRateLimitMiddleware('general-auth'));
app.use('/api/onboarding', onboardingRouter);
app.use('/api/trajectory', trajectoryRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/auth/callback', callbackRouter);
app.use('/api/auth/status', statusRouter);
app.use('/api/auth/link-account/confirm', linkConfirmRouter);
app.use('/api/auth/link-account', linkRouter);
app.use('/api/auth/sign-out', signOutRouter);

let server: ReturnType<typeof app.listen>;

async function bootstrap() {
  await migrate(getDb(), {
    migrationsFolder: path.join(__dirname, 'db/migrations'),
  });
  await ensureAuditTrigger(config.DATABASE_URL);
  console.log('[lyftrr-api] migrations up to date');

  schedulePlanSelectionsCleanup(getDb());

  // Start BullMQ trajectory worker (connects to Redis, processes trajectory_jobs queue)
  try {
    startTrajectoryWorker();
    console.log('[lyftrr-api] trajectory worker started');
  } catch (err) {
    console.warn('[lyftrr-api] trajectory worker failed to start (Redis may not be running)', err);
  }

  server = app.listen(config.PORT, () => {
    console.log(`[lyftrr-api] running on port ${config.PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('[lyftrr-api] startup failed', err);
  process.exit(1);
});

export { createRateLimitMiddleware };

function shutdown(signal: string) {
  console.log(`[lyftrr-api] ${signal}, closing…`);
  server.close(async () => {
    await closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
