import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { and, count, desc, eq, gte, lte, or, ilike, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import ExcelJS from 'exceljs';
import { getDb } from '../../db';
import { sessionPayments, sessions, users, lifterPayouts, profiles } from '../../db/schema';
import { requireAdminUser } from '../../lib/require-admin';
import { markManualPayout } from '../../services/session-payment';

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export const adminSessionPaymentsRouter = Router();

const risers = alias(users, 'reconciliation_risers');
const lifters = alias(users, 'reconciliation_lifters');

const listQuerySchema = z.object({
  status:    z.enum(['created', 'paid', 'in_escrow', 'released', 'disputed', 'refunded', 'payout_reversed']).optional(),
  from:      z.coerce.date().optional(),
  to:        z.coerce.date().optional(),
  search:    z.string().max(200).optional(),
  page:      z.coerce.number().int().min(1).default(1),
  limit:     z.coerce.number().int().min(1).max(200).default(50),
});

type ListQuery = z.infer<typeof listQuerySchema>;

/**
 * The full money picture for one session payment — gross amount, Lyftrr's
 * platform fee + GST on it, the Lifter's payout, and (if a payout attempt
 * exists) its channel/status/reference. LEFT JOIN on lifter_payouts because a
 * payment still 'in_escrow' or paused (DRIFT-071) has no row there yet — that
 * absence itself is the "pending outbound" signal, not something to filter out.
 */
function buildWhere(q: ListQuery): SQL | undefined {
  const statusWhere = q.status ? eq(sessionPayments.status, q.status) : undefined;
  const fromWhere = q.from ? gte(sessionPayments.created_at, q.from) : undefined;
  const toWhere = q.to ? lte(sessionPayments.created_at, q.to) : undefined;
  const searchWhere = q.search
    ? or(
        ilike(risers.name, `%${q.search}%`),
        ilike(risers.email, `%${q.search}%`),
        ilike(lifters.name, `%${q.search}%`),
        ilike(lifters.email, `%${q.search}%`),
      )
    : undefined;
  return and(statusWhere, fromWhere, toWhere, searchWhere);
}

const RECONCILIATION_COLUMNS = {
  session_payment_id:     sessionPayments.id,
  session_id:              sessionPayments.session_id,
  status:                  sessionPayments.status,
  amount_paise:            sessionPayments.amount_paise,
  platform_fee_paise:      sessionPayments.platform_fee_paise,
  platform_fee_gst_paise:  sessionPayments.platform_fee_gst_paise,
  lifter_payout_paise:     sessionPayments.lifter_payout_paise,
  escrow_release_at:       sessionPayments.escrow_release_at,
  created_at:              sessionPayments.created_at,
  session_topic:           sessions.topic,
  riser_id:                risers.id,
  riser_name:              risers.name,
  riser_email:             risers.email,
  lifter_id:               lifters.id,
  lifter_name:             lifters.name,
  lifter_email:            lifters.email,
  payout_status:           lifterPayouts.status,
  payout_mode:             lifterPayouts.mode,
  payout_utr:              lifterPayouts.utr,
  payout_failure_reason:   lifterPayouts.failure_reason,
  razorpayx_payout_id:     lifterPayouts.razorpayx_payout_id,
  // Opaque RazorpayX reference (not bank/UPI details) so finance can find the
  // Lifter's payout method in RazorpayX's own dashboard.
  razorpayx_contact_id:    profiles.razorpayx_contact_id,
} as const;

async function fetchReconciliationRows(q: ListQuery) {
  const db = getDb();
  const where = buildWhere(q);
  const offset = (q.page - 1) * q.limit;

  const baseQuery = () =>
    db
      .select(RECONCILIATION_COLUMNS)
      .from(sessionPayments)
      .innerJoin(sessions, eq(sessions.id, sessionPayments.session_id))
      .innerJoin(risers, eq(risers.id, sessionPayments.riser_id))
      .innerJoin(lifters, eq(lifters.id, sessionPayments.lifter_id))
      .leftJoin(lifterPayouts, eq(lifterPayouts.session_payment_id, sessionPayments.id))
      .leftJoin(profiles, eq(profiles.user_id, sessionPayments.lifter_id))
      .where(where);

  const [countResult, rows] = await Promise.all([
    db
      .select({ total: count() })
      .from(sessionPayments)
      .innerJoin(risers, eq(risers.id, sessionPayments.riser_id))
      .innerJoin(lifters, eq(lifters.id, sessionPayments.lifter_id))
      .where(where),
    baseQuery().orderBy(desc(sessionPayments.created_at)).limit(q.limit).offset(offset),
  ]);

  return { rows, total: countResult[0]?.total ?? 0 };
}

// GET /api/admin/session-payments — full reconciliation list, paginated + filterable.
adminSessionPaymentsRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const queryParse = listQuerySchema.safeParse(req.query);
    if (!queryParse.success) {
      res.status(400).json({ error: 'invalid_query', issues: queryParse.error.issues });
      return;
    }

    const { rows, total } = await fetchReconciliationRows(queryParse.data);
    res.json({
      session_payments: rows,
      page: queryParse.data.page,
      limit: queryParse.data.limit,
      total,
    });
  }),
);

/**
 * Builds the reconciliation workbook for a filter: every matching row (not the
 * page on screen), with the filters applied written into row 1 so a filtered
 * export can never be mistaken for the full ledger. Shared by the export route
 * and scripts/export-payout-reconciliation.ts so the file they produce is the
 * same one.
 */
