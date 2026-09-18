import { Router, Request, Response, NextFunction } from 'express';
import { and, eq, lte, desc } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import ExcelJS from 'exceljs';
import { getDb } from '../../db';
import { sessionPayments, sessions, users, profiles, lifterFundAccounts, auditLogs } from '../../db/schema';
import { requireAdminUser } from '../../lib/require-admin';
import { retryStuckPayout } from '../../services/session-payment';
import { getFundAccounts, type RazorpayXFundAccount } from '../../lib/razorpayx';
import { getEscrowReleaseQueue } from '../../workers/escrow-release.queue';

// Self-joins to resolve who's involved — sessionPayments only stores ids.
const risers = alias(users, 'stuck_payouts_risers');
const lifters = alias(users, 'stuck_payouts_lifters');

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export const adminStuckPayoutsRouter = Router();

// Shared by GET / and GET /export — session_payments whose scheduled 48h
// escrow release was due but never completed. Right now that's every
// released-eligible payment, period: RazorpayX Payouts is pending activation
// on Razorpay's side account-wide (confirmed 2026-09-17 — not a per-lifter
// fund-account gap), so releaseEscrow's createPayout call fails before a
// lifter_payouts row is ever written, regardless of whether that lifter has a
// valid fund account. See docs/... KT note if one gets written for this.
async function fetchStuckPayoutRows() {
  const db = getDb();
  return db
    .select({
      session_payment_id: sessionPayments.id,
      session_id: sessionPayments.session_id,
      lifter_id: sessionPayments.lifter_id,
      amount_paise: sessionPayments.amount_paise,
      lifter_payout_paise: sessionPayments.lifter_payout_paise,
      escrow_release_at: sessionPayments.escrow_release_at,
      session_topic: sessions.topic,
      riser_name: risers.name,
      lifter_name: lifters.name,
      lifter_email: lifters.email,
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
}

function describeFundAccount(fa: RazorpayXFundAccount): string {
  return fa.account_type === 'vpa'
    ? `UPI: ${fa.vpa?.address ?? 'unknown'}`
    : `Bank: ${fa.bank_account?.name ?? 'unknown'} · A/C ${fa.bank_account?.account_number ?? 'unknown'} · IFSC ${fa.bank_account?.ifsc ?? 'unknown'}`;
}

/**
 * A lifter's real bank/UPI details, read live from RazorPayX (never stored on
 * our side — see lifter_fund_accounts.ts's header comment) via the same
 * contact_id -> fund_accounts -> active-one-only resolution releaseEscrow
 * itself uses. Returns a one-line description for the export, or null if the
 * lifter has no usable payout method on file (surfaced as-is in the sheet,
 * not silently skipped — finance needs to know which lifters still need to
 * add one).
 *
 * Falls back to an unverified account (saved while RazorPayX Payouts/Banking
 * wasn't activated — see lifter_fund_accounts.ts) when there's no active one,
 * clearly labeled "(Unverified)" so finance can still manually process it
 * rather than being told "no payout method on file" when one was in fact
 * submitted, just never machine-verified.
 */
async function resolvePayoutMethod(lifterId: string): Promise<string | null> {
  const db = getDb();
  const [profile] = await db
    .select({ razorpayx_contact_id: profiles.razorpayx_contact_id })
    .from(profiles)
    .where(eq(profiles.user_id, lifterId))
    .limit(1);
  if (!profile?.razorpayx_contact_id) return null;

  try {
    const { items } = await getFundAccounts(profile.razorpayx_contact_id);
    const active = items.filter((fa) => fa.active);
    // Ambiguous (>1 active) is a real state releaseEscrow itself refuses to
    // pay against — surfaced here the same way, not silently picking one.
    if (active.length > 1) return 'Ambiguous: multiple active fund accounts';
    if (active.length === 1) return describeFundAccount(active[0] as RazorpayXFundAccount);

    const unverifiedRows = await db
      .select({ razorpayx_fund_account_id: lifterFundAccounts.razorpayx_fund_account_id })
      .from(lifterFundAccounts)
      .where(
        and(
          eq(lifterFundAccounts.lifter_id, lifterId),
          eq(lifterFundAccounts.is_deleted, false),
          eq(lifterFundAccounts.is_verified, false),
        ),
      );
    const unverifiedIds = new Set(unverifiedRows.map((r) => r.razorpayx_fund_account_id));
    const unverified = items.filter((fa) => unverifiedIds.has(fa.id));
    if (unverified.length === 0) return null;
    if (unverified.length > 1) return '(Unverified) Ambiguous: multiple unverified fund accounts on file';
    return `(Unverified) ${describeFundAccount(unverified[0] as RazorpayXFundAccount)}`;
  } catch (err) {
    console.error('[admin-stuck-payouts] fund account lookup failed', { lifterId, err });
    return 'Lookup failed — check RazorPayX dashboard';
  }
}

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

    const rows = await fetchStuckPayoutRows();
    res.json({ stuck_payouts: rows });
  }),
);

