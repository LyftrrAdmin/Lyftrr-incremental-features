import 'dotenv/config';

import path from 'path';
import express from 'express';
import cors from 'cors';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { config } from './config';
import { SESSION_REFRESH_HEADER } from '@lyftrr/constants';
import { loggingMiddleware } from './middleware/logging';
import { createRateLimitMiddleware } from './middleware/rate-limit';
import { healthRouter, dbStatusRouter } from './routes/health';
import { onboardingRouter } from './routes/onboarding';
import { paymentsRouter } from './routes/payments';
import { adminPlansRouter } from './routes/admin/plans';
import { adminSkillsRouter } from './routes/admin/skills';
import { adminModelLabRouter } from './routes/admin/model-lab';
import { adminLiftersRouter } from './routes/admin/lifters';
import { adminUsersRouter } from './routes/admin/users';
import { adminAdminsRouter } from './routes/admin/admins';
import { adminMetricsRouter } from './routes/admin/metrics';
import { adminTaxonomyRouter } from './routes/admin/taxonomy';
import { adminOfferingsRouter } from './routes/admin/offerings';
import { clerkWebhookRouter } from './routes/webhooks/clerk';
import { razorpayWebhookRouter } from './routes/webhooks/razorpay';
import { hmsWebhookRouter } from './routes/webhooks/hms';
import { razorpayx_webhookRouter } from './routes/webhooks/razorpayx';
import { revenuecatWebhookRouter } from './routes/webhooks/revenuecat';
import { sessionsRouter } from './routes/sessions';
import { lifterRouter } from './routes/lifter';
import { adminDisputesRouter } from './routes/admin/disputes';
import { adminStuckPayoutsRouter } from './routes/admin/stuck-payouts';
import { adminSessionPaymentsRouter } from './routes/admin/session-payments';
import { adminSupportTicketsRouter } from './routes/admin/support-tickets';
import { adminReferralRewardTiersRouter } from './routes/admin/referral-reward-tiers';
import { adminReferralsRouter } from './routes/admin/referrals';
import { adminReputationConfigRouter } from './routes/admin/reputation-config';
import { startEscrowReleaseWorker } from './workers/escrow-release.worker';
import { getEscrowReleaseQueue } from './workers/escrow-release.queue';
import { startSubscriptionActivationWorker } from './workers/subscription-activation.worker';
import { getSubscriptionActivationQueue } from './workers/subscription-activation.queue';
import { getSkillPromotionsQueue } from './workers/skill-promotions.queue';
import { startSessionReliabilityWorker } from './workers/session-reliability.worker';
import { getSessionReliabilityQueue, scheduleSessionReliabilitySweep } from './workers/session-reliability.queue';
import { startSessionResponseExpiryWorker } from './workers/session-response-expiry.worker';
import { getSessionResponseExpiryQueue, scheduleSessionResponseExpirySweep } from './workers/session-response-expiry.queue';
import { startSubscriptionExpiryWorker } from './workers/subscription-expiry.worker';
import { getSubscriptionExpiryQueue, scheduleSubscriptionExpirySweep } from './workers/subscription-expiry.queue';
import { startLifterMatchCacheWorker } from './workers/lifter-match-cache.worker';
import { getLifterMatchCacheQueue } from './workers/lifter-match-cache.queue';
import { startRoleResolutionWorker } from './workers/role-resolution.worker';
import { getRoleResolutionQueue } from './workers/role-resolution.queue';
import { startBaselineAnchorWorker } from './workers/baseline-anchor.worker';
import { startMediaScanWorker } from './workers/media-scan.worker';
import { startScheduledPostPublishWorker } from './workers/scheduled-post-publish.worker';
import { scheduleScheduledPostSweep } from './workers/scheduled-post-publish.queue';
import { startShareAttributionWorker } from './workers/share-attribution.worker';
import { startContentModerationWorker } from './workers/content-moderation.worker';
import { getBaselineAnchorQueue } from './workers/baseline-anchor.queue';
import { startNotificationDispatchWorker } from './workers/notification-dispatch.worker';
import { startTransactionalEmailWorker } from './workers/transactional-email.worker';
import { startSessionReminderWorker } from './workers/session-reminder.worker';
import { getNotificationDispatchQueue } from './workers/notification-dispatch.queue';
import { startPeerMatchCacheWorker } from './workers/peer-match-cache.worker';
import { gamificationRouter } from './routes/gamification';
import { feedRouter } from './routes/feed';
import { postsRouter } from './routes/posts';
import { commentsRouter } from './routes/comments';
import { bookmarksRouter } from './routes/bookmarks';
import { mediaRouter } from './routes/media';
import { articlesRouter } from './routes/articles';
import { adminContentReportsRouter } from './routes/admin/content-reports';
import { adminFeedModerationRouter } from './routes/admin/feed-moderation';
import { adminWebinarsRouter } from './routes/admin/webinars';
import { webinarsRouter } from './routes/webinars';
import { startWebinarSweepWorker } from './workers/webinar-sweep.worker';
import { scheduleWebinarSweep } from './workers/webinar-sweep.queue';
import { getPeerMatchCacheQueue } from './workers/peer-match-cache.queue';
import { callbackRouter } from './routes/auth/callback';
import { linkedinConnectRouter } from './routes/auth/linkedin-connect';
import { statusRouter } from './routes/auth/status';
import { linkRouter } from './routes/auth/link';
import { linkConfirmRouter } from './routes/auth/link-confirm';
import { signOutRouter } from './routes/auth/sign-out';
import { otpRouter } from './routes/auth/otp';
import { usersRouter } from './routes/users';
import { supportTicketsRouter } from './routes/support-tickets';
import { referralsRouter } from './routes/referrals';
import { trajectoryRouter } from './routes/trajectory';
import { notificationsRouter } from './routes/notifications';
import { peerConnectRouter } from './routes/peer-connect';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { schedulePlanSelectionsCleanup } from './workers';
import { getTrajectoryQueue } from './workers/trajectory.queue';
import { startTrajectoryWorker } from './workers/trajectory.worker';
import { skillsRouter } from './routes/skills';
import { dashboardRouter } from './routes/dashboard';
import { connectRouter } from './routes/connect';
import { liftersRouter } from './routes/lifters';
import { baselineRouter } from './routes/baseline-router';
import { getDb, closeDb, ensureAuditTrigger, ensureLifterMatchIndexTriggers } from './db';
import { runPostMigrationBootstrap } from './db/bootstrap';
import { closeRedisClient, getRedisClient } from './lib/redis';
import { warmRedisCatalog } from './services/skills-catalog.service';
import { initResumeSkillLookup } from './services/resume-parser.service';

