/**
 * Onboarding API Contracts
 *
 * All types defined here MUST be added to libs/types/src/index.ts as Zod schemas.
 * Backend validates incoming requests against these schemas via Zod.
 * Frontend consumes the same types — no duplicated interface definitions (Constitution §X).
 *
 * Base URL: /api/onboarding
 */

// ─── POST /api/onboarding/complete ───────────────────────────────────────
//
// Called once from SummaryStep on final confirmation.
// The backend:
//   1. Calls requireConsent(db, userId, 'onboarding') — rejects with 403 if no consent record
//   2. Opens a DB transaction:
//      a. Upserts profiles row (all path data)
//      b. Inserts learning_preferences (Riser + Dual) or availability_preferences (Lifter)
//      c. Inserts verification_status(pending) for Lifter + Dual
//   3. Calls adapter.setOnboardingComplete(userId) — sets Clerk session claim
//   4. Returns OnboardingCompleteResponse

import type {
  RiserAccumulatedData,
  LifterAccumulatedData,
  DualAccumulatedData,
  OnboardingPath,
} from './onboarding-state';

export interface OnboardingCompleteRequest {
  path: OnboardingPath;
  data: RiserAccumulatedData | LifterAccumulatedData | DualAccumulatedData;
}

export interface OnboardingCompleteResponse {
  success: true;
  /** 'home' for Riser; 'verification-pending' for Lifter + Dual */
  redirectTo: '/home' | '/onboarding/verification-pending';
}

// Error responses use the standard ApiResponse<never> wrapper from libs/types:
// { success: false; error: string; code: 'CONSENT_REQUIRED' | 'VALIDATION_ERROR' | 'INTERNAL_ERROR' }

// ─── GET /api/onboarding/status ──────────────────────────────────────────
//
// Called by the onboarding gate (middleware.ts) fallback path when the Clerk
// session claim is unavailable (e.g., during token refresh).
// Returns the current onboarding completion state for the authenticated user.

export interface OnboardingStatusResponse {
  onboardingComplete: boolean;
  /** Populated only if onboardingComplete is true */
  userType?: 'riser' | 'lifter' | 'both';
  /** Populated only for Lifter + Dual; reflects current verification state */
  verificationStatus?: 'pending' | 'approved' | 'rejected';
}

// ─── POST /api/onboarding/consent ────────────────────────────────────────
//
// Called at the end of ConsentStep (step 0) before any profile data is collected.
// Writes the consent_records row. Must succeed before any subsequent step data
// can be submitted to /api/onboarding/complete.
// Uses PRIVACY_NOTICE_VERSION constant from libs/constants.

export interface OnboardingConsentRequest {
  /** The privacy notice version shown to the user. Must match PRIVACY_NOTICE_VERSION. */
  privacyNoticeVersion: string;
}

export interface OnboardingConsentResponse {
  success: true;
  consentRecordId: string;  // UUID of the written consent_records row
}
