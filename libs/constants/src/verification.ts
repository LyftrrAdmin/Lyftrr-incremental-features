// Lifter verification decisions. Maps a reviewer's decision to the
// verification_status it sets and the audit action it records — single source
// of truth so the status and the audit action can't drift apart.
//
// `status` values match the `verification_status_state` DB enum; `action`
// values match the `audit_action` DB enum.
//
// Lifecycle:
//   pending → start_review → under_review
//   under_review → approve  → approved        (final)
//   under_review → request_changes → changes_requested
//   under_review / changes_requested → reject → rejected  (final)
//   Any non-final state → approve / reject directly also allowed.
export const VERIFICATION_DECISIONS = {
  start_review:    { status: 'under_review',      action: 'VERIFICATION_UNDER_REVIEW' },
  approve:         { status: 'approved',           action: 'VERIFICATION_APPROVED' },
  request_changes: { status: 'changes_requested', action: 'VERIFICATION_CHANGES_REQUESTED' },
  reject:          { status: 'rejected',           action: 'VERIFICATION_REJECTED' },
} as const;

export type VerificationDecision = keyof typeof VERIFICATION_DECISIONS;

// States from which a new decision can still be made (approved/rejected are final).
export const VERIFICATION_REVISABLE_STATES = ['pending', 'under_review', 'changes_requested'] as const;
export type VerificationRevisableState = typeof VERIFICATION_REVISABLE_STATES[number];

// How long a rejected Lifter must wait before re-applying.
// After this window, calling the onboarding complete API resets their status to
// pending and puts them back in the admin review queue.
export const VERIFICATION_REAPPLY_COOLDOWN_DAYS = 30;