// Safety net: Node >=15 terminates the process on an unhandled promise
// rejection. A stray rejection (e.g. a fire-and-forget Redis/DB call that
// fails) should be logged loudly, not take the whole API down. We log and keep
// serving — the underlying cause should still be fixed when one shows up.
// (uncaughtException is intentionally NOT swallowed: continuing after a true
// uncaught exception risks an undefined process state.)
process.on('unhandledRejection', (reason) => {
  console.error('[lyftrr-api] unhandledRejection (server kept alive):', reason);
});

const app = express();

// Behind Caddy today and the GCP load balancer in prod — without this, req.ip is
// the proxy's address and rate limiting collapses onto a single key.
if (config.TRUST_PROXY) {
  app.set('trust proxy', config.TRUST_PROXY_HOPS);
}

const ALLOWED_ORIGINS = config.FRONTEND_URL.split(',').map((o) => o.trim());

app.use(
  '/api/webhooks/clerk',
  express.raw({ type: 'application/json' }),
  clerkWebhookRouter,
);
app.use(
  '/api/webhooks/razorpay',
  express.raw({ type: 'application/json' }),
  razorpayWebhookRouter,
);
app.use(
  '/api/webhooks/razorpayx',
  express.raw({ type: 'application/json' }),
  razorpayx_webhookRouter,
);
app.use(
  '/api/webhooks/revenuecat',
  express.raw({ type: 'application/json' }),
  revenuecatWebhookRouter,
);
app.use(
  '/api/webhooks/100ms',
  express.raw({ type: 'application/json' }),
  hmsWebhookRouter,
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
      callback(new Error(`CORS: origin ${origin} not allowed`));
    },
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-clerk-user-id',
      'x-correlation-id',
      'x-request-id',
      'x-lyftrr-test-user-id',
    ],
    // Browsers only expose a small default allowlist of RESPONSE headers to JS on a
    // cross-origin request — anything custom (like the session-refresh signal) needs
    // to be listed here explicitly, or authedFetch's response.headers.get() sees nothing.
    // Retry-After: the Feed UI shows "try again in N seconds" on 429s and can only read it if exposed.
    exposedHeaders: [SESSION_REFRESH_HEADER, 'Retry-After'],
  }),
);
app.use(express.json());

