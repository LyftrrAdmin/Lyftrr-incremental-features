# Feature Specification: Onboarding Flows — Riser, Lifter, and Dual User

**Feature Branch**: `002-onboarding-flows`
**Created**: 2026-04-17
**Status**: Draft
**Input**: Onboarding Flows — Riser, Lifter, and Dual User

> **Compliance note**: This sprint writes the first personal data for every user.
> The consent gate (DPDP Act 2023) and auth audit trail (SOC 2) are both
> non-optional — they must be in place before any profile data is persisted.

---

## User Scenarios & Testing

### User Story 1 — Consent Gate Before Any Personal Data (Priority: P1)

A new user, arriving at onboarding immediately after creating their account, is shown
a clear privacy notice before they can continue. They must actively opt in before the
platform may collect anything beyond their authentication identity. If they decline,
no profile data is written.

**Why this priority**: DPDP Act 2023 requires explicit consent before any personal
data is collected. This is a legal compliance gate — all subsequent onboarding steps
depend on consent being obtained first. Without it, every profile write in the system
is non-compliant and blocks SOC 2 readiness.

**Independent Test**: A new authenticated user has no consent record and no profile
data. The consent screen blocks forward progress until the opt-in checkbox is checked.
After checking and advancing, a consent record exists with the correct purpose, version,
and timestamp — written before any profile data has been stored.

**Acceptance Scenarios**:

1. **Given** a new authenticated user navigates to onboarding, **When** the consent
   screen renders, **Then** the opt-in checkbox is unchecked by default and the
   "Continue" action is disabled
2. **Given** the consent screen is displayed, **When** the user checks the opt-in
   checkbox, **Then** the "Continue" action becomes enabled
3. **Given** the user checks the consent checkbox and advances, **When** the transition
   completes, **Then** a consent record exists containing: user identifier, purpose
   `onboarding`, the current privacy notice version, and a timestamp — and this record
   is written before any profile data is stored
4. **Given** an unchecked consent form, **When** the user attempts to bypass the step
   (e.g., direct URL navigation), **Then** the system prevents progression and displays
   a message explaining that consent is required to continue

---

### User Story 2 — User Type Selection (Priority: P1)

After giving consent, the user chooses their role on the platform. This choice routes
them into one of three distinct onboarding paths and permanently sets their identity
on the platform.

**Why this priority**: User type is the primary branching decision for all subsequent
onboarding steps. It must be captured before any role-specific data is collected. All
three types (Riser, Lifter, Dual) are first-class citizens of the platform.

**Independent Test**: A user who has given consent sees exactly three options. Selecting
each option correctly routes to the appropriate path. The user's type is recorded after
selection.

**Acceptance Scenarios**:

1. **Given** a user has completed the consent step, **When** the type selection screen
   renders, **Then** exactly three choices are visible: "I want to grow" (Riser), "I want
   to give back" (Lifter), and "Both" (Dual)
2. **Given** a user selects "I want to grow" and advances, **Then** the Riser path begins
3. **Given** a user selects "I want to give back" and advances, **Then** the Lifter path begins
4. **Given** a user selects "Both" and advances, **Then** the Dual path begins

---

### User Story 3 — Riser Onboarding (Priority: P1)

A growth-focused professional completes a 7-screen onboarding flow capturing their
career context, goals, skills, and learning preferences. After confirming their
summary, they are taken directly to the main application home screen and can use the
platform immediately.

**Why this priority**: The Riser path is the simplest complete path — no verification
required, immediate access granted. It unblocks the broadest user segment first.

**Independent Test**: A Riser completes all 7 screens (consent → type → role/company →
goal → skills → learning style → summary). After confirming, they land on the Home screen.
Their profile has all submitted data. The back button works at every step without data loss.

**Acceptance Scenarios**:

1. **Given** a Riser enters their current role and company and advances, **When** the
   next step renders, **Then** the career goal step is shown and previously entered data
   is preserved
