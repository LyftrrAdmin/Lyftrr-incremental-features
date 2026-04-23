# Feature Specification: Auth Entry — Landing, OAuth, and New vs Returning User Routing

**Feature Branch**: `spec-kit/v2`
**Created**: 2026-04-23
**Status**: Draft

## Overview

Covers the pre-onboarding surface of the LYFTRR platform: the public landing page, OAuth sign-in via three providers (Google, LinkedIn, Apple), and the post-auth routing logic that determines whether a user is new (routed to onboarding) or returning (routed to their dashboard). Includes cross-provider account deduplication via a Link Account flow.

## User Scenarios & Testing

### User Story 1 — New Visitor Lands and Signs In via Path A (Priority: P1)

A new visitor arrives at the LYFTRR website, reads the brand messaging and value proposition, and clicks "Sign In" in the header or hero section. They complete OAuth with their chosen provider and are routed to Role Selection to begin onboarding.

**Why this priority**: Path A is the default and most common entry path. Without it, no new users can enter the platform.

**Independent Test**: Navigate to the landing page as an unauthenticated user. Verify brand messaging ("We Lift. You Rise."), value proposition, and pricing tiers are visible. Click "Sign In", complete Google OAuth, verify a new user account is created and the user lands on Role Selection.

**Acceptance Scenarios**:

1. **Given** an unauthenticated user visits the landing page, **When** the page loads, **Then** the headline "We Lift. You Rise.", value proposition copy, and a Pricing section showing Discover (free), Rise (₹499/mo), and Accelerate (₹999/mo) are all visible
2. **Given** a visitor clicks "Sign In" in the header or hero, **When** the action is taken, **Then** they are routed to the OAuth provider selection screen showing Google, LinkedIn (highlighted as recommended), and Apple
3. **Given** a new user completes Google OAuth, **When** the OAuth callback is received, **Then** a new user account is created with imported profile details and the user is routed to Role Selection
4. **Given** a new user completes LinkedIn OAuth, **When** the OAuth callback is received, **Then** name, email, current role, company, and years of experience are imported where available, a new account is created, and the user is routed to Role Selection
5. **Given** a new user completes Apple OAuth, **When** the OAuth callback is received, **Then** a new account is created and the user is routed to Role Selection

---

### User Story 2 — New Visitor Chooses a Paid Plan Before Signing In (Path B) (Priority: P1)

A new visitor clicks a paid-plan CTA (Rise or Accelerate) on the Pricing section. Their selected plan is stored and persists through the OAuth redirect. After sign-in, a banner confirms the plan selection and it remains visible throughout onboarding.

**Why this priority**: Path B drives paid conversion from the first interaction. Plan selection must survive the OAuth redirect to avoid drop-off and lost intent.

**Independent Test**: Click "Get Rise" on the Pricing section. Verify the plan is stored. Complete OAuth. Verify the banner "Create your account to activate your Rise plan" is shown, the plan badge is visible, and the plan selection is preserved after redirect back from the OAuth provider.

**Acceptance Scenarios**:

1. **Given** a visitor clicks a paid-plan CTA (Rise or Accelerate) on the Pricing section, **When** the click is registered, **Then** the selected plan is stored and the user is routed to OAuth with a banner: "Create your account to activate your [Plan] plan"
2. **Given** a user is in the OAuth flow via Path B, **When** they complete the OAuth redirect and return to the platform, **Then** the plan selection is still active (not lost) and the plan badge is visible on the onboarding screens
3. **Given** a returning Path B user whose existing subscription is lower-tier than the selected plan, **When** they complete OAuth, **Then** they are routed to an upgrade confirmation screen — not their standard dashboard
4. **Given** a Path B user abandons OAuth (cancels or provider error), **When** they return to the landing page, **Then** the plan selection is preserved and they can retry OAuth without re-selecting the plan

---

### User Story 3 — Returning User Signs Back In (Priority: P1)

