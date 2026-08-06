import { Router, Request, Response, NextFunction } from 'express';
import { eq, desc } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '../../db';
import { sessionDisputes, sessionPayments, sessions, users } from '../../db/schema';
import { requireAdminUser } from '../../lib/require-admin';
import { resolveDispute } from '../../services/session-payment';

// Self-joins to resolve who's involved — sessionPayments only stores ids.
const risers = alias(users, 'disputes_risers');
const lifters = alias(users, 'disputes_lifters');

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export const adminDisputesRouter = Router();

// GET /api/admin/disputes
// List all disputes, filterable by status.
adminDisputesRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const db = getDb();
    const statusFilter = req.query['status'] as string | undefined;

    const rows = await db
      .select({
        id: sessionDisputes.id,
        status: sessionDisputes.status,
        reason: sessionDisputes.reason,
        description: sessionDisputes.description,
        admin_notes: sessionDisputes.admin_notes,
        resolved_at: sessionDisputes.resolved_at,
        created_at: sessionDisputes.created_at,
        session_payment_id: sessionDisputes.session_payment_id,
        amount_paise: sessionPayments.amount_paise,
        lifter_payout_paise: sessionPayments.lifter_payout_paise,
        session_id: sessionPayments.session_id,
        payment_status: sessionPayments.status,
        evidence_key: sessionDisputes.evidence_key,
        session_topic: sessions.topic,
        riser_name: risers.name,
        lifter_name: lifters.name,
      })
      .from(sessionDisputes)
      .innerJoin(sessionPayments, eq(sessionPayments.id, sessionDisputes.session_payment_id))
      .innerJoin(sessions, eq(sessions.id, sessionPayments.session_id))
      .innerJoin(risers, eq(risers.id, sessionPayments.riser_id))
      .innerJoin(lifters, eq(lifters.id, sessionPayments.lifter_id))
      .orderBy(desc(sessionDisputes.created_at));

    const filtered = (statusFilter ? rows.filter((r) => r.status === statusFilter) : rows).map(
      ({ evidence_key, ...rest }) => ({ ...rest, has_evidence: Boolean(evidence_key) }),
    );

    res.json({ disputes: filtered });
  }),
);

// PATCH /api/admin/disputes/:id/resolve
// Resolve a dispute: release payment to lifter, or refund to riser.
adminDisputesRouter.patch(
  '/:id/resolve',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const { resolution, admin_notes } = req.body as {
      resolution?: 'release' | 'refund';
      admin_notes?: string;
    };

    if (!resolution || !['release', 'refund'].includes(resolution)) {
      res.status(400).json({ error: 'resolution must be "release" or "refund"' });
      return;
    }

    if (!admin.userId) {
      res.status(403).json({ error: 'admin user not found in db' });
      return;
    }

    try {
      await resolveDispute(req.params['id'] as string, admin.userId, resolution, admin_notes);
      res.json({ ok: true, resolution });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'unknown';
      if (msg === 'dispute_not_found') {
        res.status(404).json({ error: msg });
      } else if (msg === 'dispute_already_resolved') {
        res.status(409).json({ error: msg });
      } else {
        throw err;
      }
    }
  }),
);
