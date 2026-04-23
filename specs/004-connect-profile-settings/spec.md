# Feature Specification: Connect Page, Profile Pages, and Settings

**Feature Branch**: `spec-kit/v2`  
**Created**: 2026-04-17  
**Status**: Draft  
**Sprint**: 4

## Overview

Three interconnected features that make the LYFTRR platform social and configurable. The **Connect page** enables Risers to discover and request sessions with verified Lifter experts, and allows all users to view their professional network. The **Profile pages** give every user a public-facing identity and a private editable view. The **Settings page** puts users in full control of their account, career data, communication preferences, privacy, and data rights — including GDPR and India DPDP Act 2023 compliance flows.

---

## Clarifications

### Session 2026-04-23 (v2 reconciliation — Track E)

- Q: Is the Connect page a full working feature in PI 1, or a PI-1 shell/placeholder? → A: Full working feature — confirmed PI 1. v2 CSV (originally missing Connect rows) updated on 2026-04-23 to add all 8 spec 004 stories as rows 30–37. Spec 004 Story 1 (Riser Discovers Lifter Experts) is the full expert discovery flow, not a shell.
- Q: Are Network tabs (Lifter's Risers Helped + Riser's Peer view, Stories 4 and 5) confirmed PI 1 scope? → A: Yes — confirmed PI 1. Added to v2 CSV as rows 33–34.
- Q: Should Data Rights (Story 8 — download, delete, withdraw consent) appear in the v2 CSV? → A: Yes — mandatory for DPDP Act 2023 compliance. Added to v2 CSV as row 37. Spec 004 Story 8 is unchanged.

### Session 2026-04-17

- Q: Should Dual users be discoverable as mentors on the Connect Experts tab alongside Lifters? → A: Yes — Dual users appear in the Experts grid with a "Dual" user type badge; only `user_type = 'riser'` users are excluded from the expert grid.
- Q: Are new npm packages permitted in Sprint 4 for UI components (file upload, filters, settings forms)? → A: Up to 2 new lightweight production packages are permitted (each < 20 KB gzipped), provided their combined bundle impact keeps the total initial bundle ≤ 500 KB. Bundle impact must be explicitly tracked in the plan.
- Q: Where are NotificationPreferences and PrivacySettings stored — separate tables or a combined table? → A: A single combined `user_settings` table (one row per user) stores all notification preference and privacy setting columns; created with defaults at account creation time.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Riser Discovers Lifter and Dual Experts (Priority: P1)

A Riser visits `/connect`, lands on the Experts tab, searches for Lifters and Dual users matching their career goals, filters by industry and availability, and clicks "Request Session" on a suitable expert card.

**Why this priority**: Expert discovery is the core user acquisition loop for Risers. Without it, Risers cannot find Lifters and the platform's core value proposition — high-quality mentoring — is unreachable. All other connect/profile features depend on this being functional first.

**Independent Test**: Seed 10 Lifter profiles (mix of verified/unverified, different industries and expertise). Sign in as a Riser, navigate to `/connect`, apply filters, verify cards render and "Request Session" CTA is present.

**Acceptance Scenarios**:

