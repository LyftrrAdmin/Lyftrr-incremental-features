import { and, eq, inArray, or } from 'drizzle-orm';
import { getDb } from '../db';
import { users, verificationStatus, auditLogs } from '../db/schema';
import { VERIFICATION_DECISIONS, VERIFICATION_ACTIVE_STATES } from '@lyftrr/constants';
import { getEmailProvider } from '../lib/email';

const LIFTER_TYPES = or(eq(users.user_type, 'lifter'), eq(users.user_type, 'both'))!;

export class LifterNotFoundError extends Error {
  constructor() { super('lifter_not_found'); }
}

export class VerificationAlreadyReviewedError extends Error {
  constructor(public readonly status: string) { super('already_reviewed'); }
}

export class VerificationClaimedByAnotherReviewerError extends Error {
  constructor(public readonly status: string) { super('claimed_by_another_reviewer'); }
}

export type VerificationDecision = keyof typeof VERIFICATION_DECISIONS;

export interface RecordVerificationDecisionInput {
  adminUserId: string;
  lifterId:    string;
  decision:    VerificationDecision;
  score?:      number;
  feedback?:   string;
}

export interface VerificationDecisionResult {
  lifterId:   string;
  status:     string;
  score:      number | null;
  feedback:   string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
}

/**
 * Records an admin's verification decision on a Lifter application, enforcing
 * claim-lock semantics (first decision from 'pending' claims it; once
 * 'under_review'/'changes_requested' only the claiming admin may act further)
 * and dispatching a best-effort applicant email on reject/request_changes.
 */
export async function recordVerificationDecision(
  input: RecordVerificationDecisionInput,
): Promise<VerificationDecisionResult> {
  const { adminUserId, lifterId, decision, score, feedback } = input;
  const { status, action } = VERIFICATION_DECISIONS[decision];
  const db = getDb();

  const [lifter] = await db
    .select({
      id:                users.id,
      email:             users.email,
      currentStatus:     verificationStatus.status,
      currentReviewedBy: verificationStatus.reviewed_by,
    })
    .from(users)
    .innerJoin(verificationStatus, eq(verificationStatus.user_id, users.id))
    .where(and(eq(users.id, lifterId), LIFTER_TYPES))
    .limit(1);

  if (!lifter) {
    throw new LifterNotFoundError();
  }

  const previousStatus = lifter.currentStatus;

  if (!VERIFICATION_ACTIVE_STATES.includes(previousStatus as typeof VERIFICATION_ACTIVE_STATES[number])) {
    throw new VerificationAlreadyReviewedError(previousStatus);
  }
  // Claimed by a different admin: 'pending' is claimable by anyone (first
  // decision/start_review claims it), but once it's 'under_review' or
  // 'changes_requested' only the admin who's already reviewing it may act —
  // a second admin must not be able to silently take over or double-decide.
  if (previousStatus !== 'pending' && lifter.currentReviewedBy !== adminUserId) {
    throw new VerificationClaimedByAnotherReviewerError(previousStatus);
  }

  const reviewedAt = new Date();

  const [row] = await db
    .insert(verificationStatus)
    .values({
      user_id:     lifterId,
      status,
      score:       score ?? null,
      feedback:    feedback ?? null,
      reviewed_by: adminUserId,
      reviewed_at: reviewedAt,
    })
    .onConflictDoUpdate({
      target: verificationStatus.user_id,
      set: {
        status,
        score:       score ?? null,
        feedback:    feedback ?? null,
        reviewed_by: adminUserId,
        reviewed_at: reviewedAt,
      },
      setWhere: or(
        eq(verificationStatus.status, 'pending'),
        and(
          inArray(verificationStatus.status, ['under_review', 'changes_requested']),
          eq(verificationStatus.reviewed_by, adminUserId),
        ),
      ),
    })
    .returning();

  if (!row) {
    // Lost a race since the read above (another admin claimed/decided it first).
    throw new VerificationClaimedByAnotherReviewerError(previousStatus);
  }

  await db.insert(auditLogs).values({
    actor_user_id: adminUserId,
    action,
    entity_type:   'verification_status',
    entity_id:     lifterId,
    metadata:      { previous_status: previousStatus, new_status: status },
  });

  // Reject / request_changes email the applicant with the reason. Best-effort —
  // email delivery failing must not fail a decision that has already been
  // recorded and audit-logged; caught and logged, not surfaced as an error.
  if ((decision === 'reject' || decision === 'request_changes') && feedback) {
    if (getEmailProvider().isConfigured()) {
      const subject =
        decision === 'reject'
          ? 'Your Lyftrr Lifter application was not approved'
          : 'Action needed on your Lyftrr Lifter application';
      const textBody =
        decision === 'reject'
          ? `Thanks for applying to become a Lifter on Lyftrr. After review, we're not able to approve your application at this time.\n\nReason: ${feedback}\n\nYou're welcome to re-apply after addressing this feedback.`
          : `Thanks for applying to become a Lifter on Lyftrr. Our team reviewed your application and needs a few changes before it can be approved.\n\nFeedback: ${feedback}\n\nPlease update your application and resubmit.`;
      try {
        await getEmailProvider().send({ to: lifter.email, subject, textBody });
      } catch (err) {
        console.error('[verification.service] verification decision email failed to send', {
          lifterId,
          decision,
          err: err instanceof Error ? err.message : String(err),
        });
      }
    } else {
      console.warn('[verification.service] Postmark not configured — skipped verification decision email', {
        lifterId,
        decision,
      });
    }
  }

  return {
    lifterId,
    status:     row.status,
    score:      row.score,
    feedback:   row.feedback,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
  };
}
