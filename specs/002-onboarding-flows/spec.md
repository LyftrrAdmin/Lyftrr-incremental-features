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

A growth-focused professional completes a 5-screen onboarding flow (after consent and
role selection) capturing their career context, goals, skills, industry, and learning
preferences. After confirming their summary, they are taken directly to the AI trajectory
generation loading screen and can use the platform immediately.

**Why this priority**: The Riser path is the simplest complete path — no verification
required, immediate access granted. It unblocks the broadest user segment first.

**Independent Test**: A Riser completes all screens (consent → type → role/company with
optional resume upload → career aspiration with career ambition field → current skills +
industry/function → learning style → summary → trajectory generation). After confirming,
the trajectory generation loading screen appears. Profile has all submitted data. "Skills
to develop" does NOT appear in the onboarding flow.

**Acceptance Scenarios**:

1. **Given** a Riser is on Screen A (current role), **When** they upload a PDF/DOCX
   resume, **Then** the parser auto-fills current role, company, and current skills with
   a "From Resume" indicator on each field; if parsing fails, a toast notifies the user
   and fields remain manually editable
2. **Given** a Riser is on Screen A and has signed in with LinkedIn, **When** the step
   renders, **Then** the current role and company fields are pre-filled from the LinkedIn
   profile and the resume upload zone is de-emphasised
3. **Given** a Riser enters their career aspiration (Screen B), **When** they open the
   screen, **Then** an optional career ambition free-text field is displayed alongside
   the target role tag chips and timeline selector
4. **Given** a Riser is on the skills step (Screen C), **When** they interact with the
   step, **Then** they select from a grid of current skill tags, then select their
   industry and professional function from curated dropdowns; no "skills to develop"
   selector is present
5. **Given** a Riser reaches the summary step and confirms, **When** submission
   completes, **Then** their profile is saved and they are redirected to the trajectory
   generation loading screen (not the Home screen directly)
6. **Given** a Riser presses the back button on step 4, **When** they return to step 3,
   **Then** all data entered on step 3 is still present in the form

---

### User Story 4 — Lifter Onboarding (Priority: P1)

An experienced professional completes a multi-screen onboarding flow capturing their
professional background, accomplishments, expertise areas, service offerings, and bio.
After submitting, they enter a Verification Pending state and can immediately browse
the platform in read-only mode while awaiting human review.

**Why this priority**: Lifter onboarding is required before any Lifter can offer
mentoring. The accomplishments and service offerings steps are critical to Riser
discovery and booking intent.

**Independent Test**: A Lifter completes all screens (consent → type → background →
accomplishments → expertise areas → service offerings → availability → bio → summary).
After submitting, the Verification Pending screen is shown. A verification record with
"pending" status exists. At least one `service_offerings` row exists in the DB for the
Lifter.

**Acceptance Scenarios**:

1. **Given** a Lifter is on the Accomplishments step (Screen D), **When** the step
   renders, **Then** they can enter free-text key achievements, select from pre-prompted
   accomplishment tags (with a custom text input for unlisted ones), and add certifications
   from pre-filled tag chips or a custom text input
2. **Given** a Lifter is on the Service Offerings step, **When** they create an offering,
   **Then** they must provide a title (required), category (chip from: Career Coaching,
   Interview Prep, Skill Building, Resume Review, Mock Interview), duration, price, and
   description; delivery format is also selectable; they can add multiple offerings
3. **Given** a Lifter adds a second service offering, **When** they save it, **Then**
   both offerings appear in the offerings list and both are persisted; the data model
   supports multiple offerings per Lifter
4. **Given** a Lifter is on the bio step and types fewer than 100 characters, **When**
   the field loses focus, **Then** an inline validation message indicates the bio is
   too short
5. **Given** a Lifter types between 100 and 500 characters in the bio field, **When**
   typing, **Then** the bio quality indicator updates in real time (non-blocking guidance)