1. **Given** a Riser on `/connect`, **When** the page loads, **Then** the "Experts" tab is active by default and shows a grid of expert cards featuring Lifters and Dual users.
2. **Given** 10 seeded experts (Lifters and Dual users), **When** the Riser searches by keyword "product", **Then** only experts with matching name, role, company, or expertise tags appear.
3. **Given** filter "Industry: Fintech" applied, **When** results render, **Then** all shown cards have Fintech in their expertise tags.
4. **Given** sort "Best Match" selected, **When** cards render, **Then** they are ordered by descending match % (client-side computed).
5. **Given** a Lifter with `verification_status = 'approved'`, **When** their card is shown, **Then** a green checkmark verification badge is visible on the card.
6. **Given** a Lifter with `verification_status` not `'approved'`, **When** their card is shown, **Then** no verification badge is visible.
7. **Given** a Riser clicks "Request Session" on an expert card, **Then** they are navigated to the session request flow (Sprint 5 scope — in Sprint 4 the CTA navigates to the Lifter's public profile).

---

### User Story 2 — User Edits Their Own Profile (Priority: P2)

A user visits `/profile`, sees their complete profile, and makes edits to their bio, skills, and avatar. Changes save immediately and are reflected on their public profile.

**Why this priority**: A complete, accurate profile is required before meaningful matching can occur. Risers need to declare their current skills and goals; Lifters need to declare their expertise and availability. Without editable profiles, match quality is zero.

**Independent Test**: Sign in as any seeded user, navigate to `/profile`, edit bio text, click save, verify the updated bio is shown immediately without page reload.

**Acceptance Scenarios**:

1. **Given** any user on `/profile`, **When** the page loads, **Then** their header (avatar, name, role, company, user type badge), bio, skills, achievement shelf, and activity feed are all visible.
2. **Given** a user clicks "Edit" on their bio, **When** they type new text and save, **Then** the bio updates without a full page reload and the new text is persisted.
3. **Given** a user updates their skills (adds "Python", removes "SQL"), **When** they save, **Then** the skills section reflects the new list and `profiles.current_skills` is updated.
4. **Given** a user uploads a new avatar image, **When** the upload completes, **Then** the new avatar is shown in the header and in all places the user's avatar appears.
5. **Given** a Lifter on `/profile`, **When** the page loads, **Then** they additionally see: expertise areas (editable), availability schedule, verification status badge, total sessions given, and lives impacted.
6. **Given** a user has earned 3 badges, **When** they view their profile, **Then** all 3 badges are displayed on the achievement shelf.
7. **Given** a user views their activity feed, **When** the page loads, **Then** the last 20 activity events are shown (sessions, milestones, level-ups) in reverse chronological order.

---

### User Story 3 — User Views a Public Profile (Priority: P3)

Any authenticated user can view another user's public profile at `/profile/:username`. The public profile is read-only and only shows information the profile owner has set to "public" in their Privacy settings.

**Why this priority**: Public profiles are needed for social credibility — Risers need to evaluate Lifters before requesting sessions, and Lifters want to maintain a professional presence. This is a prerequisite for trust in the platform.

**Independent Test**: Seed a Lifter with a public username. Navigate to `/profile/lifter-username` as a Riser. Verify the profile displays public information only and shows no edit controls.

**Acceptance Scenarios**:

1. **Given** a valid username at `/profile/:username`, **When** an authenticated user visits, **Then** the public profile renders with the owner's public fields (name, role, company, bio, public skills) and no edit controls.
2. **Given** a profile with Privacy setting "connections only", **When** a non-connected user visits `/profile/:username`, **Then** they see a limited view ("Connect to see full profile") rather than full details.
3. **Given** a Lifter's public profile, **When** viewed by any authenticated user, **Then** their verification badge (if approved), expertise areas, and total sessions are visible.
4. **Given** an invalid or non-existent username, **When** navigating to `/profile/:username`, **Then** a "Profile not found" page is shown (HTTP 404).

---

### User Story 4 — Lifter Views Network (Risers Helped) (Priority: P4)

A Lifter visits `/connect` and switches to the Network tab to see all Risers they have helped (completed at least one session with). Each Riser is shown as a connection card with shared skills highlighted.

**Why this priority**: The Network tab gives Lifters a sense of impact and ongoing relationships. It reinforces the "Lifter" identity — seeing the Risers you've helped is motivating and drives return engagement.

**Independent Test**: Seed a Lifter who has completed sessions with 3 Risers. Sign in as the Lifter, navigate to `/connect` → Network tab, verify 3 connection cards appear.

**Acceptance Scenarios**:

1. **Given** a Lifter with 3 completed sessions (3 different Risers), **When** they view the Network tab, **Then** 3 connection cards are shown.
2. **Given** a connection card, **When** rendered, **Then** it shows: Riser avatar, name, role, and shared skills highlighted (skills in common between Lifter and Riser).
3. **Given** a Lifter with no completed sessions, **When** they view the Network tab, **Then** a friendly empty state message "No connections yet — your Risers will appear here after your first session" is shown.

---

### User Story 5 — Riser Views Network (Peers) (Priority: P5)

A Riser visits `/connect` and switches to the Network tab to see peers with similar career trajectories (5-signal peer matching). Peer cards show shared skills and trajectory overlap.

**Why this priority**: Peer connections create a community dimension for Risers. Seeing others on similar paths reduces isolation and encourages collaborative learning. Lower priority than Lifter discovery but important for engagement.

**Independent Test**: Seed 5 Riser users with overlapping skills and similar goal roles. Sign in as one Riser, navigate to `/connect` → Network tab, verify at least 3 peer cards appear (excluding the signed-in user themselves).

**Acceptance Scenarios**:

1. **Given** a Riser with goal role "Product Manager" and current skills ['sql', 'communication'], **When** they view the Network tab, **Then** peers with similar goal roles or overlapping skills are shown (sorted by match signal score descending).
2. **Given** a Riser peer card, **When** rendered, **Then** it shows: avatar, name, current role, and shared skills highlighted.
3. **Given** a Riser with no peers found, **When** they view the Network tab, **Then** an empty state message "No peers found yet — check back as more Risers join" is shown.

---

### User Story 6 — User Updates Account and Career/Expertise Settings (Priority: P6)

A user visits `/settings` and updates their account details (username, avatar), Career section (Riser: current role, goal role, skills), or Expertise section (Lifter/Dual: expertise areas, bio, availability).

**Why this priority**: Settings are the control centre for profile data that feeds into matching and trajectory computation. Users must be able to correct mistakes from onboarding and update their profile as they grow.

**Independent Test**: Sign in as a Riser, navigate to `/settings` → Career section, change goal role, save. Verify the updated goal role is reflected on their profile and in the trajectory data.

**Acceptance Scenarios**:

1. **Given** a user on `/settings` Account section, **When** they update their username and save, **Then** the change is persisted and their public profile URL updates to `/profile/:newUsername`.
2. **Given** a Riser on `/settings` Career section, **When** they update their current role and add a new skill, **Then** `profiles.current_skills` and the career trajectory `current_role` are updated.
3. **Given** a Lifter on `/settings` Expertise section, **When** they update their availability (e.g., add Monday 9–12 AM), **Then** the new availability slot is saved and visible on their public profile.
4. **Given** a Dual user on `/settings`, **When** they view the page, **Then** both Career and Expertise sections are visible.
5. **Given** a username already taken, **When** a user attempts to save it in Account settings, **Then** real-time validation shows "Username not available" before the save is submitted.

---

### User Story 7 — User Manages Notifications and Privacy (Priority: P7)

A user visits `/settings` → Notifications section and configures their communication preferences (per-category toggles, quiet hours, digest). They also configure their Privacy settings (profile visibility, stat visibility).

**Why this priority**: Notification preferences prevent user churn from alert fatigue. Privacy settings are legally required for GDPR/DPDP compliance. Together they make the platform respectful and trustworthy.

**Independent Test**: Sign in as any user, navigate to `/settings` → Notifications, toggle "Match suggestions" OFF, save. Verify the preference is stored. Navigate to Privacy, set profile to "connections only", save, verify the change is persisted.

**Acceptance Scenarios**:

1. **Given** a user on the Notifications section, **When** they toggle "Session reminders" OFF and save, **Then** the preference is stored and no session reminder notifications are sent for future sessions.
2. **Given** a user configuring quiet hours (e.g., 10 PM – 7 AM), **When** saved, **Then** no notifications are sent during the configured quiet window.
3. **Given** a user on the Privacy section, **When** they set profile visibility to "connections only" and save, **Then** their public profile at `/profile/:username` shows a limited view to non-connected users.

---

### User Story 8 — User Exercises Data Rights (Download, Delete, Withdraw Consent) (Priority: P8)

A user visits `/settings` → Data & Privacy and can: (a) download all their data as a JSON file, (b) delete their account with full PII removal, or (c) withdraw their consent record.

**Why this priority**: GDPR Article 17 (right to erasure) and India DPDP Act 2023 (Section 12 — right to erasure, Section 13 — right to data portability) mandate these capabilities. Non-compliance is a legal blocker. This is the lowest UI priority but the highest compliance priority.

**Independent Test**: Sign in as a test user with seeded activity, navigate to `/settings` → Data & Privacy, click "Download my data", verify a JSON file is downloaded containing user profile, sessions, and activity feed data.

**Acceptance Scenarios**:

1. **Given** a user clicks "Download my data", **When** the export is triggered, **Then** a JSON file is downloaded containing: profile, consent_records, sessions (anonymised if shared), activity_feed — all fields encrypted-at-rest are included in plaintext in the user's own export.
2. **Given** a user initiates "Delete my account" and types the confirmation phrase, **When** confirmed, **Then**: user record is deleted, profile is deleted, consent_records deleted, activity_feed deleted, sessions with no counterparty deleted, sessions with counterparty anonymised (Riser/Lifter name → "Deleted User"), an `audit_log` entry is written with `action = 'account_deleted'`, and the user is signed out.
3. **Given** a user with active or pending sessions, **When** they attempt to delete their account, **Then** the system blocks deletion and shows a message: "You have pending sessions — please complete or cancel them before deleting your account."
4. **Given** a user clicks "Withdraw consent", **When** confirmed, **Then** `consent_records.withdrawn_at` is set to the current timestamp, the user is signed out, and shown a message explaining their account is suspended pending re-consent.
5. **Given** a user clicks "Withdraw consent", **Then** an `audit_log` entry is written with `action = 'consent_withdrawn'`, `entity_type = 'consent_record'`, `actor_user_id = <user_id>`.

---

### Edge Cases

- What if a user uploads an avatar that exceeds the maximum file size? → Upload is rejected with a clear error message ("Image must be under 5 MB"); the current avatar is not changed.
- What if a username chosen in Account settings is already taken? → Real-time validation (on blur) shows "Username not available" before save is attempted; save button remains disabled until a unique username is entered.
- What if an expert's (Lifter or Dual user) profile visibility is "connections only" but a non-connected Riser finds their card on the Connect Experts tab? → Experts with "connections only" visibility are excluded from the Experts tab grid for non-connected users.
- What if the data export generates for a user with no activity? → A valid JSON is still returned with empty arrays for `sessions` and `activityFeed`; profile data is always included.
- What if account deletion is triggered but the user has one or more sessions in PENDING or SCHEDULED state? → Deletion is blocked; user is told to resolve active sessions first.
- What if a Riser views the Connect Experts tab on mobile? → Grid switches to a single-column layout; search and filter controls collapse into a filter drawer.
- What if the Network tab has no data for a new user? → Empty state is shown for both Lifter (no Risers helped yet) and Riser (no peers yet) with encouraging copy.
- What if a user navigates to `/profile/:username` for their own username? → They are redirected to `/profile` (the editable "My Profile" view).
- What if a Dual user opens Settings? → Both Career and Expertise sections are visible and independently editable.
- What if "withdraw consent" leaves the user's session active? → Immediate sign-out is triggered server-side by invalidating the Clerk session token.

---

## Requirements *(mandatory)*

### Functional Requirements

**Connect Page**

- **FR-001**: System MUST display a Connect page at `/connect` with two tabs: "Experts" and "Network". The Experts tab MUST be the default active tab.
- **FR-002**: The Experts tab MUST display a grid of expert cards — users with `user_type = 'lifter'` or `user_type = 'dual'` — filterable by: industry, expertise area, availability, and experience level (years of experience range). Users with `user_type = 'riser'` are excluded from this grid.
- **FR-003**: The Experts tab MUST support free-text search across expert name, role, company, and expertise tags.
- **FR-004**: Each expert card MUST display: avatar, name, role, company, user type badge (Lifter or Dual), expertise tags (up to 5 shown), match % badge, and a "Request Session" CTA.
- **FR-005**: The "Request Session" CTA on an expert card MUST navigate to the expert's public profile (`/profile/:username`) in Sprint 4. Session booking flow is scoped to Sprint 5.
- **FR-006**: Match percentage MUST be computed client-side using a 5-signal algorithm: skills overlap (30%), industry match (20%), career stage similarity (20%), trajectory goal alignment (20%), XP level proximity (10%). The result MUST be displayed as a whole-number percentage (0–100%).
- **FR-007**: The Experts tab MUST support three sort options: "Best Match" (default, by match % descending), "Most Sessions" (by total sessions given descending), "Recently Active" (by last active date descending).
- **FR-008**: Lifters with `verification_status = 'approved'` MUST display a green verified checkmark badge on their expert card and public profile.
- **FR-009**: Experts (Lifters and Dual users) with Privacy setting "connections only" MUST NOT appear in the Experts tab grid for users who are not connected to them.
- **FR-010**: The Network tab for Lifters MUST display connection cards for every Riser with whom the Lifter has at least one completed session. Cards MUST show: Riser avatar, name, role, and shared skills (highlighted).
- **FR-011**: The Network tab for Risers MUST display peer connection cards using 5-signal peer matching: skills overlap, industry, career stage, trajectory goal, XP level proximity. Cards MUST show: peer avatar, name, current role, shared skills highlighted.
- **FR-012**: Both Network tab views MUST show a friendly empty state when no connections or peers exist.

**Profile Pages**

- **FR-013**: An editable "My Profile" page MUST be accessible at `/profile` for authenticated users only.
- **FR-014**: The My Profile header MUST show: avatar (with upload control), full name, current role, company, and user type badge (Riser/Lifter/Dual with their brand colour).
- **FR-015**: The bio section MUST be inline-editable (click to edit, max 500 characters). Changes MUST be saved without a full page reload.
- **FR-016**: The skills section MUST support adding and removing skill tags. "Current skills" maps to `profiles.current_skills`. "Skills to develop" MUST be stored in `profiles.skills_to_develop` (new column). Both MUST use skill keys from `libs/constants/skills.ts` — no inline skill strings.
- **FR-017**: Avatar upload MUST accept JPEG/PNG/WebP files up to 5 MB. Uploaded files MUST be stored in cloud storage and the URL persisted to `profiles.avatar_url`.
- **FR-018**: The achievement shelf MUST display earned badges from the `user_badges` table (introduced in Sprint 2). Each badge MUST show its icon and name.
- **FR-019**: The activity feed on My Profile MUST show the last 20 rows from `activity_feed` for the user, ordered by `created_at DESC`.
- **FR-020**: Lifter profiles MUST additionally show: expertise areas (editable tag list), availability schedule (day/time slots, editable), verification status badge, total sessions given, and lives impacted.
- **FR-021**: A public profile MUST be accessible at `/profile/:username` for any authenticated user. The public profile is read-only — no edit controls rendered.
- **FR-022**: Public profile content MUST respect the profile owner's Privacy settings: fields set to "connections only" MUST be hidden for non-connected visitors, showing a "Connect to see more" placeholder instead.
- **FR-023**: Navigating to `/profile/:username` where the username belongs to the authenticated user MUST redirect to `/profile`.
- **FR-024**: A non-existent or invalid username in `/profile/:username` MUST return HTTP 404 with a "Profile not found" message.

**Settings Page**

- **FR-025**: A Settings page MUST be accessible at `/settings` for authenticated users only. It MUST contain 8 sections navigable via an in-page sidebar: Account, Career, Expertise, Notifications, Privacy, Plan & Billing, Data & Privacy, Danger Zone.
- **FR-026**: Career section MUST be visible only to Riser and Dual users. Expertise section MUST be visible only to Lifter and Dual users.
- **FR-027**: Account section MUST allow updating: display name, username (unique, validated in real-time), avatar. Email MUST be read-only (managed by the auth provider).
- **FR-028**: Career section (Riser/Dual) MUST allow updating: current role (text), goal role (text), current skills (tag list from `libs/constants/skills.ts`), and skills to develop.
- **FR-029**: Expertise section (Lifter/Dual) MUST allow updating: expertise areas (tag list), professional bio (max 500 chars), and availability schedule (weekly slots: day + start time + end time).
- **FR-030**: Notifications section MUST provide independent toggles for: Session reminders, Progress updates, Match suggestions, Platform announcements. MUST include quiet hours (start + end time) and digest preference (immediate / daily / weekly). All preferences MUST be persisted to the `user_settings` table (one row per user).
- **FR-031**: Privacy section MUST allow setting: profile visibility (public / connections only) and individual toggle for stats visibility (XP, streak, sessions count, value created). All privacy settings MUST be persisted to the `user_settings` table alongside notification preferences.
- **FR-032**: Plan & Billing section MUST show the user's current plan (Free/Pro/Pro+) and key usage metrics. An "Upgrade" CTA MUST be present but link to a "Coming soon" stub in Sprint 4 (Razorpay integration is Sprint 6).
- **FR-033**: Data & Privacy section MUST provide three actions:
  - "Download my data": exports a JSON file containing all user-owned data (profile, sessions, consent records, activity feed). Download initiates synchronously in Sprint 4.
  - "Delete my account": requires the user to type their email address as a confirmation phrase before proceeding. On confirmation, all PII is hard-deleted (see FR-034).
  - "Withdraw consent": requires a single click confirmation; updates `consent_records.withdrawn_at`, writes an audit log entry, and signs the user out.
- **FR-034**: Account deletion MUST perform the following in a single database transaction: delete `users` row, delete `profiles` row, delete all `consent_records` rows, delete all `activity_feed` rows, delete `sessions` with no counterparty, anonymise `sessions` with a counterparty (set `riser_id` / `lifter_id` to NULL and replace name fields with "Deleted User"). Write an `audit_log` entry: `action = 'account_deleted'`, `actor_user_id = <user_id>`, `entity_type = 'user'`. Revoke the Clerk session immediately after the transaction commits.
- **FR-035**: Account deletion MUST be blocked if the user has any sessions in `PENDING` or `SCHEDULED` state. A clear blocking message MUST be shown.
- **FR-036**: Danger Zone section MUST display a "Delete my account" card that links to the Data & Privacy section's deletion modal. It MUST NOT implement a second deletion flow.

### Key Entities

- **ExpertCard**: Expert card (user_type = 'lifter' or 'dual') in the Connect Experts grid — user type badge, avatar URL, name, role, company, expertise tags (up to 5), match %, verification status, total sessions, last active date.
- **ConnectionCard**: Shown in the Network tab — user ID, avatar URL, name, role, shared skill keys (intersection of viewer's skills and connection's skills).
- **PeerCard**: Shown in Riser's Network tab — user ID, avatar URL, name, current role, goal role, shared skill keys, peer match score (0–100).
- **UserProfile**: Full profile entity — user ID, first name, last name, username (unique), avatar URL, bio (max 500 chars), current role, company, user type, current skills (JSON array of skill keys), skills to develop (JSON array of skill keys), expertise areas (Lifter/Dual), availability (JSON weekly slots), verification status (Lifter/Dual).
- **Achievement Badge**: Badge ID, name, icon identifier, earned date, user ID — sourced from `user_badges` table.
- **UserSettings**: Combined settings record per user in the `user_settings` table (one row per user, FK to users, created with defaults on account creation). Columns: session_reminders (bool, default true), progress_updates (bool, default true), match_suggestions (bool, default true), platform_announcements (bool, default true), quiet_hours_start (time, nullable), quiet_hours_end (time, nullable), digest_preference ('immediate' | 'daily' | 'weekly', default 'immediate'), profile_visibility ('public' | 'connections_only', default 'public'), show_xp (bool, default true), show_streak (bool, default true), show_sessions_count (bool, default true), show_value_created (bool, default true).
- **UserPlan**: User ID, plan tier (free / pro / pro_plus), plan start date, usage metrics (sessions this month, storage used).
- **DataExportPayload**: Exported JSON shape — user profile, consent records, sessions (counterparty fields anonymised), activity feed (all rows).
- **AuditLogEntry**: Actor user ID, action (account_deleted / consent_withdrawn / avatar_uploaded / settings_updated), entity type, entity ID, timestamp — written for all privileged actions (FR-034, FR-033).

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All Connect, Profile, and Settings pages render without JS errors or blank screens for all three user types (Riser, Lifter, Dual) when seeded data is present.
- **SC-002**: Connect Experts tab search and filter results render within 1 second for grids up to 100 expert profiles (Lifters and Dual users combined).
- **SC-003**: Profile edits (bio, skills, avatar) are reflected in the UI immediately after save — no full page reload required.
- **SC-004**: "Download my data" JSON export is delivered to the user within 10 seconds for a typical account (up to 500 activity events, 100 sessions).
- **SC-005**: Account deletion completes (all PII removed, audit log written, session revoked) within 30 seconds of user confirmation.
- **SC-006**: All pages achieve Lighthouse ≥ 95 on Performance, Accessibility, and Best Practices on desktop viewport.
- **SC-007**: Initial JS bundle for Connect and Profile pages ≤ 500 KB per Constitution Principle IV. Sprint 4 permits up to 2 new lightweight production packages (each < 20 KB gzipped); their combined contribution must not push the bundle over this limit.
- **SC-008**: All interactive elements pass WCAG 2.1 AA accessibility checks (contrast ratios, keyboard navigation, ARIA labels).
- **SC-009**: Username uniqueness validation responds within 500 ms of input blur (real-time feedback without full form submission).
- **SC-010**: GDPR/DPDP compliance: data export, account deletion, and consent withdrawal flows are functional, tested, and audit-logged. Audit log entries are verifiable via the `audit_logs` table.
- **SC-011**: Test coverage ≥ 80% on backend logic (settings service, profile service, data export, deletion); ≥ 70% on frontend non-UI logic (match % computation, peer scoring, settings form validation).

---

## Assumptions

- The Connect Experts tab displays users with `user_type = 'lifter'` or `user_type = 'dual'`; users with `user_type = 'riser'` are excluded. Dual users appear with a "Dual" badge on their expert card. This was clarified on 2026-04-17 (Q1).
- Match % is computed client-side for Sprint 4 using the 5-signal formula defined in FR-006. The real ML-based algorithm (Sprint 6) will replace this; the client-side formula is a deliberate Sprint 4 approximation.
- "Connections" in the Network tab and Privacy settings means: users who share at least one completed session (bidirectional).
- Availability for Lifters is stored as a JSON array of weekly time slots (`[{ day: 'monday', startTime: '09:00', endTime: '12:00' }, ...]`) — no calendar API integration in Sprint 4.
- Expertise areas for Lifters use the same `libs/constants/skills.ts` taxonomy as skill tags — stored as an array of skill keys.
- The `skills_to_develop` column is a new addition to `profiles` in Sprint 4 (JSON array of skill keys, same taxonomy as `current_skills`).
- Avatar upload is handled via a signed URL to GCP Cloud Storage. The frontend receives a pre-signed URL from the backend, uploads the file directly, then saves the resulting public URL to the profile.
- The data export is synchronous in Sprint 4 (user waits on the page). Async background export with email delivery is deferred to Sprint 5.
- Badges on the achievement shelf come from the `user_badges` table seeded/introduced in Sprint 2. No new badge types are introduced in Sprint 4.
- The Plan & Billing section shows a hard-coded plan (all users are "Free" in Sprint 4). Actual plan management and Razorpay integration are Sprint 6.
- Username defaults to the user's email prefix (the part before `@`) set during onboarding if not explicitly chosen; it must be unique across all users.
- The Settings page in-page sidebar is a vertical nav that scrolls to each section on the same page (not separate routes per section).
- No real-time notification dispatch is implemented in Sprint 4 — preferences are stored and will be honoured when the notification system is built in Sprint 5.
- Sprint 4 permits up to 2 new lightweight production npm packages (each < 20 KB gzipped, minimal transitive dependencies), subject to the 500 KB initial bundle budget (SC-007). Bundle impact must be tracked in the implementation plan. This was clarified on 2026-04-17 (Q2).
- Notification preferences and privacy settings are stored together in a single `user_settings` table (one row per user, all columns with safe defaults). This was clarified on 2026-04-17 (Q3).
- All monetary values displayed on the platform follow the constitution language guide: "value created", "value unlocked" — never "earnings" or "price".