2. **Given** a Riser is on the skills step, **When** they select from the platform
   taxonomy, **Then** both "current skills" and "skills to develop" are selectable from
   the same taxonomy list
3. **Given** a Riser reaches the summary step and confirms, **When** submission completes,
   **Then** their profile is saved and they are redirected to the Home screen
4. **Given** a Riser presses the back button on step 4, **When** they return to step 3,
   **Then** all data entered on step 3 is still present in the form

---

### User Story 4 — Lifter Onboarding (Priority: P1)

An experienced professional completes an 8-screen onboarding flow capturing their
expertise, experience, bio, and availability. After submitting, they enter a Verification
Pending state and can immediately browse the platform in read-only mode while awaiting
human review.

**Why this priority**: Lifter onboarding is required before any Lifter can offer
mentoring. The verification step is critical to platform trust and is a pre-requisite
for the matching system in future sprints.

**Independent Test**: A Lifter completes all 8 screens (consent → type → role/company →
expertise → experience/LinkedIn → bio → availability → summary). After submitting, the
Verification Pending screen is shown. A verification record with "pending" status exists
in the system.

**Acceptance Scenarios**:

1. **Given** a Lifter is on the bio step and types fewer than 100 characters, **When**
   the field loses focus, **Then** an inline validation message indicates the bio is
   too short
2. **Given** a Lifter types between 100 and 500 characters in the bio field, **When**
   typing, **Then** the bio quality indicator updates in real time (non-blocking guidance)
3. **Given** a Lifter reaches the summary step and submits, **When** submission
   completes, **Then** a verification record with "pending" status is created and the
   Verification Pending screen is displayed
4. **Given** a Lifter is in Verification Pending state, **When** they navigate the
   application, **Then** they see Riser content in read-only mode and a status badge
   is visible in the header

---

### User Story 5 — Dual User Onboarding (Priority: P1)

A professional who both wants to grow and give back completes a combined onboarding
path covering both Riser career goals and Lifter expertise. Shared information (role
and company) is collected once. The path ends at Verification Pending state.

**Why this priority**: Dual users are a high-value segment who contribute and consume
simultaneously. The deduplication of shared steps is essential to avoid friction.

**Independent Test**: A Dual user completes the combined path with role/company
captured only once, all Riser growth fields and all Lifter expertise fields filled.
Submitting creates a verification record and shows Verification Pending.

**Acceptance Scenarios**:

1. **Given** a Dual user selects "Both" and advances, **When** the subsequent steps
   render, **Then** the path collects Riser growth information followed by Lifter
   expertise information — with role and company collected exactly once
2. **Given** a Dual user completes the full path and submits, **When** submission
   completes, **Then** a verification record with "pending" status is created
3. **Given** a Dual user is on any step, **When** the progress bar renders, **Then**
   it shows "Step X of 9" where X is the current numbered step (consent at step 0 is
   not counted in the progress display total)

---

### User Story 6 — Auth Event Audit Trail (Priority: P1)

Every authentication event — sign-in, sign-out, sign-up, token refresh, and auth
failure — is silently recorded in the platform's immutable audit trail. No auth event
can occur without generating a corresponding audit record.

**Why this priority**: SOC 2 requires an audit log for all auth events. These records
are a compliance requirement from the first user's sign-up. Missing audit records
would be a certification blocker.

**Independent Test**: Trigger each of the five auth event types. After each, verify
that an audit record exists with the correct event type, required fields, and no PII
beyond the user identifier. Verify that existing audit records cannot be modified.

**Acceptance Scenarios**:

1. **Given** a user successfully signs in, **When** sign-in completes, **Then** an
   audit record exists with: event type `sign_in`, user identifier, timestamp, and
   authentication method (google/linkedin/email)