export async function buildReconciliationExport(
  filters: Omit<ListQuery, 'page' | 'limit'>,
): Promise<{ workbook: ExcelJS.Workbook; filenameSuffix: 'filtered' | 'full'; rowCount: number }> {
  // Export ignores page/limit — it always fetches every row matching the
  // filters. limit stays capped at listQuerySchema's max (200) per underlying
  // query; this loops pages internally so a filter matching >200 rows still
  // exports in full.
  const EXPORT_PAGE_SIZE = 200;
  const q: ListQuery = { ...filters, page: 1, limit: EXPORT_PAGE_SIZE };

  const rows: Awaited<ReturnType<typeof fetchReconciliationRows>>['rows'] = [];
  for (let page = 1; ; page++) {
    const result = await fetchReconciliationRows({ ...q, page });
    rows.push(...result.rows);
    if (result.rows.length < EXPORT_PAGE_SIZE) break;
  }

  const filterParts: string[] = [];
  if (q.status) filterParts.push(`status=${q.status}`);
  if (q.from) filterParts.push(`from=${q.from.toISOString().slice(0, 10)}`);
  if (q.to) filterParts.push(`to=${q.to.toISOString().slice(0, 10)}`);
  if (q.search) filterParts.push(`search="${q.search}"`);
  const filterLabel = filterParts.length > 0 ? filterParts.join(', ') : 'none — full table';

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Session Payment Reconciliation');

  sheet.mergeCells('A1:N1');
  sheet.getCell('A1').value = `Filters applied: ${filterLabel} — this is NOT the full table unless "none" is shown above.`;
  sheet.getCell('A1').font = { italic: true, color: { argb: 'FF9A5B00' } };
  sheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF3CD' } };

  sheet.getRow(2).values = [
    'Session Payment ID', 'Session Topic', 'Riser Name', 'Riser Email', 'Lifter Name', 'Lifter Email',
    'Gross Amount (INR)', 'Platform Fee (INR)', 'Platform Fee GST (INR)', 'Lifter Payout (INR)',
    'Session Status', 'Payout Status', 'Payout Channel', 'Payout Reference (UTR)', 'Escrow Due', 'Created At',
    'RazorpayX Contact ID',
  ];
  sheet.getRow(2).font = { bold: true };
  sheet.columns = [
    { key: 'session_payment_id', width: 38 },
    { key: 'session_topic', width: 28 },
    { key: 'riser_name', width: 22 },
    { key: 'riser_email', width: 28 },
    { key: 'lifter_name', width: 22 },
    { key: 'lifter_email', width: 28 },
    { key: 'gross', width: 16 },
    { key: 'fee', width: 16 },
    { key: 'gst', width: 18 },
    { key: 'payout', width: 16 },
    { key: 'session_status', width: 16 },
    { key: 'payout_status', width: 16 },
    { key: 'payout_channel', width: 14 },
    { key: 'utr', width: 24 },
    { key: 'escrow_due', width: 20 },
    { key: 'created_at', width: 20 },
    { key: 'razorpayx_contact_id', width: 26 },
  ];

  for (const row of rows) {
    const pendingOutbound = row.status !== 'released' && row.status !== 'refunded';
    sheet.addRow([
      row.session_payment_id,
      row.session_topic,
      row.riser_name,
      row.riser_email,
      row.lifter_name,
      row.lifter_email,
      row.amount_paise / 100,
      row.platform_fee_paise / 100,
      row.platform_fee_gst_paise != null ? row.platform_fee_gst_paise / 100 : '',
      row.lifter_payout_paise / 100,
      row.status,
      row.payout_status ?? (pendingOutbound ? 'PENDING OUTBOUND' : ''),
      row.payout_mode ?? '',
      row.payout_utr ?? '',
      row.escrow_release_at ?? '',
      row.created_at,
      row.razorpayx_contact_id ?? '',
    ]);
  }

  return { workbook, filenameSuffix: filterParts.length > 0 ? 'filtered' : 'full', rowCount: rows.length };
}

// GET /api/admin/session-payments/export — exports exactly what GET / would
// return for the same query params (not the full table) — the filters applied
// are written into row 1 of the sheet and the filename, so finance never
// mistakes a filtered export for the complete ledger.
adminSessionPaymentsRouter.get(
  '/export',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const queryParse = listQuerySchema.omit({ page: true, limit: true }).safeParse(req.query);
    if (!queryParse.success) {
      res.status(400).json({ error: 'invalid_query', issues: queryParse.error.issues });
      return;
    }

    const { workbook, filenameSuffix } = await buildReconciliationExport(queryParse.data);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="session-payment-reconciliation-${filenameSuffix}-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    );
    await workbook.xlsx.write(res);
    res.end();
  }),
);

const markManualPayoutBodySchema = z.object({
  utr: z.string().min(1).max(100),
  note: z.string().max(2000).optional(),
}).strict();

// POST /api/admin/session-payments/:id/mark-manual-payout
// Records a Lifter payout that was settled outside RazorPayX (e.g. a direct
// bank transfer) while RAZORPAYX_PAYOUTS_PAUSED is on. No undo in this
// version — a mistaken entry is fixed directly in the DB by engineering.
adminSessionPaymentsRouter.post(
  '/:id/mark-manual-payout',
  asyncRoute(async (req, res) => {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    if (!admin.userId) {
      res.status(403).json({ error: 'admin_user_not_found' });
      return;
    }

    const bodyParse = markManualPayoutBodySchema.safeParse(req.body);
    if (!bodyParse.success) {
      res.status(400).json({ error: 'invalid_body', issues: bodyParse.error.issues });
      return;
    }

    try {
      await markManualPayout(req.params['id'] as string, admin.userId, bodyParse.data.utr, bodyParse.data.note);
      res.json({ ok: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'unknown';
      if (msg === 'session_payment_not_found') {
        res.status(404).json({ error: msg });
      } else if (msg === 'payment_not_payable') {
        res.status(409).json({ error: msg });
      } else {
        throw err;
      }
    }
  }),
);
