// Lifter verification decisions. Maps a reviewer's decision to the
// verification_status it sets and the audit action it records — single source
// of truth so the status and the audit action can't drift apart.
//
// `status` values match the `verification_status_state` DB enum; `action`
// values match the `audit_action` DB enum.
export const VERIFICATION_DECISIONS = {
  approve: { status: 'approved', action: 'VERIFICATION_APPROVED' },
  reject:  { status: 'rejected', action: 'VERIFICATION_REJECTED' },
} as const;

export type VerificationDecision = keyof typeof VERIFICATION_DECISIONS;
