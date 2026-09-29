import crypto from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '../db';
import {
  sessionPayments,
  lifterPayouts,
  sessionDisputes,
  sessions,
  serviceOfferings,
  profiles,
  auditLogs,
  users,
} from '../db/schema';
import { getRazorpay } from '../lib/razorpay';
import { createPayout, getFundAccounts } from '../lib/razorpayx';
import { uploadPrivateObject, getSignedReadUrl, isPrivateGcsConfigured } from '../lib/gcs';
import { dispatchNotification } from './notification-dispatch.service';
import { invoiceSessionPayment } from './session-invoicing';
import { enqueueTransactionalEmail } from '../workers/transactional-email.queue';
import { renderSessionPaymentReceiptEmail } from '../lib/email/templates/session-payment-receipt';
import {
  scheduleEscrowRelease,
  cancelEscrowRelease,
} from '../workers/escrow-release.queue';
import { config } from '../config';

export class DisputeError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'DisputeError';
  }
}

/** Thrown by releaseEscrow when RAZORPAYX_PAYOUTS_PAUSED is on — distinct from
 * a real payout failure so callers (admin retry, dispute resolution) can
 * surface a clear "payouts are paused" message instead of a generic error,
 * and so BullMQ's retry/backoff still applies the same as any other deferral. */
export class RazorpayXPayoutsPausedError extends Error {
  constructor() {
    super('RazorPayX payouts are currently paused (RAZORPAYX_PAYOUTS_PAUSED) — escrow release deferred');
    this.name = 'RazorpayXPayoutsPausedError';
  }
}

// Matches the Raise Dispute Figma's stated set exactly ("JPG, PNG, PDF") — no
// webp, unlike support-tickets' broader attachment set.
const DISPUTE_EVIDENCE_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
};

const DISPUTE_EVIDENCE_URL_TTL_MS = 15 * 60 * 1000;

// The session price is set per service offering (service_offerings.price_inr) and
// passed in as paise by the caller — there is no platform-wide flat rate. Lyftrr
// keeps PLATFORM_FEE_PCT of every session; the remainder is the lifter's payout.
const PLATFORM_FEE_PCT = 0.15;

/** Split a gross session amount (paise) into the platform fee and the lifter payout. */
function splitAmount(amountPaise: number): { platformFeePaise: number; lifterPayoutPaise: number } {
  const platformFeePaise = Math.round(amountPaise * PLATFORM_FEE_PCT);
  return { platformFeePaise, lifterPayoutPaise: amountPaise - platformFeePaise };
}

/**
 * GST(18%) on Lyftrr's own platform_fee_paise commission — never on the
 * Riser's full charge or the Lifter's payout, both of which are untouched by
 * this. platform_fee_paise is GST-inclusive (Lyftrr's commission is a fixed
 * cut of a fixed session price, same reasoning as the Zoho subscription
 * fix), so this backs the tax out of it rather than adding it on top: the
 * same Price*rate/(100+rate) formula Zoho itself uses for is_inclusive_tax.
 */
function platformFeeGst(platformFeePaise: number): number {
  const rate = config.GST_RATE_PERCENT;
  return Math.round((platformFeePaise * rate) / (100 + rate));
}

// ── Audit helper ────────────────────────────────────────────────────────────

async function audit(
  action: typeof auditLogs.$inferInsert['action'],
  entityType: string,
  entityId: string,
  actorUserId: string | null,
  metadata: Record<string, unknown>,
): Promise<void> {
  const db = getDb();
  await db.insert(auditLogs).values({
    actor_user_id: actorUserId ?? undefined,
    action,
    entity_type: entityType,
    entity_id: entityId as `${string}-${string}-${string}-${string}-${string}`,
    metadata,
  });
}

// ── 1. Create Razorpay order for a session booking ──────────────────────────

export async function createSessionOrder(
  sessionId: string,
  riserId: string,
  lifterId: string,
  amountPaise: number,
): Promise<{ orderId: string; amount: number; currency: string; sessionPaymentId: string }> {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new Error(`createSessionOrder: invalid amountPaise ${amountPaise}`);
  }

  const razorpay = getRazorpay();
  const db = getDb();
  const { platformFeePaise, lifterPayoutPaise } = splitAmount(amountPaise);

  const order = await razorpay.orders.create({
    amount: amountPaise,
    currency: 'INR',
    notes: { session_payment_type: 'session', session_id: sessionId },
  });

  const [sp] = await db
    .insert(sessionPayments)
    .values({
      session_id: sessionId,
      riser_id: riserId,
      lifter_id: lifterId,
      razorpay_order_id: order.id,
      amount_paise: amountPaise,
      platform_fee_paise: platformFeePaise,
      lifter_payout_paise: lifterPayoutPaise,
      status: 'created',
    })
    .returning();

  await audit('SESSION_ORDER_CREATED', 'session_payment', sp.id, riserId, {
    razorpay_order_id: order.id,
    amount_paise: amountPaise,
    session_id: sessionId,
  });

  return {
    orderId: order.id,
    amount: amountPaise,
    currency: 'INR',
    sessionPaymentId: sp.id,
  };
}