6. **Given** a Lifter reaches the summary step and submits, **When** submission
   completes, **Then** a verification record with "pending" status is created, service
   offerings rows are written to the DB, and the Verification Pending screen is displayed
7. **Given** a Lifter is in Verification Pending state, **When** they navigate the
   application, **Then** they see Riser content in read-only mode and a status badge
   is visible in the header

---

### User Story 5 — Dual User ("Both") Onboarding (Priority: P1)

A professional who both wants to grow and give back selects "Both" at role selection
and is routed through the full Riser onboarding first. On Riser onboarding completion,
the Lifter onboarding flow is automatically triggered. Shared data (role, company) is
pre-filled in the Lifter flow from the already-completed Riser profile. The Lifter flow
ends at Verification Pending.

**Why this priority**: Dual users are a high-value segment. The sequential approach
avoids a custom merged flow that would diverge from the individually-maintained Riser
and Lifter flows — reducing maintenance surface and ensuring both flows stay current as
they evolve.

**Independent Test**: A "Both" user completes the full Riser onboarding flow. After the
Riser summary confirmation, the system automatically routes them to Lifter onboarding
with role/company pre-filled. On Lifter submission, a verification record exists with
"pending" status. The Riser profile AND all Lifter data (background, accomplishments,
expertise, service offerings) are both written to the DB for the same user.

**Acceptance Scenarios**:

1. **Given** a user selects "Both" at role selection, **When** they advance, **Then**
   the full Riser onboarding flow begins (same screens and steps as a standalone Riser)
2. **Given** a "Both" user completes the Riser summary and confirms, **When** submission
   completes, **Then** the system automatically navigates to the Lifter onboarding flow
   start with role and company pre-filled from the completed Riser profile; a banner
   communicates "Almost there — now set up your Lifter profile"
3. **Given** a "Both" user is in the Lifter onboarding flow, **When** they reach the
   Background step, **Then** current role and company are pre-filled (editable); the
   Lifter flow includes all Lifter steps: background, accomplishments, expertise areas,
   service offerings, availability, bio, summary
4. **Given** a "Both" user completes the Lifter flow and submits, **When** submission
   completes, **Then** a verification record with "pending" status is created and the
   Verification Pending screen is shown; a note prompts them to explore the platform
   as a Riser while waiting for Lifter verification
5. **Given** a "Both" user closes the app after completing Riser onboarding but before
   completing Lifter onboarding, **When** they return, **Then** the Lifter onboarding
   flow resumes at the step where they left off; Riser onboarding is already complete