A returning user with an existing account signs in via the same OAuth provider they used to create their account. They are routed directly to their role-specific dashboard (or resume onboarding if it was incomplete).

**Why this priority**: Returning users are the majority after launch. Sign-in must be fast and frictionless.

**Independent Test**: Seed an existing user. Sign in with their registered provider. Verify they land on their role-specific dashboard (not Role Selection) within 3 seconds of OAuth completion.

**Acceptance Scenarios**:

1. **Given** a returning user completes OAuth with the same provider used at account creation, **When** the system finds a matching provider ID, **Then** they are signed in and routed to their role-specific dashboard
2. **Given** a returning user has incomplete onboarding, **When** they sign back in, **Then** they are routed to their last incomplete onboarding step (not Role Selection from the start)
3. **Given** a returning user signs in, **When** routing is complete, **Then** the full sign-in and routing completes in under 3 seconds from OAuth callback

---

### User Story 4 — Cross-Provider Account Deduplication (Link Account) (Priority: P2)

A user who previously created an account with Google tries to sign in with LinkedIn, but their email already exists on a Google account. The platform shows a Link Account screen rather than creating a duplicate account. They can link the new provider to their existing account (after re-authenticating with Google) or cancel and sign in with Google.

**Why this priority**: Duplicate accounts silently lose user history and create data integrity issues. This must be resolved at sign-in, not post-launch.

**Independent Test**: Seed a user with a Google account using email `user@example.com`. Attempt to sign in with LinkedIn using the same email. Verify the Link Account screen is shown — not a new account created. Choose option (a), complete Google re-auth, verify the LinkedIn provider is now linked and the user is signed in with their original account.

**Acceptance Scenarios**:

1. **Given** a user attempts OAuth with a provider whose email matches an existing account on a different provider, **When** the system detects the email collision, **Then** the Link Account screen is shown with the existing provider name and two options: (a) Link this account, (b) Cancel and use original provider
2. **Given** the user selects "Link this account", **When** they complete re-authentication with the original provider, **Then** the new provider is added as a linked secondary, the user is signed in to their original account, and they receive an in-platform notification that a new sign-in method was linked (notification delivery is deferred to spec 005 — Sessions and Notifications; this spec writes the `account_linked` audit log entry which triggers the notification)
3. **Given** the user selects "Cancel", **When** the cancellation is confirmed, **Then** they are returned to the OAuth provider selection screen with a message directing them to sign in with their original provider
4. **Given** an Apple relay email is used at sign-up, **When** a subsequent sign-in attempt uses the user's real email via Google, **Then** the system does NOT treat this as a deduplication case — the relay address and real email are treated as separate identities; a Settings > Link option is offered post-sign-in
5. **Given** a user links a new provider, **When** the link is confirmed, **Then** the user can unlink the secondary provider from Settings at any time

---

### User Story 5 — Auth Failure Recovery (Priority: P2)

A user experiences an authentication failure — provider error, user cancellation, or network loss — during sign-in. The platform shows a clear error message and offers recovery options (retry same provider, choose a different provider, or go back to the landing page). Path B plan selection is not lost.

**Why this priority**: Auth failures are unavoidable. Without clear recovery, users abandon the platform at the critical first-touch moment.

**Independent Test**: Simulate a provider error during OAuth. Verify an error message is shown, recovery options are presented, and — for Path B users — the plan selection is still stored after the failure.

**Acceptance Scenarios**:

1. **Given** an OAuth provider returns an error, **When** the error is received, **Then** the user sees a clear, non-technical message (e.g., "Sign-in failed — please try again") with options: Retry with [provider], Choose a different provider, Go back
2. **Given** a user cancels OAuth mid-flow, **When** they are returned to the platform, **Then** they are shown the provider selection screen again with no data loss
3. **Given** a Path B user experiences an auth failure, **When** the failure is handled, **Then** their plan selection is still stored and the plan badge is still visible on the retry screen
4. **Given** a network loss occurs during OAuth, **When** connectivity is restored, **Then** the user can retry from the provider selection screen without starting over