app.use(loggingMiddleware);
app.use('/health', healthRouter);
app.use('/api/db-status', dbStatusRouter);
app.use(createRateLimitMiddleware('general-auth'));
app.use('/api/onboarding', onboardingRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/admin/plans', adminPlansRouter);
app.use('/api/admin/skills', adminSkillsRouter);
app.use('/api/admin/model-lab', adminModelLabRouter);
app.use('/api/admin/lifters', adminLiftersRouter);
app.use('/api/admin/users', adminUsersRouter);
app.use('/api/admin/admins', adminAdminsRouter);
app.use('/api/admin/metrics', adminMetricsRouter);
app.use('/api/admin/taxonomy', adminTaxonomyRouter);
app.use('/api/admin/offerings', adminOfferingsRouter);
app.use('/api/auth/callback', callbackRouter);
app.use('/api/auth/linkedin-connect', linkedinConnectRouter);
app.use('/api/auth/status', statusRouter);
app.use('/api/auth/link-account/confirm', linkConfirmRouter);
app.use('/api/auth/link-account', linkRouter);
app.use('/api/auth/sign-out', signOutRouter);
app.use('/api/auth', otpRouter);
app.use('/api/users', usersRouter);
app.use('/api/trajectory', trajectoryRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/peer-connect', peerConnectRouter);
app.use('/api/skills', skillsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/connect', connectRouter);
app.use('/api/lifters', liftersRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/baseline', baselineRouter);
app.use('/api/lifter', lifterRouter);
app.use('/api/admin/disputes', adminDisputesRouter);
app.use('/api/admin/stuck-payouts', adminStuckPayoutsRouter);
app.use('/api/admin/session-payments', adminSessionPaymentsRouter);
app.use('/api/admin/support-tickets', adminSupportTicketsRouter);
app.use('/api/support-tickets', supportTicketsRouter);
app.use('/api/admin/referral-reward-tiers', adminReferralRewardTiersRouter);
app.use('/api/admin/referrals', adminReferralsRouter);
app.use('/api/referrals', referralsRouter);
app.use('/api/admin/reputation-config', adminReputationConfigRouter);
app.use('/api/gamification', gamificationRouter);
app.use('/api/feed', feedRouter);
app.use('/api/posts', postsRouter);
app.use('/api/comments', commentsRouter);
app.use('/api/bookmarks', bookmarksRouter);
app.use('/api/media', mediaRouter);
app.use('/api/articles', articlesRouter);
app.use('/api/admin/reports', adminContentReportsRouter);
app.use('/api/admin/feed', adminFeedModerationRouter);
app.use('/api/admin/webinars', adminWebinarsRouter);
app.use('/api/webinars', webinarsRouter);

// Catch-all for async route errors that call next(err) or bubble up unhandled.
// Must be defined with 4 args so Express recognises it as an error handler.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error('[lyftrr-api] unhandled route error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'internal_server_error' });
    }
  },
);

let server: ReturnType<typeof app.listen>;

async function bootstrap() {
  if (config.RUN_MIGRATIONS_ON_BOOT) {
    await migrate(getDb(), {
      migrationsFolder: path.join(__dirname, 'db/migrations'),
    });
    await ensureAuditTrigger(config.DATABASE_URL);
    await ensureLifterMatchIndexTriggers(config.DATABASE_URL);
    await runPostMigrationBootstrap(getDb());
    console.log('[lyftrr-api] migrations up to date');
  } else {
    // Prod: migrations run as a dedicated job (dist/migrate.js) before deploy —
    // concurrent boot-time migrator runs race under Cloud Run autoscaling.
    console.log('[lyftrr-api] RUN_MIGRATIONS_ON_BOOT=false — skipping migrations');
  }

  if (process.env['SKILLS_CATALOG_WARM_ON_BOOT'] !== 'false') {
    try {
      const { version, count, catalog } = await warmRedisCatalog(
        getDb(),
        getRedisClient(),
      );
      initResumeSkillLookup(catalog);
      console.log(
        `[lyftrr-api] skills catalog warmed v${version} (${count} skills)`,
      );
    } catch (err) {
      console.warn(
        '[lyftrr-api] skills catalog warm failed — run seed-skills.ts after migrate',
        err,
      );
    }
  }

  if (config.SCHEDULE_CLEANUP_ON_BOOT) {
    schedulePlanSelectionsCleanup(getDb());
  }

  if (config.WORKERS_ENABLED) {
    try {
      startTrajectoryWorker();
      console.log('[lyftrr-api] trajectory worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] trajectory worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startEscrowReleaseWorker();
      console.log('[lyftrr-api] escrow release worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] escrow release worker failed to start (Redis may not be running)',
        err,
      );
    }
    try {
      startSubscriptionActivationWorker();
      console.log('[lyftrr-api] subscription activation worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] subscription activation worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startSessionReliabilityWorker();
      void scheduleSessionReliabilitySweep();
      console.log('[lyftrr-api] session reliability worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] session reliability worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startSessionResponseExpiryWorker();
      void scheduleSessionResponseExpirySweep();
      console.log('[lyftrr-api] session response-expiry worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] session response-expiry worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startSubscriptionExpiryWorker();
      void scheduleSubscriptionExpirySweep();
      console.log('[lyftrr-api] subscription expiry worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] subscription expiry worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startNotificationDispatchWorker();
      console.log('[lyftrr-api] notification dispatch worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] notification dispatch worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startTransactionalEmailWorker();
      console.log('[lyftrr-api] transactional email worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] transactional email worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startSessionReminderWorker();
      console.log('[lyftrr-api] session reminder worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] session reminder worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startPeerMatchCacheWorker();
      console.log('[lyftrr-api] peer match cache worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] peer match cache worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startLifterMatchCacheWorker();
      console.log('[lyftrr-api] lifter match cache worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] lifter match cache worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startMediaScanWorker();
      startScheduledPostPublishWorker();
      void scheduleScheduledPostSweep();
      startShareAttributionWorker();
      startContentModerationWorker();
      startWebinarSweepWorker();
      void scheduleWebinarSweep();
      console.log('[lyftrr-api] feed workers started');
    } catch (err) {
      console.warn('[lyftrr-api] feed workers failed to start (Redis may not be running)', err);
    }

    try {
      startRoleResolutionWorker();
      console.log('[lyftrr-api] role resolution worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] role resolution worker failed to start (Redis may not be running)',
        err,
      );
    }

    try {
      startBaselineAnchorWorker();
      console.log('[lyftrr-api] baseline anchor worker started');
    } catch (err) {
      console.warn(
        '[lyftrr-api] baseline anchor worker failed to start (Redis may not be running)',
        err,
      );
    }
  } else {
    // Prod: workers run in the dedicated lyftrr-worker service (dist/worker-main.js).
    console.log('[lyftrr-api] WORKERS_ENABLED=false — workers run externally');
  }

  try {
    const bullBoardAdapter = new ExpressAdapter();
    bullBoardAdapter.setBasePath('/admin/queues');
    createBullBoard({
      queues: [
        new BullMQAdapter(getTrajectoryQueue()),
        new BullMQAdapter(getEscrowReleaseQueue()),
        new BullMQAdapter(getSkillPromotionsQueue()),
        new BullMQAdapter(getSubscriptionActivationQueue()),
        new BullMQAdapter(getSessionReliabilityQueue()),
        new BullMQAdapter(getSessionResponseExpiryQueue()),
        new BullMQAdapter(getSubscriptionExpiryQueue()),
        new BullMQAdapter(getLifterMatchCacheQueue()),
        new BullMQAdapter(getRoleResolutionQueue()),
        new BullMQAdapter(getBaselineAnchorQueue()),
        new BullMQAdapter(getNotificationDispatchQueue()),
        new BullMQAdapter(getPeerMatchCacheQueue()),
      ],
      serverAdapter: bullBoardAdapter,
    });
    const boardUser = process.env['BULL_BOARD_USER'] ?? 'admin';
    const boardPassword = process.env['BULL_BOARD_PASSWORD'];
    app.use(
      '/admin/queues',
      (req, res, next) => {
        if (!boardPassword) {
          next();
          return;
        }
        const auth = req.headers['authorization'];
        if (auth?.startsWith('Basic ')) {
          const [u, p] = Buffer.from(auth.slice(6), 'base64')
            .toString()
            .split(':');
          if (u === boardUser && p === boardPassword) {
            next();
            return;
          }
        }
        res
          .set('WWW-Authenticate', 'Basic realm="bull-board"')
          .status(401)
          .end();
      },
      bullBoardAdapter.getRouter(),
    );
    console.log('[lyftrr-api] bull board available at /admin/queues');
  } catch (err) {
    console.warn('[lyftrr-api] bull board failed to start', err);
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
    await closeRedisClient();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Prevent unhandled async rejections from crashing the process.
// Routes should call next(err) — this is the last-resort safety net.
process.on('unhandledRejection', (reason) => {
  console.error(
    '[lyftrr-api] unhandledRejection (request will hang — fix with next(err)):',
    reason,
  );
});
