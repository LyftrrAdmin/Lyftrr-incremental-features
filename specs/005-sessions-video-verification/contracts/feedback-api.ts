/**
 * Feedback API Contract — Sprint 5
 * Post-session feedback for Risers and Lifters.
 */

// ─── Submit Feedback ──────────────────────────────────────────────────────────

export interface SubmitRiserFeedbackRequest {
  starRating: 1 | 2 | 3 | 4 | 5;   // required
  freeText?: string;                 // optional, max 1000 chars
  wouldRequestAgain: boolean;        // required for Riser
}

export interface SubmitLifterFeedbackRequest {
  starRating: 1 | 2 | 3 | 4 | 5;   // required
  riserPrepared: boolean;            // required for Lifter
  freeText?: string;                 // optional, max 1000 chars
}

// POST /api/sessions/:sessionId/feedback
// Body is SubmitRiserFeedbackRequest | SubmitLifterFeedbackRequest
// Backend determines author_type from authenticated user's role in the session
export type SubmitFeedbackRequest = SubmitRiserFeedbackRequest | SubmitLifterFeedbackRequest;

// ─── Feedback Object ──────────────────────────────────────────────────────────

export interface SessionFeedback {
  id: string;
  sessionId: string;
  authorUserId: string;
  authorType: 'riser' | 'lifter';
  starRating: 1 | 2 | 3 | 4 | 5;
  freeText: string | null;
  wouldRequestAgain: boolean | null;  // Riser only
  riserPrepared: boolean | null;      // Lifter only
  createdAt: string;
}

export interface SubmitFeedbackResponse {
  feedback: SessionFeedback;
}

// ─── Feedback Status ──────────────────────────────────────────────────────────

// Used by the sessions list to show "Leave feedback" prompt state
export type FeedbackStatus =
  | 'submitted'    // user has submitted feedback
  | 'pending'      // session completed, feedback not yet submitted
  | 'not_applicable'; // session not COMPLETED