// ── 2. Handle payment.captured webhook ──────────────────────────────────────
// Called from the Razorpay webhook handler when a session order is paid.

export async function handlePaymentCaptured(
  razorpayOrderId: string,
  razorpayPaymentId: string,
): Promise<void> {
  const db = getDb();

  const [sp] = await db
    .select()
    .from(sessionPayments)
    .where(eq(sessionPayments.razorpay_order_id, razorpayOrderId))
    .limit(1);

  if (!sp || sp.status !== 'created') return;

  await db
    .update(sessionPayments)
    .set({ razorpay_payment_id: razorpayPaymentId, status: 'paid', updated_at: new Date() })
    .where(eq(sessionPayments.id, sp.id));

  // Move session to PENDING
  await db
    .update(sessions)
    .set({ status: 'PENDING' })
    .where(eq(sessions.id, sp.session_id));

  await audit('SESSION_PAYMENT_CAPTURED', 'session_payment', sp.id, null, {
    razorpay_order_id: razorpayOrderId,
    razorpay_payment_id: razorpayPaymentId,
    from_status: 'created',
    to_status: 'paid',
  });

  await sendPaymentReceiptEmail(sp.id, razorpayOrderId);

  // Zoho GST tax invoice to the Riser for what they just paid. Best-effort and
  // never throws (see session-invoicing.ts) — a Zoho problem must not affect a
  // payment that already succeeded and was recorded above.
  await invoiceSessionPayment({
    sessionPaymentId: sp.id,
    razorpayOrderId,
    razorpayPaymentId,
  });

  // If session already completed (edge case), start escrow immediately
  const [session] = await db
    .select({ status: sessions.status })
    .from(sessions)
    .where(eq(sessions.id, sp.session_id))
    .limit(1);

  if (session?.status === 'COMPLETED') {
    await startEscrow(sp.id, null);
  }
}

// ── 2b. Handle payment.failed webhook ───────────────────────────────────────
// Called from the Razorpay webhook handler when a session order's payment
// genuinely fails (card declined, etc.) — distinct from the Riser merely
// closing the checkout modal (handled client-side, see book-session/page.tsx's
// onDismiss, which calls the real cancel endpoint directly since it already
// has an authenticated Riser context and doesn't need to wait on a webhook).

export async function handlePaymentFailed(
  razorpayOrderId: string,
  razorpayPaymentId: string | null,
): Promise<void> {
  const db = getDb();

  const [sp] = await db
    .select()
    .from(sessionPayments)
    .where(eq(sessionPayments.razorpay_order_id, razorpayOrderId))
    .limit(1);

  if (!sp || sp.status !== 'created') return;

  await db
    .update(sessionPayments)
    .set({ razorpay_payment_id: razorpayPaymentId, status: 'failed', updated_at: new Date() })
    .where(eq(sessionPayments.id, sp.id));

  await audit('SESSION_PAYMENT_FAILED', 'session_payment', sp.id, null, {
    razorpay_order_id: razorpayOrderId,
    razorpay_payment_id: razorpayPaymentId,
    from_status: 'created',
    to_status: 'failed',
  });

  // The booking can never be honored without payment — cancel it immediately
  // rather than leaving a phantom PENDING request in the Lifter's queue for up
  // to 24h until the response-expiry sweep eventually catches it. Only a
  // still-PENDING session is ever reachable here: accept() already requires
  // payment.status === 'paid' (PaymentRequiredError), so a failed payment can
  // never correspond to an ACCEPTED/SCHEDULED session.
  const [cancelled] = await db
    .update(sessions)
    .set({ status: 'CANCELLED', cancellation_reason: 'payment_failed', response_deadline: null })
    .where(and(eq(sessions.id, sp.session_id), eq(sessions.status, 'PENDING')))
    .returning({ id: sessions.id });

  if (cancelled) {
    await audit('SESSION_CANCELLED', 'session', cancelled.id, null, {
      action: 'cancel',
      from: 'PENDING',
      to: 'CANCELLED',
      reason: 'payment_failed',
    });
  }
}