---

### Edge Cases

- A user who has linked multiple providers signs out and signs back in with a secondary provider — system routes them to their original account (not a new one)
- A user attempts to sign in before the OAuth state parameter is validated — the request is rejected with an error and no account action is taken
- The same OAuth callback is replayed (replay attack) — the state parameter is single-use; the second request is rejected
- A LinkedIn import returns partial data (e.g., no current role) — missing fields are left blank for the user to fill in during onboarding; sign-up is not blocked
- The Pricing config fails to load — the landing page renders with a fallback error state for the pricing section; the sign-in CTA remains functional
- A user with a Discover (free) account uses Path B to select Rise — they are routed to the upgrade confirmation screen after sign-in, not the standard dashboard

## Requirements

### Functional Requirements

- **FR-001**: The landing page MUST display the headline "We Lift. You Rise.", a value proposition section, and a Pricing section showing all three tiers with their prices
- **FR-002**: Pricing tier values (₹499/mo for Rise, ₹999/mo for Accelerate) MUST be sourced from a config file — never hardcoded in page markup
- **FR-003**: The landing page MUST offer two sign-in CTAs: one in the header and one in the hero section (Path A)
- **FR-004**: Clicking a paid-plan CTA (Path B) MUST store the selected plan and route the user to OAuth with a confirmation banner; the plan MUST survive the OAuth redirect via a state parameter or secure session mechanism
- **FR-005**: The OAuth provider selection screen MUST display Google, LinkedIn, and Apple as options; LinkedIn MUST be visually highlighted as the recommended option
- **FR-006**: All OAuth flows MUST include a state parameter to prevent CSRF attacks; the state parameter MUST be validated before any account action is taken
- **FR-007**: LinkedIn OAuth MUST import name, email, current role, company, and years of experience where available; missing fields are silently skipped
- **FR-008**: Auth tokens MUST be managed server-side with refresh token rotation; no tokens may be stored in client-side storage beyond secure, HttpOnly cookies; Clerk session configuration MUST be verified in integration tests — confirm `HttpOnly` and `Secure` flags are present on all session cookies, and that no auth token appears in the JSON response body
- **FR-009**: After successful OAuth, the system MUST check for the user by provider ID first, then by verified email, before creating a new account
- **FR-010**: A new user (no match on provider ID or email) MUST have an account created with imported profile data and be routed to Role Selection
- **FR-011**: A returning user (provider ID match) MUST be signed in and routed to their role-specific dashboard; if onboarding is incomplete, they MUST be routed to their last incomplete onboarding step
- **FR-012**: An email-collision deduplication case MUST surface the Link Account screen — a new duplicate account MUST NOT be created
- **FR-013**: Linking a provider MUST require re-authentication with the original (primary) provider before the link is confirmed
- **FR-014**: Apple relay email addresses MUST be treated as provider-specific identifiers and MUST NOT be used as cross-provider dedup keys
- **FR-015**: Account creation MUST be idempotent; the deduplication key is `(provider_id, email)` — `oauth_providers` stores email as a plaintext varchar (Apple relay stored as `null` per FR-014); concurrent or retried OAuth callbacks MUST NOT create duplicate accounts
- **FR-016**: Every auth event (sign_in, sign_up, auth_failure) MUST produce an audit log entry with: event type, user identifier (if known), timestamp, and auth method; no PII beyond user identifier may appear in the log
- **FR-017**: Auth failures (provider error, cancellation, network loss) MUST display a user-facing recovery screen with: a plain-language error message, retry with same provider, choose a different provider, and go back options
- **FR-018**: Path B plan selection MUST be preserved through an auth failure — the plan badge and selection MUST still be active when the user retries
- **FR-019**: All auth endpoints (OAuth callback, link-account initiation, link-account confirm, sign-out) MUST enforce a uniform rate limit of 5 requests per minute per IP address via a shared middleware layer across all `/api/auth/*` routes; requests exceeding the limit MUST receive HTTP 429 with a `Retry-After` header; the uniform limit applies regardless of OAuth provider or specific endpoint
- **FR-020**: The Link Account re-authentication flow MUST use a full-page redirect to the original provider — not a popup window — to ensure reliability across all browsers and mobile web contexts; the redirect MUST preserve the pending link intent through the OAuth state parameter
- **FR-021**: A returning Path B user whose existing subscription tier is lower than the selected plan MUST be routed to the upgrade confirmation screen immediately after sign-in; the plan badge MUST be visible on that screen; the actual payment and subscription upgrade is handled by spec 006 (AI + Payments)

