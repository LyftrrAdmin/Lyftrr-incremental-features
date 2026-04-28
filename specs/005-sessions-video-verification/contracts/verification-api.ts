/**
 * Verification API Contract — Sprint 5
 * Lifter self-service verification submission.
 */

// ─── Verification Status ──────────────────────────────────────────────────────

export type VerificationStatus =
  | 'not_submitted'   // default — no application exists
  | 'pending'         // score 30-79; awaiting admin review
  | 'approved'        // score ≥ 80 auto-approved OR admin approved
  | 'rejected'        // score < 30 auto-rejected OR admin rejected
  | 'info_requested'; // admin requested more profile info

// ─── Score Breakdown ──────────────────────────────────────────────────────────

export interface VerificationScoreBreakdown {
  linkedin: 0 | 25;         // LinkedIn URL provided
  bio: 0 | 20;              // Bio length 100-500 chars
  experience: 0 | 10 | 15;  // >10yr=15, 5-10yr=10, else=0
  nodup: 0 | 15;            // No duplicate email (pass=15, fail=0)
  expertise: 0 | 25;        // expertise_areas.length >= 3
  total: number;             // sum of above (0-100)
}

// ─── Verification Record ──────────────────────────────────────────────────────

export interface LifterVerification {
  id: string;
  lifterId: string;
  score: number;
  scoreBreakdown: VerificationScoreBreakdown;
  status: VerificationStatus;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null; // admin user ID
}

// ─── Submit for Verification ──────────────────────────────────────────────────

// POST /api/verification/submit — no request body
// Uses authenticated Lifter's profile data to compute score
export interface SubmitVerificationResponse {
  verification: LifterVerification;
  newProfileStatus: VerificationStatus;
  autoDecision: 'approved' | 'rejected' | 'manual_review';
}

// ─── Get Verification Status ──────────────────────────────────────────────────

// GET /api/verification/status
export interface VerificationStatusResponse {
  status: VerificationStatus;
  verification: LifterVerification | null; // null if not_submitted
  canResubmit: boolean; // true if status is rejected or info_requested
}
