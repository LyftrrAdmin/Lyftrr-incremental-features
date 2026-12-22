import { pgEnum } from 'drizzle-orm/pg-core';

export const userTypeEnum = pgEnum('user_type', ['riser', 'lifter', 'both']);

// 'suspended' (admin-initiated) and 'deleted' (self-serve, see
// account-deletion.service.ts) both block all authenticated actions going
// forward (see authenticateTrajectoryRequest's `!== 'active'` check) — neither
// cascades to existing sessions, payments, or disputes, which are left
// untouched by design. 'deleted' is a soft delete only: sessions/session_payments
// etc reference users.id with onDelete:'restrict', so a physical row delete
// would throw a live FK violation for any user with session history.
export const accountStatusEnum = pgEnum('account_status', ['active', 'suspended', 'deleted']);

// The real source of truth for a plan row's billing cadence — previously
// re-derived on every read from the plan's `slug` suffix (e.g. 'rise-yearly'),
// which an admin's "Billing Period" form selection had zero enforced
// relationship to (Razorpay was told the right period at creation time; our
// own DB row and every downstream read silently trusted the slug string
// instead). 'free' covers plans with no recurring charge (e.g. 'discover').
export const planBillingPeriodEnum = pgEnum('plan_billing_period', ['monthly', 'yearly', 'free']);

// Mirrors user_settings.notification_prefs' 4 categories (contracts/user-settings.ts
// NOTIFICATION_CATEGORIES) — every dispatched notification is tagged with the same
// category its channel preferences are checked against.
export const notificationCategoryEnum = pgEnum('notification_category', [
  'sessionReminders',
  'trajectoryUpdates',
  'communityActivity',
  'systemAlerts',
]);

export const pushPlatformEnum = pgEnum('push_platform', ['ios', 'android']);

// A connect request is symmetric once accepted — the same row becomes the
// conversation both peers message through (see peer_messages.connection_id).
export const peerConnectStatusEnum = pgEnum('peer_connect_status', [
  'pending',
  'accepted',
  'declined',
]);

export const experienceBandEnum = pgEnum('experience_band', [
  '0-2',
  '3-5',
  '6-10',
  '10-15',
  '15+',
]);

// Riser-declared career-direction preference from onboarding step 2 — distinct
// from movement_classify.py's AI-computed vertical/horizontal/lateral movement,
// which describes a generated path rather than the riser's stated intent.
export const movementTypeEnum = pgEnum('movement_type', [
  'grow_in_track',
  'switch_careers',
  'exploring',
]);

// Riser-declared risk tolerance for a temporary salary decrease during a
// transition — distinct from the AI's salary_dip_risk, which describes a
// specific generated trajectory rather than the riser's stated comfort level.
export const salaryDipComfortEnum = pgEnum('salary_dip_comfort', [
  'not_at_all',
  'short_term',
  'comfortable',
]);

export const sessionStatusEnum = pgEnum('session_status', [
  'PENDING',
  'ACCEPTED',
  'SCHEDULED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
  'NO_SHOW',
  // Either party proposed an alternative time (reschedule); awaiting the
  // *other* party's accept/reject of that specific new time (see
  // sessions.reschedule_proposed_by) before it becomes ACCEPTED.
  'PENDING_RESCHEDULE_CONFIRMATION',
]);

export const consentPurposeEnum = pgEnum('consent_purpose', [
  'onboarding',
  'marketing',
  'analytics',
]);

export const verificationStatusEnum = pgEnum('verification_status_state', [
  'pending',
  'under_review',
  'changes_requested',
  'approved',
  'rejected',
]);

export const trajectoryStatusEnum = pgEnum('trajectory_status', [
  'generating',
  'ready',
  'failed',
  'archived',
]);

export const effortLevelEnum = pgEnum('effort_level', [
  'low',
  'medium',
  'high',
  'very_high',
]);