6. **Given** a Riser who has already completed onboarding is on their home dashboard,
   **When** they see the "Expand your impact — become a Lifter" prompt and click it,
   **Then** the full Lifter onboarding flow begins with current role and company pre-filled
   from their existing Riser profile (fields remain editable); on Lifter onboarding
   submission, the user's `user_type` is updated to `both`, a verification record is
   created with pending status, and the Verification Pending screen is shown (v2 story #32)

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

As a Lifter (or Dual user) who has just completed onboarding, I want to see a clear
verification status screen and be able to use the platform immediately in read-only
mode, so that I know my profile is being reviewed, understand what to expect next, and
can start exploring LYFTRR's community and content without feeling blocked while waiting
for approval. (Addresses v2 story #11 — Lifter Step 3/3.)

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
- **FR-011**: All onboarding steps MUST render in a full-screen mobile layout with interactive elements meeting a minimum touch target size of 44×44px (WCAG 2.1 AA Success Criterion 2.5.5); all onboarding pages MUST achieve a Lighthouse accessibility score ≥ 95 (Constitution IV)
- **FR-012**: The user type selection step MUST offer exactly three choices: "I want to grow" (Riser path), "I want to give back" (Lifter path), and "Both" (Dual path); this selection is the sole routing decision
- **FR-013**: The Riser path MUST collect in this order: (Screen A) current role, company, and years of experience — with a resume upload zone (PDF/DOCX) prominently displayed; on successful parse, role/company/skills are auto-filled with a "From Resume" indicator; on failure, a toast is shown and manual entry continues; LinkedIn sign-in pre-fills role and company; (Screen B) career aspiration — target role (tag chips + free text), optional career ambition free-text field, and preferred timeline; (Screen C) current skills (tag grid, multi-select) and industry + professional function (curated dropdowns); **no "skills to develop" selector** — skill gap analysis is performed by the AI trajectory engine automatically; (Screen D) learning style preference (structured / conversational / hands-on) and session frequency preference; (Screen E) summary for review and submission
- **FR-014**: The Lifter path MUST collect in this order: (Screen A) current or most recent role, company, and years of experience; (Screen D) accomplishments — key achievements (free-text), accomplishments (pre-prompted tags + custom text input), and certifications (pre-filled tag chips + custom text input); (Screen E) expertise areas — up to 5 primary expertise areas (hard cap), industries (multi-select, same taxonomy as Riser), and advisory functions; (Screen F) service offerings — Lifter creates one or more named packages each with: title (required), category (chip: Career Coaching, Interview Prep, Skill Building, Resume Review, Mock Interview), duration, price, description, and delivery format; the data model MUST support multiple offerings per Lifter; (Screen G) availability preferences (days of week, IANA timezone, maximum sessions per week); (Screen H) bio (100–500 characters with real-time quality indicator); LinkedIn profile URL (required); (Screen I) summary for review and submission for verification
- **FR-015**: The "Both" path MUST be sequential, NOT a merged path: (Phase 1) the user completes the full Riser onboarding flow (FR-013 steps in order) exactly as a standalone Riser would; on Riser summary confirmation, the system automatically navigates to (Phase 2) the full Lifter onboarding flow (FR-014 steps in order) with current role and company pre-filled from the completed Riser profile (fields remain editable); the Lifter flow ends at Verification Pending (FR-020). If the user closes the app between Phase 1 and Phase 2, Phase 1 completion state is preserved and Phase 2 resumes from the last saved Lifter step on return.
- **FR-016**: The bio field MUST enforce a 100-character minimum and 500-character maximum; a non-blocking quality indicator MUST provide real-time feedback during input
- **FR-017**: All authentication events (`sign_in`, `sign_out`, `sign_up`, `token_refresh`, `auth_failure`) MUST generate an immutable audit record containing: event type, timestamp, user identifier (when the user's identity is established), and authentication method or failure reason; no personally identifiable information beyond the user identifier may appear in audit records
- **FR-018**: All authentication operations within the onboarding flow MUST be performed through the platform's centralised authentication layer; direct integration with external authentication providers is prohibited in onboarding feature code
- **FR-019**: Riser path completion MUST redirect the user to the trajectory generation loading screen (`/rise/loading`)
- **FR-020**: Lifter and Dual path completion MUST create a verification record with pending status and display the Verification Pending screen
- **FR-021**: Users in Verification Pending state MUST be able to browse the application in read-only Riser mode; a persistent status indicator MUST be visible in the application header
- **FR-022**: A Riser who has fully completed onboarding MUST be able to trigger Lifter onboarding from their home dashboard via a "Become a Lifter" prompt; the Lifter onboarding flow MUST pre-fill current role and company from the existing Riser profile (fields remain editable); on Lifter submission, the user's `user_type` MUST be updated to `both` and a verification record MUST be created with `pending` status (v2 story #32). **Cross-spec dependency**: the `BecomeLifterPrompt` component is implemented in this spec (T107) but its wiring into the home dashboard is owned by spec 003 (Home Dashboard & Rise Page)

### Key Entities

- **ConsentRecord** (exists from Sprint 1): Legal evidence of informed consent. This sprint creates the first real records with `purpose = onboarding`.
- **User** (exists from Sprint 1): `user_type` field is updated after the type selection step. For "Both" users, `onboarding_phase` tracks whether Riser phase (phase 1) or Lifter phase (phase 2) is in progress.
- **Profile** (exists from Sprint 1): Populated during onboarding. Extended with: `industry` (Riser), `professional_function` (Riser), `career_ambition` (Riser, optional free-text), `resume_parsed` (boolean, Riser), `key_achievements` (Lifter, text), `certifications` (Lifter, JSONB array). `skills_to_develop` is NOT populated during onboarding — it is AI-generated by the trajectory engine post-onboarding.
- **VerificationStatus** (exists from Sprint 1): Created with `status = pending` at Lifter/Dual path completion.
- **OnboardingState**: Ephemeral client-side record of the current step index, the active path (`riser` | `lifter` | `both_riser_phase` | `both_lifter_phase`), and all step data entered so far. Persisted locally until onboarding completion, then discarded.
- **AuditLog** (exists from Sprint 1): This sprint extends the `action` enum with auth event types: `sign_in`, `sign_out`, `sign_up`, `token_refresh`, `auth_failure` (lowercase snake_case; matches spec 007 audit log convention — both specs extend the same DB enum).
- **LearningPreferences** (new): Riser-specific session style and frequency preferences. Belongs to a single User/Profile.
- **AvailabilityPreferences** (new): Lifter-specific days of week, timezone, and session capacity preferences. Belongs to a single User/Profile.
- **ServiceOffering** (new): One or more named service packages created by a Lifter during onboarding. Fields: `id`, `lifter_id` (FK → users), `title` (required), `category` (enum), `duration_minutes`, `price_inr`, `description`, `delivery_format`, `is_active`. Multiple rows per Lifter from day one — single-record model is not acceptable.

---

## Success Criteria

### Measurable Outcomes

- **SC-001**: Zero profile data records (role, goals, skills, bio, availability) exist for any user who has not completed the consent step — verified by automated tests that attempt profile writes without a consent record and confirm rejection via the consent write-gate established in Sprint 1
- **SC-002**: 100% of authentication events (all five types) generate a corresponding audit record — verified by automated integration tests covering each event type. For adapter-side events (`auth_failure`), the record is written within the same DB operation as the auth failure. For webhook-delivered events (`sign_in`, `sign_out`, `sign_up`, `token_refresh`), the record is written by the Clerk webhook handler and confirmed present in the audit trail within the same test transaction (webhook handler called synchronously in tests via direct invocation, bypassing async delivery).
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
- `skills_to_develop` is NOT a user-entered field at any point in onboarding; it is derived by the Sprint 6 AI trajectory engine from the user's current skills and target role; any existing DB column for `skills_to_develop` is populated by the AI, never by onboarding form submission
- The resume parser (Sprint 2) handles common PDF/DOCX CV formats; edge cases gracefully fall back to manual entry; parser accuracy is not a success criterion for this sprint — graceful fallback is
- The key achievements character limit for Lifters is not defined by the CSV and is treated as a product decision; the default for this sprint is 1000 characters
- The service offering category list is fixed for Sprint 2: Career Coaching, Interview Prep, Skill Building, Resume Review, Mock Interview; additional categories are a product decision deferred to a later sprint
- Platform fee display and net earnings calculation for service offerings are handled post-onboarding in the payout setup flow (PI 4); they are NOT shown during onboarding
- Onboarding state is persisted in browser localStorage, keyed by the authenticated user's identifier; it is cleared on successful onboarding completion
- The "Back" button on the consent screen (step 0) navigates to the sign-in/sign-up page (exits the onboarding flow pre-consent)
- Learning preferences and availability preferences require new fields or tables beyond the Sprint 1 schema; the exact schema extension is a planning decision
- Auth failure audit records use the request IP address as the only available identifier; IP addresses in this context are not treated as PII for audit logging purposes
- Lifter/Dual profile verification is performed by an admin in a later sprint; this sprint only creates the pending verification record and the read-only browsing experience
- The Dual path step sequence and total count were clarified on 2026-04-17 (see Clarifications section)

---

## Clarifications

### Session 2026-04-20 (Alignment fixes — source of truth: docs/user-stories-phase-1-revised.csv)

- Q: Does Screen A (Riser current role step) include a resume upload? → A: Yes. A resume upload zone (PDF/DOCX) is prominently displayed at the top of Screen A for non-LinkedIn users. On successful parse, the parser extracts role, company, and skills and auto-fills matching fields with a "From Resume" indicator. On failure, a fallback toast notifies the user and all fields remain manually editable.
- Q: Is there a free-text career ambition field in Riser onboarding? → A: Yes. Screen B (Career Aspiration) includes an optional free-text "Career Ambition" field with a placeholder example. The career aspiration step now collects: target role (tag chips + free text), career ambition free-text (optional), and preferred timeline.
- Q: Should "skills to develop" be collected from the user during Riser onboarding? → A: No. The AI trajectory engine performs skill gap analysis automatically from the user's current skills and target role. "Skills to develop" is NOT a user-entered field — it is AI-generated. Riser onboarding collects current skills, industry, and professional function. The former "skills to develop" multi-select is removed from all onboarding flows.
- Q: Does the Lifter onboarding flow include an Accomplishments step? → A: Yes. A dedicated Accomplishments step (Screen D) exists between Background and Expertise. It captures: key achievements (free-text), accomplishments (pre-prompted tags + custom text input), and certifications (tappable pre-filled tags + custom text input).
- Q: Does Lifter onboarding include a Service Offerings step? → A: Yes. Lifters create one or more named service offerings (Topmate-style builder) with: title (required free-text), category (chip selection from predefined list: Career Coaching, Interview Prep, Skill Building, Resume Review, Mock Interview), duration, price, description, and delivery format. Platform fee display is deferred to post-onboarding payout setup (PI 4). The data model MUST support multiple offerings per Lifter from day one.
- Q: How does the "Both" role flow work — merged path or sequential? → A: Sequential. Selecting "Both" routes the user through the full Riser onboarding first. On Riser onboarding completion, Lifter onboarding is automatically queued and triggered. The two flows are independent; shared data (role, company) is pre-filled in the Lifter flow from the already-completed Riser profile. The combined 9-step merged Dual path is replaced by this sequential approach. Lifter onboarding still ends at Verification Pending regardless of the "Both" entry path.

### Session 2026-04-17

- Q: What happens when a user unchecks the consent opt-in or attempts to leave the consent screen without consenting? → A: Immediately block progression, display an explanation that consent is required to use the platform, then redirect to the sign-in page. No in-progress data is retained. (Option A)
- Q: What is the correct ordered step sequence and total step count for the Dual path? → A: SUPERSEDED by 2026-04-20 clarification. The Dual ("Both") path is now sequential: full Riser flow first, then full Lifter flow triggered automatically on Riser completion. The merged 9-step path is replaced. See 2026-04-20 clarifications above.

### Session 2026-04-23 (Track B — v2 reconciliation)

- Q: Should the Consent Gate (User Story 1) appear as a v2 CSV user story? → A: No. The Consent Gate is a legal compliance requirement under DPDP Act 2023, not a product feature expressed in user terms. It is treated as compliance infrastructure and remains in this spec as Story 1. It is intentionally absent from v2 CSV. A note to this effect has been added to `USER_STORIES_V2_RUNBOOK.md`.
- Q: Should v2 story #32 (Lifter Onboarding Prompt on Riser Dashboard) be a standalone spec story or a scenario in Story 5? → A: Scenario in Story 5 (D2, resolved 2026-04-23). Added as Scenario 6: a Riser on the home dashboard can trigger Lifter onboarding from a "Become a Lifter" prompt; the flow pre-fills role/company from the Riser profile; on completion, `user_type` becomes `both`. FR-022 added.
- Q: What is the intended "so that" clause for v2 story #11 (Lifter Step 3/3 — Verification Status)? → A: "so that I know my profile is being reviewed, understand what to expect next, and can start exploring LYFTRR's community in read-only mode without being blocked while waiting for approval." Story 8 description updated to reflect this user intent (D3, resolved 2026-04-23).