// GET /api/admin/stuck-payouts/export
// Manual-payout worksheet for finance, while RazorpayX Payouts is pending
// activation — every row here is money genuinely owed that the automated
// escrow release can't currently pay out. Interim only: once RazorpayX
// activates, retry-release (below) resumes paying these the normal way and
// this export becomes a point-in-time audit record, not the payout mechanism
// itself.
adminStuckPayoutsRouter.get(
  '/export',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const rows = await fetchStuckPayoutRows();

    // One RazorPayX lookup per distinct lifter, not per row — several
    // sessions can be stuck for the same lifter.
    const payoutMethodByLifter = new Map<string, string | null>();
    for (const lifterId of new Set(rows.map((r) => r.lifter_id))) {
      payoutMethodByLifter.set(lifterId, await resolvePayoutMethod(lifterId));
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Pending Lifter Payouts');
    sheet.columns = [
      { header: 'Lifter Name', key: 'lifter_name', width: 24 },
      { header: 'Lifter Email', key: 'lifter_email', width: 30 },
      { header: 'Amount Owed (INR)', key: 'amount_inr', width: 16 },
      { header: 'Payout Method', key: 'payout_method', width: 46 },
      { header: 'Session Topic', key: 'session_topic', width: 30 },
      { header: 'Riser', key: 'riser_name', width: 22 },
      { header: 'Escrow Due Since', key: 'escrow_release_at', width: 22 },
      { header: 'Session Payment ID', key: 'session_payment_id', width: 38 },
    ];
    sheet.getRow(1).font = { bold: true };

    for (const row of rows) {
      sheet.addRow({
        lifter_name: row.lifter_name,
        lifter_email: row.lifter_email,
        amount_inr: row.lifter_payout_paise / 100,
        payout_method: payoutMethodByLifter.get(row.lifter_id) ?? 'No payout method on file',
        session_topic: row.session_topic,
        riser_name: row.riser_name,
        escrow_release_at: row.escrow_release_at,
        session_payment_id: row.session_payment_id,
      });
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="lifter-payouts-${new Date().toISOString().slice(0, 10)}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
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

// ── Escrow auto-release queue — pause/resume ─────────────────────────────────
// Operational toggle over the 48h escrow-release BullMQ queue itself (separate
// from retry-release above, which fires one specific payment). Pausing only
// stops NEW jobs from being picked up — already-scheduled 48h releases sit
// safely in Redis and resume exactly where they left off (BullMQ's standard
// pause semantics; releaseEscrow is idempotent on session_payments.status, so
// nothing gets falsely marked done). It does not affect any other worker queue
// (BullMQ pauses per-queue, not per-process), and does not block this router's
// own retry-release, dispute resolution, or reversed-payout re-release, all of
// which call releaseEscrow directly rather than through this queue.
adminStuckPayoutsRouter.get(
  '/escrow-release-queue/status',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const paused = await getEscrowReleaseQueue().isPaused();
    res.json({ paused });
  }),
);

adminStuckPayoutsRouter.post(
  '/escrow-release-queue/pause',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    await getEscrowReleaseQueue().pause();

    if (admin.userId) {
      // No natural entity for a queue-wide toggle — the admin who did it is
      // logged as both actor and entity, same as other admin-self actions.
      await getDb()
        .insert(auditLogs)
        .values({
          actor_user_id: admin.userId,
          action: 'ADMIN_ACTION',
          entity_type: 'users',
          entity_id: admin.userId as `${string}-${string}-${string}-${string}-${string}`,
          metadata: { action: 'escrow_release_queue_paused' },
        });
    }

    res.json({ paused: true });
  }),
);

adminStuckPayoutsRouter.post(
  '/escrow-release-queue/resume',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    await getEscrowReleaseQueue().resume();

    if (admin.userId) {
      await getDb()
        .insert(auditLogs)
        .values({
          actor_user_id: admin.userId,
          action: 'ADMIN_ACTION',
          entity_type: 'users',
          entity_id: admin.userId as `${string}-${string}-${string}-${string}-${string}`,
          metadata: { action: 'escrow_release_queue_resumed' },
        });
    }

    res.json({ paused: false });
  }),
);
