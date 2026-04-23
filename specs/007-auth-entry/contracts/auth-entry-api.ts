/**
 * Auth Entry API Contracts
 *
 * All types defined here MUST be added to libs/types/src/index.ts as Zod schemas.
 * Backend validates incoming requests against these schemas via Zod.
 * Frontend consumes the same types — no duplicated interface definitions (Constitution §X).
 *
 * Auth flows go through Clerk. These contracts cover the platform-side
 * endpoints that wrap Clerk callbacks, handle routing decisions, and manage
 * the Link Account flow.
 *
 * Base URL: /api/auth
 */

// ─── GET /api/auth/callback ───────────────────────────────────────────────
//
// OAuth callback endpoint. Clerk handles the raw OAuth exchange; this endpoint
// is called after Clerk validates the token and creates/updates the Clerk user.
// Responsibilities:
//   1. Validate CSRF state parameter
//   2. Decode plan tier from state (Path B)
//   3. Check for existing user by provider_id, then by email (dedup)
//   4. Branch: new user → create account + route to onboarding
//             returning user → sign in + route to dashboard
//             email collision → route to Link Account screen
//             Path B returning lower-tier → route to upgrade confirmation
//   5. Write audit_log entry (sign_in | sign_up | auth_failure)

export interface AuthCallbackQuery {
  code: string;
  state: string;        // format: '{csrfNonce}:{planTier?}' or '{csrfNonce}:link:{pendingProviderId}'
  provider: 'google' | 'linkedin' | 'apple';
}

export type AuthCallbackOutcome =
  | { outcome: 'new_user';         redirectTo: '/onboarding';          planTier?: PlanTier }
  | { outcome: 'returning_user';   redirectTo: '/home' | '/rise';      userType: UserType }
  | { outcome: 'resume_onboarding'; redirectTo: string }               // '/onboarding?step=N'
  | { outcome: 'dedup_collision';  redirectTo: '/auth/link-account';   pendingProvider: OAuthProvider }
  | { outcome: 'upgrade_required'; redirectTo: '/upgrade';             planTier: PlanTier }
  | { outcome: 'error';            redirectTo: '/auth/error';          reason: AuthFailureReason };

export type PlanTier = 'discover' | 'rise' | 'accelerate';
export type UserType = 'riser' | 'lifter' | 'both';
export type OAuthProvider = 'google' | 'linkedin' | 'apple';
export type AuthFailureReason =
  | 'provider_error'
  | 'state_mismatch'
  | 'rate_limited'
  | 'network_error'
  | 'user_cancelled';

// ─── GET /api/auth/link-account ───────────────────────────────────────────
//
// Initiates the Link Account re-auth flow. Called when the user clicks
// "Link this account" on the Link Account screen.
// Encodes link intent in OAuth state: '{csrfNonce}:link:{pendingProviderId}'
// and redirects the user to the original (primary) provider for re-auth.

export interface LinkAccountInitiateRequest {
  originalProvider: OAuthProvider;   // the provider to re-auth with
  pendingProviderId: string;          // the new provider ID waiting to be linked
}

// Response: HTTP 302 redirect to OAuth provider (no JSON body)

// ─── POST /api/auth/link-account/confirm ─────────────────────────────────
//
// Called after successful re-auth with original provider (Link Account flow).
// Validates that the re-authed user matches the existing account, then adds
// the pending provider as a linked secondary on oauth_providers.
// Writes account_linked audit_log entry.

export interface LinkAccountConfirmRequest {
  state: string;   // contains csrfNonce + pendingProviderId encoded at initiation
}

export interface LinkAccountConfirmResponse {
  success: true;
  linkedProvider: OAuthProvider;
  redirectTo: '/home' | '/rise';
}

// ─── POST /api/auth/sign-out ──────────────────────────────────────────────
//
// Signs the user out via the auth adapter (Clerk session invalidation).
// Writes sign_out audit_log entry.

export interface SignOutResponse {
  success: true;
  redirectTo: '/';
}

// ─── GET /api/auth/status ─────────────────────────────────────────────────
//
// Used by the frontend to check current auth state without a full page load.
// Called by the landing page to conditionally show "Sign In" vs "Go to App".

export interface AuthStatusResponse {
  authenticated: boolean;
  userType?: UserType;
  onboardingComplete?: boolean;
  planTier?: PlanTier;
}

// ─── Error response shape (all /api/auth/* endpoints) ────────────────────

export interface AuthErrorResponse {
  success: false;
  error: string;
  code:
    | 'RATE_LIMITED'          // HTTP 429 — include Retry-After header
    | 'STATE_MISMATCH'        // HTTP 400 — CSRF validation failed
    | 'PROVIDER_ERROR'        // HTTP 502 — upstream OAuth provider error
    | 'DUPLICATE_LINK'        // HTTP 409 — provider already linked to this account
    | 'INTERNAL_ERROR';       // HTTP 500
  retryAfterSeconds?: number; // populated when code === 'RATE_LIMITED'
}
