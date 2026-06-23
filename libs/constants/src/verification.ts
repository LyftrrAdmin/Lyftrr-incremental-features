export const VERIFICATION_DECISIONS = {
  start_review:    { status: 'under_review',      action: 'VERIFICATION_UNDER_REVIEW' },
  approve:         { status: 'approved',           action: 'VERIFICATION_APPROVED' },
  request_changes: { status: 'changes_requested', action: 'VERIFICATION_CHANGES_REQUESTED' },
  reject:          { status: 'rejected',           action: 'VERIFICATION_REJECTED' },
} as const;

export type VerificationDecision = keyof typeof VERIFICATION_DECISIONS;

// Non-final states — approved/rejected are terminal and cannot be re-decided.
export const VERIFICATION_ACTIVE_STATES = ['pending', 'under_review', 'changes_requested'] as const;
export type VerificationActiveState = typeof VERIFICATION_ACTIVE_STATES[number];

// Rejected Lifters must wait this many days before re-applying.
export const VERIFICATION_REAPPLY_COOLDOWN_DAYS = 30;