export const milestoneStatusEnum = pgEnum('milestone_status', [
  'not_started',
  'in_progress',
  // All activities checked off, but the Riser hasn't clicked Review yet —
  // distinct from 'in_progress' (real work left) so callers can tell "ready
  // to review" from "still working on it" without re-deriving it from
  // completion_percent every time. Only patchActivityStatus's rollup
  // (trajectory-activity-rollup.ts) ever sets this — patchMilestone's Review
  // action is what advances it to 'done'. persistMilestonesPayload used to
  // also auto-set this for a milestone generated with zero tagged
  // activities (trajectory-job-processor.ts) — removed 2026-09-18, since it
  // force-completed milestones that still had a real recommendedActions
  // checklist on screen, just not backed by trackable activities yet. Such a
  // milestone now honestly stays 'not_started' until it has real activities.
  'review_pending',
  'done',
  'already_known',
  'not_relevant',
]);

export const skillStatusEnum = pgEnum('skill_status', ['pending', 'acquired']);

export const activityStatusEnum = pgEnum('activity_status', [
  'not_started',
  'in_progress',
  'done',
]);

// Who authored a session_feedback row. Only 'riser' | 'lifter' — a person acts as
// exactly one side of a given session, so 'both' (a user_type value) is invalid here.
export const feedbackAuthorRoleEnum = pgEnum('feedback_author_role', [
  'riser',
  'lifter',
]);

export const trajectoryJobKindEnum = pgEnum('trajectory_job_kind', [
  'generate_paths',
  'generate_milestones',
  'refine',
  'refine_preview',
]);

export const trajectoryJobStatusEnum = pgEnum('trajectory_job_status', [
  'queued',
  'processing',
  'completed',
  'failed',
  'escalated',
]);

export const auditActionEnum = pgEnum('audit_action', [
  'USER_CREATED',
  'USER_UPDATED',
  'USER_DELETED',
  'USER_SUSPENDED',
  'USER_RESTORED',
  'USER_SANDBOX_PURCHASES_ALLOWED',
  'USER_SANDBOX_PURCHASES_REVOKED',
  'VERIFICATION_SUBMITTED',
  'VERIFICATION_UNDER_REVIEW',
  'VERIFICATION_APPROVED',
  'VERIFICATION_CHANGES_REQUESTED',
  'VERIFICATION_REJECTED',
  'SESSION_CREATED',
  'SESSION_ACCEPTED',
  'SESSION_CANCELLED',
  'SESSION_COMPLETED',
  'FEEDBACK_SUBMITTED',
  'CONSENT_GIVEN',
  'CONSENT_WITHDRAWN',
  'ADMIN_ACTION',
  // Sprint 2: auth event audit trail (SOC 2)
  'SIGN_IN',
  'SIGN_OUT',
  'SIGN_UP',
  'TOKEN_REFRESH',
  'AUTH_FAILURE',
  // Sprint 3 (spec 007): cross-provider link audit trail
  'ACCOUNT_LINKED',
  'LINK_ATTEMPTED',
  // RazorPayX lifter payouts
  'SESSION_ORDER_CREATED',
  'SESSION_PAYMENT_CAPTURED',
  'SESSION_PAYMENT_FAILED',
  'ESCROW_STARTED',
  'ESCROW_RELEASED',
  'PAYOUT_QUEUED',
  'PAYOUT_PROCESSED',
  'PAYOUT_FAILED',
  'PAYOUT_REVERSED',
  'DISPUTE_RAISED',
  'DISPUTE_RESOLVED',
  'FUND_ACCOUNT_REGISTERED',
  'STUCK_PAYOUT_RETRIED',
  'SUPPORT_TICKET_RAISED',
  'SUPPORT_TICKET_STATUS_CHANGED',
  'SUPPORT_TICKET_RESOLVED',
  'REFERRAL_SIGNUP_ATTRIBUTED',
  'REFERRAL_SELF_BLOCKED',
  'REFERRAL_CAP_EXCEEDED',
  'REFERRAL_CONVERTED',
  'REFERRAL_REWARD_GRANTED',
  'REFERRAL_REWARD_APPLIED',
  // P4-BE-01.1: session request response flow
  'SESSION_RESCHEDULE_PROPOSED',
  'SESSION_RESCHEDULE_CONFIRMED',
  'SESSION_RESCHEDULE_REJECTED',
  'SESSION_EXPIRED',
  'SESSION_PAYMENT_REFUNDED',
  // Immediate, prorated tier upgrade (mid-cycle) — see subscription_records.supersedes_record_id
  'SUBSCRIPTION_UPGRADED',
  // Admin confirmed a lifter payout was paid outside RazorPayX (e.g. direct
  // bank transfer) while RAZORPAYX_PAYOUTS_PAUSED is on — see markManualPayout.
  'PAYOUT_MARKED_MANUAL',
  // Feed: moderation trail for posts/articles/comments (entity_type says which)
  'CONTENT_REMOVED',
  'CONTENT_RESTORED',
  'CONTENT_AUTO_HIDDEN',
  'CONTENT_REPORT_RESOLVED',
  'ARTICLE_PUBLISHED',
]);