### Key Entities

- **User**: Platform account, identified by provider ID and email; supports multiple linked OAuth providers; has a primary provider (the one used at account creation)
- **OAuthProvider**: One of Google, LinkedIn, Apple; linked to a user; carries imported profile fields (role, company, experience) for LinkedIn
- **PlanSelection**: Ephemeral Path B selection; stores chosen tier (Rise or Accelerate); survives OAuth redirect and auth failures; resolved to a subscription record after sign-in
- **AuditLog**: Append-only record of auth events; fields: event_type, user_id (nullable for auth_failure), auth_method, ip_address (for failures only), timestamp; no PII beyond user_id

## Success Criteria

### Measurable Outcomes

- **SC-001**: A new user can go from landing page to Role Selection in under 60 seconds following Path A
- **SC-002**: A returning user is signed in and on their dashboard in under 3 seconds from OAuth callback completion
- **SC-003**: Path B plan selection survives 100% of OAuth redirects — zero plan-loss incidents in testing
- **SC-004**: Zero duplicate accounts created in any deduplication test scenario (email-collision + concurrent OAuth callbacks)
- **SC-005**: 100% of auth events (sign_in, sign_up, auth_failure) produce a corresponding audit log entry — no silent auth events
- **SC-006**: Auth failure recovery screen is shown within 2 seconds of a provider error, with no blank screens or unhandled error states

## Assumptions

- Clerk is the current auth provider managing OAuth token issuance and session management; all auth operations go through `libs/auth/adapter.ts` (Constitution: auth adapter layer)
- Apple Sign-In requires an Apple Developer account and App Store entitlement — this is documented as a risk; the spec assumes the entitlement exists for PI 1
- The 3-slide mobile intro carousel is a mobile-web concern handled by the Mobile Shell project (separate project, out of scope here)
- Biometric login (Face ID / fingerprint) for returning mobile users is out of scope for this spec — handled by the Mobile Shell project
- The upgrade confirmation screen for Path B returning users is a stub for PI 1; full upgrade flow is covered in spec 006 (AI + Payments + Gamification)
- LinkedIn API access requires OAuth app approval with the correct professional data scopes — this is a pre-launch dependency outside this spec's control
- The Pricing section renders plan names and prices from a config file; the config file itself is maintained by the product/content team

## Clarifications

### Session 2026-04-23

- **Q: Should Path B plan selection use a state parameter in the OAuth URL or server-side session storage?**
  A: Both mechanisms are acceptable; the state parameter is the primary approach (it survives browser restarts), with server-side session as fallback. The key constraint is that the plan MUST survive the redirect — the implementation may choose either approach as long as the constraint is met.
- **Q: Should auth endpoint rate limiting be an FR in this spec or left to spec 001 (Platform Foundation)?**
  A: Added as FR-019 in this spec. Auth is the highest-abuse-risk surface; rate limiting is a constitution requirement and must appear in auth-entry tasks.
- **Q: Should the Link Account re-auth flow use a redirect or a popup?**
  A: Full-page redirect (FR-020). More reliable across browsers and mobile web; popup blockers and mobile Safari make popups unreliable for OAuth flows.
- **Q: When does the Path B PlanSelection convert to a subscription record for returning lower-tier users?**
  A: It does not convert in this spec. This spec routes the user to the upgrade confirmation screen (FR-021); the actual payment and subscription creation is owned by spec 006.