// FR-027: an HTML receipt email MUST be sent to the Riser after a successful
// session payment (session date, Lifter name, amount paid, order ID). Gathering
// the data and rendering happens here, at the enqueue site, so the shared
// transactional-email worker stays a uniform "send this" step for every
// producer (see transactional-email.worker.ts). Never lets a failure here
// (a DB hiccup, Redis being down) fail the payment capture that already
// succeeded and was recorded above — best-effort, logged, not rethrown.
async function sendPaymentReceiptEmail(sessionPaymentId: string, razorpayOrderId: string): Promise<void> {
  try {
    const db = getDb();
    const riser = alias(users, 'riser');
    const lifter = alias(users, 'lifter');

    const [row] = await db
      .select({
        amountPaise:    sessionPayments.amount_paise,
        riserEmail:     riser.email,
        riserName:      riser.name,
        lifterName:     lifter.name,
        sessionDate:    sessions.scheduled_at,
        offeringTitle:  serviceOfferings.title,
      })
      .from(sessionPayments)
      .innerJoin(sessions, eq(sessions.id, sessionPayments.session_id))
      .innerJoin(riser, eq(riser.id, sessionPayments.riser_id))
      .innerJoin(lifter, eq(lifter.id, sessionPayments.lifter_id))
      .leftJoin(serviceOfferings, eq(serviceOfferings.id, sessions.offering_id))
      .where(eq(sessionPayments.id, sessionPaymentId))
      .limit(1);

    if (!row) return;

    const { html, text } = renderSessionPaymentReceiptEmail({
      riserName:      row.riserName,
      lifterName:     row.lifterName,
      sessionDateIso: row.sessionDate?.toISOString() ?? null,
      offeringTitle:  row.offeringTitle,
      amountInr:      row.amountPaise / 100,
      orderId:        razorpayOrderId,
    });

    await enqueueTransactionalEmail(sessionPaymentId, {
      to:       row.riserEmail,
      subject:  'Your Lyftrr payment receipt',
      htmlBody: html,
      textBody: text,
      eventKey: 'session_payment_receipt',
      sourceId: sessionPaymentId,
    });
  } catch (err) {
    console.error('[session-payment] failed to enqueue payment receipt email', {
      sessionPaymentId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

// ── 3. Handle session COMPLETED → start 48h escrow ──────────────────────────
// Called from the sessions route / status transition hook.

export async function handleSessionCompleted(sessionId: string): Promise<void> {
  const db = getDb();

  const [sp] = await db
    .select()
    .from(sessionPayments)
    .where(eq(sessionPayments.session_id, sessionId))
    .limit(1);

  if (!sp || sp.status !== 'paid') return;

  await startEscrow(sp.id, null);
}

async function startEscrow(sessionPaymentId: string, actorId: string | null): Promise<void> {
  const db = getDb();
  const releaseAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

  const jobId = await scheduleEscrowRelease(sessionPaymentId);

  await db
    .update(sessionPayments)
    .set({
      status: 'in_escrow',
      escrow_release_at: releaseAt,
      bullmq_job_id: jobId,
      updated_at: new Date(),
    })
    .where(eq(sessionPayments.id, sessionPaymentId));

  await audit('ESCROW_STARTED', 'session_payment', sessionPaymentId, actorId, {
    escrow_release_at: releaseAt.toISOString(),
    bullmq_job_id: jobId,
    from_status: 'paid',
    to_status: 'in_escrow',
  });
}

type SessionPaymentRow = typeof sessionPayments.$inferSelect;

interface FinalizeReleaseInput {
  razorpayx_fund_account_id: string | null;
  razorpayx_payout_id: string | null;
  mode: string;
  status: 'processing' | 'manual';
  utr?: string | null;
}

/**
 * Shared tail end of "a lifter payout is settled" — upserts lifter_payouts,
 * flips session_payments to 'released' with its GST figure, and audit-logs
 * both. Used by both the real RazorPayX path (releaseEscrow) and the manual
 * path (markManualPayout) so the two channels can never compute GST/amounts
 * differently, or one write the DB state the other forgets.
 */
async function finalizeRelease(
  sp: SessionPaymentRow,
  input: FinalizeReleaseInput,
  actorId: string | null,
  payoutAuditAction: 'PAYOUT_QUEUED' | 'PAYOUT_MARKED_MANUAL',
): Promise<void> {
  const db = getDb();
  const platformFeeGstPaise = platformFeeGst(sp.platform_fee_paise);

  // Upsert on session_payment_id (unique): a first release inserts; a re-release
  // after a reversal overwrites the stale reversed row with the new attempt. The
  // reversed attempt is preserved in the append-only audit log, not this table.
  const [lp] = await db
    .insert(lifterPayouts)
    .values({
      user_id: sp.lifter_id,
      session_payment_id: sp.id,
      razorpayx_fund_account_id: input.razorpayx_fund_account_id,
      razorpayx_payout_id: input.razorpayx_payout_id,
      amount_paise: sp.lifter_payout_paise,
      mode: input.mode,
      status: input.status,
      utr: input.utr ?? null,
    })
    .onConflictDoUpdate({
      target: lifterPayouts.session_payment_id,
      set: {
        razorpayx_fund_account_id: input.razorpayx_fund_account_id,
        razorpayx_payout_id: input.razorpayx_payout_id,
        amount_paise: sp.lifter_payout_paise,
        mode: input.mode,
        status: input.status,
        utr: input.utr ?? null,
        failure_reason: null,
        updated_at: new Date(),
      },
    })
    .returning();

  await db
    .update(sessionPayments)
    .set({ status: 'released', platform_fee_gst_paise: platformFeeGstPaise, updated_at: new Date() })
    .where(eq(sessionPayments.id, sp.id));

  await audit('ESCROW_RELEASED', 'session_payment', sp.id, actorId, {
    from_status: sp.status,
    to_status: 'released',
    lifter_payout_paise: sp.lifter_payout_paise,
    platform_fee_paise: sp.platform_fee_paise,
    platform_fee_gst_paise: platformFeeGstPaise,
    channel: input.mode,
  });

  await audit(payoutAuditAction, 'lifter_payout', lp.id, actorId, {
    razorpayx_payout_id: input.razorpayx_payout_id,
    fund_account_id: input.razorpayx_fund_account_id,
    amount_paise: sp.lifter_payout_paise,
    mode: input.mode,
    utr: input.utr ?? undefined,
  });
}

// ── 4. Release escrow → fire RazorPayX payout ───────────────────────────────
// Called by the BullMQ worker after the 48h delay.

export async function releaseEscrow(sessionPaymentId: string): Promise<void> {
  const db = getDb();

  const [sp] = await db
    .select()
    .from(sessionPayments)
    .where(eq(sessionPayments.id, sessionPaymentId))
    .limit(1);

  // Guard: only release while funds are still owed (idempotent). That's the normal
  // 48h escrow path (`in_escrow`), an admin resolving a dispute in the lifter's
  // favour (`disputed`), or a re-release after a bounced payout (`payout_reversed`).
  // Any other status means it's already been settled.
  if (
    !sp ||
    (sp.status !== 'in_escrow' && sp.status !== 'disputed' && sp.status !== 'payout_reversed')
  ) {
    return;
  }

  // DRIFT-071: real RazorPayX payouts are paused by default (account was never
  // actually live-provisioned). Checked here, before any fund-account lookup or
  // createPayout call, because every entry path — the BullMQ worker, admin
  // retry-release, dispute-resolve, and reversed-payout re-release — all call
  // this one function, not each other. Money that's still owed stays visible
  // as 'in_escrow'/'disputed'/'payout_reversed' on the admin reconciliation
  // page until either RazorPayX is fixed or an admin marks it paid manually
  // (see markManualPayout) — it is never silently dropped.
  if (config.RAZORPAYX_PAYOUTS_PAUSED) {
    throw new RazorpayXPayoutsPausedError();
  }

  // Resolve lifter's RazorPayX fund account
  const [profile] = await db
    .select({ razorpayx_contact_id: profiles.razorpayx_contact_id })
    .from(profiles)
    .where(eq(profiles.user_id, sp.lifter_id))
    .limit(1);

  if (!profile?.razorpayx_contact_id) {
    // Notify the lifter — the accept guard should have prevented this, but handle it defensively.
    await dispatchNotification({
      userId: sp.lifter_id,
      type: 'fund_account_required',
      payload: {
        session_payment_id: sessionPaymentId,
        amount_paise: sp.lifter_payout_paise,
        message: `Add a bank account or UPI ID to receive ₹${sp.lifter_payout_paise / 100} from your session.`,
      },
    });
    // Throw so BullMQ retries (3 attempts with exponential backoff).
    throw new Error(`lifter ${sp.lifter_id} has no razorpayx_contact_id — escrow release deferred`);
  }

  const { items: fundAccounts } = await getFundAccounts(profile.razorpayx_contact_id);
  const activeAccounts = fundAccounts.filter((fa) => fa.active);

  // The add-fund-account flow enforces a single active account. If we ever find
  // more than one, the destination is ambiguous — fail loudly rather than silently
  // pay whichever RazorPayX happens to list first (which need not be the latest).
  if (activeAccounts.length > 1) {
    throw new Error(
      `lifter ${sp.lifter_id} has ${activeAccounts.length} active fund accounts — ` +
        `payout destination is ambiguous, escrow release deferred`,
    );
  }

  const activeFa = activeAccounts[0];

  if (!activeFa) {
    await dispatchNotification({
      userId: sp.lifter_id,
      type: 'fund_account_required',
      payload: {
        session_payment_id: sessionPaymentId,
        amount_paise: sp.lifter_payout_paise,
        message: `Your payout account is inactive. Update it to receive ₹${sp.lifter_payout_paise / 100}.`,
      },
    });
    throw new Error(`lifter ${sp.lifter_id} has no active fund account — escrow release deferred`);
  }

  const accountNumber = config.RAZORPAYX_ACCOUNT_NUMBER;
  if (!accountNumber) {
    throw new Error('RAZORPAYX_ACCOUNT_NUMBER is not configured');
  }

  const [lifterUser] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, sp.lifter_id))
    .limit(1);

  const mode = activeFa.account_type === 'vpa' ? 'UPI' : 'IMPS';

  // Idempotency key = (session_payment, destination account). createPayout runs
  // BEFORE we flip the status to 'released', so if the job dies after the money
  // moves but before that commit, BullMQ retries and the guard above still sees a
  // payable status — without this key the retry would pay the lifter twice. With
  // it, RazorPayX returns the original payout instead of creating a duplicate.
  // Including the fund-account id means a re-release after a bounced payout (which
  // requires the lifter to register a NEW fund account) gets a fresh key and so a
  // genuinely new payout, rather than being deduped against the reversed one.
  const idempotencyKey = `${sp.id}-${activeFa.id}`;
  const payout = await createPayout(
    {
      account_number: accountNumber,
      fund_account_id: activeFa.id,
      amount: sp.lifter_payout_paise,
      currency: 'INR',
      mode,
      purpose: 'payout',
      queue_if_low_balance: true,
      narration: `Lyftrr session earnings — ${lifterUser?.name ?? sp.lifter_id}`,
    },
    idempotencyKey,
  );

  await finalizeRelease(
    sp,
    {
      razorpayx_fund_account_id: activeFa.id,
      razorpayx_payout_id: payout.id,
      mode,
      status: 'processing',
    },
    null,
    'PAYOUT_QUEUED',
  );
}

// ── 4b. Admin: mark a payout as paid manually (outside RazorPayX) ───────────
// Used while RAZORPAYX_PAYOUTS_PAUSED is on (DRIFT-071) so a Lifter isn't left
// unpaid indefinitely — finance settles it directly (e.g. a bank transfer) and
// an admin records that here. Deliberately mirrors releaseEscrow's own guard:
// once this flips a session_payment to 'released', releaseEscrow's guard
// means the automated rail can never pick it up again and double-pay it once
// RazorPayX is fixed. A mistaken entry has no undo in this version — fix it
// directly in the DB (escalate to engineering), same as any other admin typo.
export async function markManualPayout(
  sessionPaymentId: string,
  adminUserId: string,
  utr: string,
  note?: string,
): Promise<void> {
  const db = getDb();

  const [sp] = await db
    .select()
    .from(sessionPayments)
    .where(eq(sessionPayments.id, sessionPaymentId))
    .limit(1);

  if (!sp) throw new Error('session_payment_not_found');
  if (sp.status !== 'in_escrow' && sp.status !== 'disputed' && sp.status !== 'payout_reversed') {
    throw new Error('payment_not_payable');
  }

  await finalizeRelease(
    sp,
    {
      razorpayx_fund_account_id: null,
      razorpayx_payout_id: null,
      mode: 'manual',
      status: 'manual',
      utr,
    },
    adminUserId,
    'PAYOUT_MARKED_MANUAL',
  );

  if (note) {
    await audit('PAYOUT_MARKED_MANUAL', 'session_payment', sp.id, adminUserId, { note });
  }

  await dispatchNotification({
    userId: sp.lifter_id,
    type: 'payout_paid_manually',
    payload: {
      session_payment_id: sp.id,
      amount_paise: sp.lifter_payout_paise,
      message: `Your payout of ₹${sp.lifter_payout_paise / 100} was sent directly to your bank account (ref: ${utr}).`,
    },
  });
}

// ── 5. Raise dispute ─────────────────────────────────────────────────────────
// Called by the riser. Cancels the pending BullMQ job and freezes the escrow.

export async function raiseDispute(
  sessionPaymentId: string,
  raisedByUserId: string,
  reason: string,
  description: string,
  evidence?: { buffer: Buffer; mimetype: string } | null,
): Promise<{ disputeId: string }> {
  const db = getDb();

  const [sp] = await db
    .select()
    .from(sessionPayments)
    .where(eq(sessionPayments.id, sessionPaymentId))
    .limit(1);

  if (!sp) throw new Error('session_payment_not_found');
  if (sp.status !== 'in_escrow') throw new Error('dispute_not_allowed_outside_escrow');

  let evidenceKey: string | undefined;
  if (evidence) {
    const ext = DISPUTE_EVIDENCE_MIME_EXT[evidence.mimetype];
    if (!ext) throw new DisputeError('unsupported_evidence_type');
    if (!isPrivateGcsConfigured()) throw new DisputeError('evidence_storage_not_configured');

    evidenceKey = `session-disputes/${crypto.randomUUID()}.${ext}`;
    await uploadPrivateObject({
      key: evidenceKey,
      buffer: evidence.buffer,
      contentType: evidence.mimetype,
    });
  }

  // Cancel the scheduled BullMQ release
  if (sp.bullmq_job_id) {
    await cancelEscrowRelease(sp.bullmq_job_id);
  }

  await db
    .update(sessionPayments)
    .set({ status: 'disputed', updated_at: new Date() })
    .where(eq(sessionPayments.id, sessionPaymentId));

  const [dispute] = await db
    .insert(sessionDisputes)
    .values({
      session_payment_id: sessionPaymentId,
      raised_by: raisedByUserId,
      reason,
      description,
      evidence_key: evidenceKey,
      status: 'open',
    })
    .returning();

  await audit('DISPUTE_RAISED', 'session_payment', sessionPaymentId, raisedByUserId, {
    from_status: 'in_escrow',
    to_status: 'disputed',
    dispute_id: dispute.id,
    reason,
  });

  await audit('DISPUTE_RAISED', 'session_dispute', dispute.id, raisedByUserId, {
    session_payment_id: sessionPaymentId,
    reason,
  });

  return { disputeId: dispute.id };
}

/**
 * Short-lived signed URL for a dispute's evidence file — owner (the riser who
 * raised it) or admin only. 404, not 403, for anyone else, to avoid confirming
 * the dispute exists (same pattern as support-ticket.service.ts's equivalent).
 */
export async function getDisputeEvidenceUrl(
  disputeId: string,
  requesterUserId: string,
  isAdmin: boolean,
): Promise<string> {
  const db = getDb();
  const [dispute] = await db
    .select()
    .from(sessionDisputes)
    .where(eq(sessionDisputes.id, disputeId))
    .limit(1);

  if (!dispute || (!isAdmin && dispute.raised_by !== requesterUserId)) {
    throw new DisputeError('dispute_not_found');
  }
  if (!dispute.evidence_key) throw new DisputeError('no_evidence');

  return getSignedReadUrl(dispute.evidence_key, DISPUTE_EVIDENCE_URL_TTL_MS);
}

// ── 5b. Refund a pre-escrow session payment (decline / reschedule-reject / expiry) ──
// Unlike resolveDispute's refund branch (which requires 'in_escrow'), this covers
// a session that never happened at all — the payment was captured ('paid') but
// escrow hadn't started yet (that only begins at COMPLETED). Session declines,
// rejected reschedules, and response-window expiries all route through here.

export async function refundSessionPayment(
  sessionId: string,
  actorId: string | null,
  reason: string,
): Promise<void> {
  const db = getDb();
  const [sp] = await db
    .select()
    .from(sessionPayments)
    .where(eq(sessionPayments.session_id, sessionId))
    .limit(1);

  if (!sp) return; // legacy session with no payment row — nothing to refund
  if (sp.status === 'created') return; // Riser never completed checkout — nothing was captured

  if (sp.status !== 'paid') {
    // Only a pre-escrow capture is refundable through this path. in_escrow/disputed
    // refunds go through resolveDispute; released/refunded/payout_reversed means
    // money has already moved past the point this path is designed to handle.
    throw new Error(
      `refundSessionPayment: session_payment ${sp.id} is '${sp.status}', not 'paid' — cannot refund via this path`,
    );
  }
  if (!sp.razorpay_payment_id) {
    throw new Error(`refundSessionPayment: session_payment ${sp.id} has no razorpay_payment_id to refund`);
  }

  const razorpay = getRazorpay();
  await razorpay.payments.refund(sp.razorpay_payment_id, {
    amount: sp.amount_paise,
    notes: { reason, session_id: sessionId },
  });

  await db
    .update(sessionPayments)
    .set({ status: 'refunded', updated_at: new Date() })
    .where(eq(sessionPayments.id, sp.id));

  await audit('SESSION_PAYMENT_REFUNDED', 'session_payment', sp.id, actorId, {
    from_status: 'paid',
    to_status: 'refunded',
    reason,
    session_id: sessionId,
  });
}

// ── 6. Resolve dispute (admin only) ─────────────────────────────────────────

export async function resolveDispute(
  disputeId: string,
  adminUserId: string,
  resolution: 'release' | 'refund',
  adminNotes?: string,
): Promise<void> {
  const db = getDb();

  const [dispute] = await db
    .select()
    .from(sessionDisputes)
    .where(eq(sessionDisputes.id, disputeId))
    .limit(1);

  if (!dispute) throw new Error('dispute_not_found');
  if (dispute.status !== 'open' && dispute.status !== 'under_review') {
    throw new Error('dispute_already_resolved');
  }

  const newDisputeStatus = resolution === 'release' ? 'resolved_release' : 'resolved_refund';

  // Move the money FIRST. If the payout/refund fails, we must NOT have already
  // marked the dispute resolved — otherwise the error bubbles up as a 500 while
  // the dispute is left flagged resolved with no funds moved, and any retry hits
  // `dispute_already_resolved` (409), stranding it permanently.
  if (resolution === 'release') {
    // Pay the lifter. releaseEscrow accepts the `disputed` state and flips the
    // payment to `released`.
    await releaseEscrow(dispute.session_payment_id);
  } else {
    // Refund to riser via Razorpay refund API
    const [sp] = await db
      .select()
      .from(sessionPayments)
      .where(eq(sessionPayments.id, dispute.session_payment_id))
      .limit(1);

    // No captured payment means there is nothing to refund — fail loudly rather
    // than flip the status to 'refunded' while the riser gets nothing back. As
    // with the release branch, we throw BEFORE marking the dispute resolved so a
    // fix-and-retry is possible instead of a permanently stranded dispute.
    if (!sp?.razorpay_payment_id) {
      throw new Error(
        `resolveDispute: no razorpay_payment_id for session_payment ${dispute.session_payment_id} — cannot refund`,
      );
    }

    const razorpay = getRazorpay();
    await razorpay.payments.refund(sp.razorpay_payment_id, {
      amount: sp.amount_paise,
      notes: { reason: 'dispute_resolved_refund', dispute_id: disputeId },
    });

    await db
      .update(sessionPayments)
      .set({ status: 'refunded', updated_at: new Date() })
      .where(eq(sessionPayments.id, dispute.session_payment_id));
  }

  // Money has moved — now it's safe to mark the dispute resolved.
  await db
    .update(sessionDisputes)
    .set({
      status: newDisputeStatus,
      admin_notes: adminNotes,
      resolved_by: adminUserId,
      resolved_at: new Date(),
      updated_at: new Date(),
    })
    .where(eq(sessionDisputes.id, disputeId));

  await audit('DISPUTE_RESOLVED', 'session_dispute', disputeId, adminUserId, {
    resolution,
    session_payment_id: dispute.session_payment_id,
  });

  await audit('DISPUTE_RESOLVED', 'session_payment', dispute.session_payment_id, adminUserId, {
    resolution,
    from_status: 'disputed',
    to_status: resolution === 'release' ? 'released' : 'refunded',
  });
}

// ── 6b. Admin: manually retry a payout stuck in escrow ───────────────────────
// Session accept no longer blocks on the lifter having a payout method, so
// releaseEscrow's existing defensive notify-and-give-up path (missing
// razorpayx_contact_id / no active fund account) is now the normal outcome
// for a lifter who hasn't added one yet, not just a rare backstop. This lets
// an admin manually re-fire the release once the lifter has since added a
// fund account — same idea as reReleaseReversedPayouts below, but admin-
// triggered against any payment still stuck in `in_escrow`.
export async function retryStuckPayout(
  sessionPaymentId: string,
  adminUserId: string,
): Promise<void> {
  const db = getDb();
  const [sp] = await db
    .select({ status: sessionPayments.status })
    .from(sessionPayments)
    .where(eq(sessionPayments.id, sessionPaymentId))
    .limit(1);

  if (!sp) throw new Error('session_payment_not_found');
  if (sp.status !== 'in_escrow') throw new Error('payment_not_stuck');

  // Money moves first — only audit-log the retry once releaseEscrow actually
  // succeeds (mirrors resolveDispute's ordering above), so a still-failing
  // retry (e.g. the lifter's fund account is still missing) never gets
  // recorded as if it worked.
  await releaseEscrow(sessionPaymentId);

  await audit('STUCK_PAYOUT_RETRIED', 'session_payment', sessionPaymentId, adminUserId, {
    trigger: 'admin_manual_retry',
  });
}

// ── 7. Update payout status (called from RazorPayX webhook) ─────────────────

export async function updatePayoutStatus(
  razorpayx_payout_id: string,
  status: 'processed' | 'failed' | 'reversed',
  utr?: string,
  failureReason?: string,
): Promise<void> {
  const db = getDb();

  const [lp] = await db
    .select()
    .from(lifterPayouts)
    .where(eq(lifterPayouts.razorpayx_payout_id, razorpayx_payout_id))
    .limit(1);

  if (!lp) return;

  await db
    .update(lifterPayouts)
    .set({ status, utr, failure_reason: failureReason, updated_at: new Date() })
    .where(eq(lifterPayouts.id, lp.id));

  const action =
    status === 'processed' ? 'PAYOUT_PROCESSED'
    : status === 'failed' ? 'PAYOUT_FAILED'
    : 'PAYOUT_REVERSED';

  await audit(action, 'lifter_payout', lp.id, null, {
    razorpayx_payout_id,
    from_status: lp.status,
    to_status: status,
    utr,
    failure_reason: failureReason,
  });

  // A reversal means the money bounced back to us AFTER we marked the session
  // 'released'. Move the session_payment back to 'payout_reversed' so it is owed
  // again, and tell the lifter to fix their payout destination. We deliberately do
  // NOT auto-retry — a reversal usually means a bad destination, so re-firing would
  // just bounce again. Re-release happens only when the lifter registers a valid
  // fund account (see reReleaseReversedPayouts).
  if (status === 'reversed') {
    const [sp] = await db
      .update(sessionPayments)
      .set({ status: 'payout_reversed', updated_at: new Date() })
      .where(
        and(eq(sessionPayments.id, lp.session_payment_id), eq(sessionPayments.status, 'released')),
      )
      .returning();

    // Only notify/audit if we actually flipped it (guards against duplicate webhooks).
    if (sp) {
      await dispatchNotification({
        userId: lp.user_id,
        type: 'payout_reversed',
        payload: {
          session_payment_id: lp.session_payment_id,
          amount_paise: lp.amount_paise,
          message: `Your payout of ₹${lp.amount_paise / 100} bounced back. Please re-check your bank/UPI details and add a payout account to receive it.`,
        },
      });

      await audit('PAYOUT_REVERSED', 'session_payment', lp.session_payment_id, null, {
        from_status: 'released',
        to_status: 'payout_reversed',
        razorpayx_payout_id,
        failure_reason: failureReason,
      });
    }
  }
}

// ── 8. Re-release payouts that previously bounced ────────────────────────────
// Called after a lifter registers a valid fund account. Any session_payment left
// in 'payout_reversed' is retried against the freshly-registered (now sole active)
// account. Each is guarded/idempotent inside releaseEscrow; a failure on one does
// not block the others or the caller.
export async function reReleaseReversedPayouts(lifterId: string): Promise<void> {
  const db = getDb();

  const reversed = await db
    .select({ id: sessionPayments.id })
    .from(sessionPayments)
    .where(
      and(eq(sessionPayments.lifter_id, lifterId), eq(sessionPayments.status, 'payout_reversed')),
    );

  for (const { id } of reversed) {
    try {
      await releaseEscrow(id);
    } catch (err) {
      console.error('[session-payment] re-release of reversed payout failed', {
        sessionPaymentId: id,
        lifterId,
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

// ── 9. Payout history + upcoming schedule ────────────────────────────────────

export interface LifterPayoutHistoryRow {
  id:              string;
  amount_paise:    number;
  mode:            string;
  status:          string;
  utr:             string | null;
  failure_reason:  string | null;
  created_at:      string;
  session_topic:   string;
  riser_name:      string;
}

export interface LifterUpcomingPayoutRow {
  session_payment_id: string;
  amount_paise:        number;
  escrow_release_at:   string | null;
  session_topic:       string;
  riser_name:          string;
}

export interface LifterPayoutsResult {
  summary: {
    /** RazorPayX payout created but not yet in a terminal state (queued/processing). */
    pending_payout_paise: number;
    /** RazorPayX payout that actually completed (status='processed'). */
    paid_out_paise: number;
  };
  history:  LifterPayoutHistoryRow[];
  upcoming: LifterUpcomingPayoutRow[];
}

const PENDING_PAYOUT_STATUSES = ['queued', 'processing'];

/**
 * A Lifter's payout history (every RazorPayX payout attempt, queued through
 * processed/failed/reversed) plus their upcoming schedule (escrow currently
 * held, not yet released) — "when and how will I be paid."
 */
export async function getLifterPayouts(lifterId: string): Promise<LifterPayoutsResult> {
  const db = getDb();

  const historyRows = await db
    .select({
      id:             lifterPayouts.id,
      amount_paise:   lifterPayouts.amount_paise,
      mode:           lifterPayouts.mode,
      status:         lifterPayouts.status,
      utr:            lifterPayouts.utr,
      failure_reason: lifterPayouts.failure_reason,
      created_at:     lifterPayouts.created_at,
      session_topic:  sessions.topic,
      riser_name:     users.name,
    })
    .from(lifterPayouts)
    .innerJoin(sessionPayments, eq(sessionPayments.id, lifterPayouts.session_payment_id))
    .innerJoin(sessions, eq(sessions.id, sessionPayments.session_id))
    .innerJoin(users, eq(users.id, sessionPayments.riser_id))
    .where(eq(lifterPayouts.user_id, lifterId))
    .orderBy(desc(lifterPayouts.created_at));

  const upcomingRows = await db
    .select({
      session_payment_id: sessionPayments.id,
      amount_paise:        sessionPayments.lifter_payout_paise,
      escrow_release_at:   sessionPayments.escrow_release_at,
      session_topic:       sessions.topic,
      riser_name:          users.name,
    })
    .from(sessionPayments)
    .innerJoin(sessions, eq(sessions.id, sessionPayments.session_id))
    .innerJoin(users, eq(users.id, sessionPayments.riser_id))
    .where(and(eq(sessionPayments.lifter_id, lifterId), eq(sessionPayments.status, 'in_escrow')))
    .orderBy(sessionPayments.escrow_release_at);

  const pendingPayoutPaise = historyRows
    .filter((r) => PENDING_PAYOUT_STATUSES.includes(r.status))
    .reduce((acc, r) => acc + r.amount_paise, 0);
  const paidOutPaise = historyRows
    .filter((r) => r.status === 'processed')
    .reduce((acc, r) => acc + r.amount_paise, 0);

  return {
    summary: {
      pending_payout_paise: pendingPayoutPaise,
      paid_out_paise: paidOutPaise,
    },
    history: historyRows.map((r) => ({
      ...r,
      created_at: r.created_at.toISOString(),
    })),
    upcoming: upcomingRows.map((r) => ({
      ...r,
      escrow_release_at: r.escrow_release_at?.toISOString() ?? null,
    })),
  };
}