export const sessionPaymentStatusEnum = pgEnum('session_payment_status', [
  'created',
  'paid',
  'in_escrow',
  'released',
  'disputed',
  'refunded',
  // A payout was made but later bounced (RazorPayX payout.reversed). The money is
  // owed again and awaits a re-release once the lifter fixes their fund account.
  'payout_reversed',
  // The Razorpay order was created but the payment itself never succeeded
  // (card declined, etc.) — see payment.failed webhook handling. Terminal:
  // the associated session is cancelled immediately, never retried in place.
  'failed',
]);

export const lifterPayoutStatusEnum = pgEnum('lifter_payout_status', [
  'queued',
  'processing',
  'processed',
  'failed',
  'reversed',
  // Admin-confirmed payout made outside RazorPayX (e.g. a direct bank
  // transfer) while automated payouts are paused — terminal, like 'processed'.
  'manual',
]);

export const sessionDisputeStatusEnum = pgEnum('session_dispute_status', [
  'open',
  'under_review',
  'resolved_release',
  'resolved_refund',
]);

export const supportTicketStatusEnum = pgEnum('support_ticket_status', [
  'open',
  'in_progress',
  'resolved',
]);

export const referralStatusEnum = pgEnum('referral_status', [
  'pending',
  'converted',
]);

export const referralRewardTypeEnum = pgEnum('referral_reward_type', [
  'free_month',
  'discount_pct',
  'discount_flat_inr',
]);

// What happens when a reward triggers but the referrer has no active paid
// subscription to extend/discount — configured per reward tier, not hardcoded.
export const referralNoSubscriptionBehaviorEnum = pgEnum('referral_no_subscription_behavior', [
  'grant_free_month_of_plan',
  'bank_credit',
  'exclude',
]);

export const referralRewardStatusEnum = pgEnum('referral_reward_status', [
  'pending_credit',
  'applied',
  'expired',
]);

// Flat cash bonus for a Lifter referrer only — parallel to, and independent of,
// the Riser tier-based referralRewardTypeEnum above. Accrued-only ledger for v1:
// there is no payout/RazorPayX wiring for these yet, "earned" just means "recorded".
export const referralCashBonusTypeEnum = pgEnum('referral_cash_bonus_type', ['signup', 'conversion']);

// Which side of a session the reliability event/reputation score is about —
// a user_type='both' account has independent reliability as a mentee vs mentor.
export const reliabilityRoleEnum = pgEnum('reliability_role', ['riser', 'lifter']);

// System-observed reliability events only — never from self-reported disputes,
// which are unverified claims a bad-faith actor could file to tank a score.
export const reliabilityEventTypeEnum = pgEnum('reliability_event_type', [
  'no_show',
  'late_join',
  'cancellation',
]);

export const reputationStatusEnum = pgEnum('reputation_status', ['insufficient_data', 'scored']);
