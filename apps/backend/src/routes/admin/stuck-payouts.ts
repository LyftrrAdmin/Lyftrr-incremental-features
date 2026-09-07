import { Router, Request, Response, NextFunction } from 'express';
import { and, eq, lte, desc } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '../../db';
import { sessionPayments, sessions, users } from '../../db/schema';
import { requireAdminUser } from '../../lib/require-admin';
import { retryStuckPayout } from '../../services/session-payment';

// Self-joins to resolve who's involved — sessionPayments only stores ids.
const risers = alias(users, 'stuck_payouts_risers');
const lifters = alias(users, 'stuck_payouts_lifters');

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export const adminStuckPayoutsRouter = Router();

// GET /api/admin/stuck-payouts
// Lists session_payments whose scheduled 48h escrow release was due but never
// completed — the accept-time fund-account guard was removed (a lifter can
// accept a session before adding a payout method), so releaseEscrow's
// existing defensive notify-and-give-up path is now the normal outcome for a
// lifter who still hasn't added one by the time their escrow window ends.
adminStuckPayoutsRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const db = getDb();
    const rows = await db
      .select({
        session_payment_id: sessionPayments.id,
        session_id: sessionPayments.session_id,
        amount_paise: sessionPayments.amount_paise,
        lifter_payout_paise: sessionPayments.lifter_payout_paise,
        escrow_release_at: sessionPayments.escrow_release_at,
        session_topic: sessions.topic,
        riser_name: risers.name,
        lifter_name: lifters.name,
      })
      .from(sessionPayments)
      .innerJoin(sessions, eq(sessions.id, sessionPayments.session_id))
      .innerJoin(risers, eq(risers.id, sessionPayments.riser_id))
      .innerJoin(lifters, eq(lifters.id, sessionPayments.lifter_id))
      .where(
        and(
          eq(sessionPayments.status, 'in_escrow'),
          lte(sessionPayments.escrow_release_at, new Date()),
        ),
      )
      .orderBy(desc(sessionPayments.escrow_release_at));

    res.json({ stuck_payouts: rows });
  }),
);

// POST /api/admin/stuck-payouts/:id/retry-release
// Manually re-fires releaseEscrow for one payment — safe to call any time,
// releaseEscrow's own guard is idempotent (only acts while status is still
// payable). Audit-logged only on success (see retryStuckPayout).
adminStuckPayoutsRouter.post(
  '/:id/retry-release',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    if (!admin.userId) {
      res.status(403).json({ error: 'admin user not found in db' });
      return;
    }

    try {
      await retryStuckPayout(req.params['id'] as string, admin.userId);
      res.json({ ok: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'unknown';
      if (msg === 'session_payment_not_found') {
        res.status(404).json({ error: msg });
      } else if (msg === 'payment_not_stuck') {
        res.status(409).json({ error: msg });
      } else {
        throw err;
      }
    }
  }),
);