2. **Given** a sign-in attempt fails, **When** the failure occurs, **Then** an audit
   record exists with: event type `auth_failure`, IP address, failure reason, and
   timestamp — and no user identifier (the user's identity is not yet established)
3. **Given** an audit record has been written, **When** any attempt is made to modify
   it, **Then** the system rejects the modification
4. **Given** any audit record, **When** its content is inspected, **Then** no PII is
   present beyond the user identifier — no email, name, or profile data appears

---

### User Story 7 — Onboarding State Persistence (Priority: P2)

A user mid-onboarding can close their browser, return later, and resume from exactly
where they left off — with all previously entered data still populated.

**Why this priority**: Onboarding can take 5–10 minutes, especially for Lifters.
Progress loss creates friction, drop-off, and a negative first impression of the platform.

**Independent Test**: Complete steps 1–3 of onboarding, close the browser tab. Reopen
the app. The user is returned to step 4 with all step 1–3 data still present in the forms.

**Acceptance Scenarios**:

1. **Given** a user completes step 3 and closes the browser, **When** they return and
   navigate to onboarding, **Then** they resume at step 4 with all previously entered
   data intact
2. **Given** a user navigates backward to a completed step, modifies a field, and
   advances again, **When** the modified step re-renders, **Then** the change is reflected

---

### User Story 8 — Verification Pending State (Priority: P2)

Lifter and Dual users who have completed onboarding can use the platform immediately
in limited read-only mode while their profile awaits human review. They are not in a
dead-end waiting state.

**Why this priority**: The 24–48 hour verification window would be wasted time without
this fallback. Platform engagement and retention require users to be productive from day one.

**Independent Test**: A Lifter completes onboarding. Without any admin action, they can
navigate to the feed and browse in read-only mode. The header shows a status badge.
Attempting to offer a session is blocked.

**Acceptance Scenarios**:

1. **Given** a Lifter has just completed onboarding, **When** the Verification Pending
   screen loads, **Then** it displays the message indicating review takes 24–48 hours
2. **Given** a Lifter is in Verification Pending state, **When** they navigate the
   platform, **Then** they can view Riser content but cannot create or offer sessions
3. **Given** a Lifter is in Verification Pending state, **When** they view the header,
   **Then** a status badge indicating verification is in progress is persistently visible

---

### Edge Cases

- A new user navigates directly to an application page by URL without completing onboarding — the system must redirect them to their current onboarding step
- A user completes consent but closes the browser before selecting a user type — on return, they resume at the type selection step; the consent record is already written
- An auth failure event occurs before any user identity is established — the audit record contains IP address and reason only; no placeholder user identifier is used
- A required field is blank when the user attempts to advance — inline validation blocks step progression with a specific field-level error message
- A Lifter in Verification Pending state attempts to offer a session — the action is blocked with a message explaining that verification must be approved first
- The privacy notice version changes while a user is mid-onboarding — the version recorded in the consent record is the version shown at the time consent was given, not any updated version
- A user who unchecks the consent opt-in or attempts to navigate away from the consent screen without consenting is immediately blocked from progression; the system displays an explanation that consent is required to use the platform, then redirects to the sign-in page. No in-progress data is retained.

---

## Requirements

### Functional Requirements

- **FR-001**: The system MUST display a consent notice before any step that collects personal data; the notice MUST clearly state: what data will be collected, the collection purpose, and the data retention period
- **FR-002**: Consent MUST be captured via an explicit opt-in action that is inactive/unchecked by default; pre-selected or pre-ticked consent is prohibited
- **FR-003**: A consent record MUST be written to persistent storage before any profile data is stored; the record MUST contain: user identifier, collection purpose (`onboarding`), the privacy notice version shown to the user, and a timestamp
- **FR-004**: Users MUST be able to withdraw their onboarding consent via the Settings area after completing onboarding; withdrawal MUST be possible without deleting the account
- **FR-005**: Any user who has not completed onboarding MUST be redirected to their current onboarding step when attempting to access protected application features
- **FR-006**: Every onboarding step MUST display a progress indicator showing the current step number and the total step count for the active path
- **FR-007**: A "Back" navigation control MUST appear on every onboarding step; activating it MUST return the user to the previous step without any data loss on the current step
- **FR-008**: Form field validation MUST run as the user interacts with fields (inline, on field blur) — not only on step submission; each invalid field MUST show a specific, actionable error message
- **FR-009**: All onboarding step data MUST persist across browser close and reopen events for the full duration of the onboarding flow; no previously entered data is lost on return
- **FR-010**: Navigation between steps MUST use a directional slide animation: forward on advance, backward on retreat
- **FR-011**: All onboarding steps MUST render in a full-screen mobile layout with interactive elements meeting touch accessibility minimum size requirements
- **FR-012**: The user type selection step MUST offer exactly three choices: "I want to grow" (Riser path), "I want to give back" (Lifter path), and "Both" (Dual path); this selection is the sole routing decision
- **FR-013**: The Riser path MUST collect in this order: current role and company; career goal with target role and target timeline; current skills and skills to develop (multi-select from the platform skills taxonomy); learning style preference (structured / conversational / hands-on) and session frequency preference
- **FR-014**: The Lifter path MUST collect in this order: current or most recent role and company; expertise areas — industries, functions, and mentoring skills (multi-select); years of professional experience; LinkedIn profile URL (required); bio (100–500 characters with real-time quality indicator); availability preferences (days of week, IANA timezone, maximum sessions per week)
- **FR-015**: The Dual path MUST collect exactly 9 steps (steps 1–9; the consent screen is step 0 and is not counted in the progress total): (1) type selection, (2) current role & company, (3) career goal + target timeline, (4) current and target skills, (5) learning style + session frequency preference, (6) expertise areas, (7) years of experience + LinkedIn URL, (8) bio, (9) summary + submit for verification. Availability preferences are not collected for Dual users — learning preferences at step 5 cover session frequency. Role and company are collected exactly once.
- **FR-016**: The bio field MUST enforce a 100-character minimum and 500-character maximum; a non-blocking quality indicator MUST provide real-time feedback during input
- **FR-017**: All authentication events (sign-in, sign-out, sign-up, token refresh, auth failure) MUST generate an immutable audit record containing: event type, timestamp, user identifier (when the user's identity is established), and authentication method or failure reason; no personally identifiable information beyond the user identifier may appear in audit records
- **FR-018**: All authentication operations within the onboarding flow MUST be performed through the platform's centralised authentication layer; direct integration with external authentication providers is prohibited in onboarding feature code
- **FR-019**: Riser path completion MUST redirect the user to the main application Home screen
- **FR-020**: Lifter and Dual path completion MUST create a verification record with pending status and display the Verification Pending screen
- **FR-021**: Users in Verification Pending state MUST be able to browse the application in read-only Riser mode; a persistent status indicator MUST be visible in the application header

### Key Entities

- **ConsentRecord** (exists from Sprint 1): Legal evidence of informed consent. This sprint creates the first real records with `purpose = onboarding`.
- **User** (exists from Sprint 1): `user_type` field is updated after the type selection step.
- **Profile** (exists from Sprint 1): Populated during onboarding. Requires schema extension to store learning preferences (Riser) and availability preferences (Lifter/Dual) — either as new columns or separate 1:1 records.
- **VerificationStatus** (exists from Sprint 1): Created with `status = pending` at Lifter/Dual path completion.
- **OnboardingState**: Ephemeral client-side record of the current step index, the selected path (riser/lifter/dual), and all step data entered so far. Persisted locally until onboarding completion, then discarded.
- **AuditLog** (exists from Sprint 1): This sprint extends the `action` enum with auth event types: `SIGN_IN`, `SIGN_OUT`, `SIGN_UP`, `TOKEN_REFRESH`, `AUTH_FAILURE`.
- **LearningPreferences** (new): Riser-specific session style and frequency preferences. Belongs to a single User/Profile.
- **AvailabilityPreferences** (new): Lifter/Dual days of week, timezone, and session capacity preferences. Belongs to a single User/Profile.

---

## Success Criteria

### Measurable Outcomes

- **SC-001**: Zero profile data records (role, goals, skills, bio, availability) exist for any user who has not completed the consent step — verified by automated tests that attempt profile writes without a consent record and confirm rejection via the consent write-gate established in Sprint 1
- **SC-002**: 100% of authentication events (all five types) generate a corresponding audit record — verified by automated integration tests covering each event type. For adapter-side events (`AUTH_FAILURE`), the record is written within the same DB operation as the auth failure. For webhook-delivered events (`SIGN_IN`, `SIGN_OUT`, `SIGN_UP`, `TOKEN_REFRESH`), the record is written by the Clerk webhook handler and confirmed present in the audit trail within the same test transaction (webhook handler called synchronously in tests via direct invocation, bypassing async delivery).
- **SC-003**: All onboarding step data for all three paths (Riser, Lifter, Dual) is fully recoverable after a simulated browser close and reopen — verified by automated persistence tests
- **SC-004**: Inline validation catches 100% of invalid field submissions before a user reaches the summary step — no invalid data is accepted by the backend on onboarding completion
- **SC-005**: The Verification Pending screen loads within 3 seconds of Lifter/Dual path submission on a simulated 4G India mobile connection
- **SC-006**: All five authentication event types produce audit records containing only permitted fields (event type, timestamp, user identifier where applicable, method/reason) with no PII leakage — verified by schema-level assertion tests

---

## Assumptions

- Clerk authentication is already complete before the onboarding flow is entered; this sprint handles post-auth profile setup, not the sign-in/sign-up UI itself
- The platform's centralised auth layer (established in Sprint 1) is the only permitted interface for authentication operations in onboarding feature code; no exceptions
- The privacy notice version for this sprint is "1.0.0" — stored as a constant in the shared constants library; this string is written to all new onboarding consent records
- LinkedIn profile URL is a **required** field for Lifters and Dual users; the summary step cannot be submitted without it; format is validated against a standard LinkedIn profile URL pattern (e.g., `https://linkedin.com/in/*`)
- Inline form validation fires on field blur (focus lost), not on every keystroke, to avoid overly aggressive feedback during typing
- Timezone selection uses the IANA timezone database (e.g., `Asia/Kolkata`); no custom format
- The bio quality indicator in this sprint is a client-side heuristic (character count tiers, simple word diversity check); AI-powered bio scoring is deferred to a later sprint
- The skills taxonomy source is the 50-skill MVP list in the shared constants library established in Sprint 1; no additions to the taxonomy are in scope for this sprint
- Onboarding state is persisted in browser localStorage, keyed by the authenticated user's identifier; it is cleared on successful onboarding completion
- The "Back" button on the consent screen (step 0) navigates to the sign-in/sign-up page (exits the onboarding flow pre-consent)
- Learning preferences and availability preferences require new fields or tables beyond the Sprint 1 schema; the exact schema extension is a planning decision
- Auth failure audit records use the request IP address as the only available identifier; IP addresses in this context are not treated as PII for audit logging purposes
- Lifter/Dual profile verification is performed by an admin in a later sprint; this sprint only creates the pending verification record and the read-only browsing experience
- The Dual path step sequence and total count were clarified on 2026-04-17 (see Clarifications section)

---

## Clarifications

### Session 2026-04-17

- Q: What happens when a user unchecks the consent opt-in or attempts to leave the consent screen without consenting? → A: Immediately block progression, display an explanation that consent is required to use the platform, then redirect to the sign-in page. No in-progress data is retained. (Option A)
- Q: What is the correct ordered step sequence and total step count for the Dual path? → A: 9 numbered steps (steps 1–9); the consent screen is step 0 and is excluded from the progress total. Ordered: (1) type selection, (2) role & company, (3) career goal + timeline, (4) skills, (5) learning preferences, (6) expertise areas, (7) years + LinkedIn, (8) bio, (9) summary. Availability preferences are omitted from the Dual path — learning preferences at step 5 cover session frequency. (Option A)
