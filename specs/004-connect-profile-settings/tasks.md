# Tasks: Connect Page, Profile Pages, and Settings

**Sprint**: 4 | **Feature**: `specs/004-connect-profile-settings` | **Date**: 2026-04-17

**Input**: `plan.md`, `spec.md`, `data-model.md`, `contracts/`, `research.md`, `quickstart.md`

> **TDD is non-negotiable** (Constitution XIV). Every test task MUST be written and confirmed **failing** before the implementation tasks it covers begin. Test tasks are listed first in each user story phase.

## Format: `[ID] [P?] [Story?] Description with file path`

- **[P]**: Task touches different files from peers and has no incomplete predecessors — safe to parallelize
- **[Story]**: User story the task delivers (US1–US8)

---

## Phase 1: Setup

**Purpose**: Drizzle schemas, migration, seed data, routing registration, and nav config — no story logic yet.

- [ ] T001 Create Drizzle schema for `user_settings` table in `apps/backend/src/db/schema/user-settings.ts`
- [ ] T002 [P] Create Drizzle schema for `audit_logs` table in `apps/backend/src/db/schema/audit-logs.ts`
- [ ] T003 Create Sprint 4 migration `0004_connect_profile_settings` in `apps/backend/src/db/migrations/0004_connect_profile_settings.ts` (creates `user_settings`, `audit_logs`; alters `profiles` adding `skills_to_develop`, `expertise_areas`, `availability` columns with reversible down migration)
- [ ] T004 [P] Create Sprint 4 seed script in `apps/backend/src/db/seeds/sprint-4-connect-profile-settings.ts` (10 seeded users per quickstart.md — riser-alice, riser-bob, lifter-carol, lifter-dave, lifter-eve, dual-frank, lifter-grace, riser-harry, riser-iris, riser-jack — plus sessions and user_settings rows)
- [ ] T005 [P] Update `apps/frontend/src/config/nav.config.ts` to add `/connect` (icon: Users), `/profile` (icon: User), `/settings` (icon: Settings) routes — no changes to the nav component itself (Constitution V)
- [ ] T006 [P] Update `apps/backend/src/middleware/rate-limit.ts` to add Sprint 4 rate-limit tiers: `connectExperts` 100 req/min per auth user, `usernameCheck` 20 req/min per user, `dataExport` 5 req/hr per user, `dataDelete` 3 req/hr per user
- [ ] T007 Register `connect.ts`, `profile.ts`, `settings.ts`, `data.ts` route files in `apps/backend/src/app.ts` (or the main router index)

**Checkpoint**: Migration and seed infrastructure ready; nav updated; rate-limit tiers defined.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared utility (`computeMatchScore`), Zod type schemas, database migration execution, and cross-cutting helpers. MUST complete before any user story work begins.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [ ] T008 Write failing unit tests for `computeMatchScore()` covering all 5 signals (skills overlap, industry match, career stage, goal alignment, XP proximity) plus edge cases (empty skills arrays, null industry, zero XP, viewer = expert values) in `libs/utils/src/__tests__/match-score.test.ts` — run `npx vitest run match-score` and confirm all tests FAIL
- [ ] T009 Implement `computeMatchScore(viewer: ViewerMatchData, expert: ExpertCardData): number` and five named sub-signal functions (`skillsOverlapScore`, `industryMatchScore`, `careerStageScore`, `trajectoryAlignmentScore`, `xpProximityScore`) in `libs/utils/src/match-score.ts` — each function max 30 lines; all tests in T008 must turn green
- [ ] T010 [P] Write Zod schemas for all `connect-api.ts` types (`ExpertCardDataSchema`, `ExpertsQueryParamsSchema`, `ExpertsResponseSchema`, `ConnectionCardDataSchema`, `PeerCardDataSchema`, `NetworkResponseSchema`, `ViewerMatchDataSchema`) in `libs/types/src/connect.ts`
- [ ] T011 [P] Write Zod schemas for all `profile-api.ts` types (`MyProfileResponseSchema`, `UpdateProfileRequestSchema`, `AvatarUploadUrlRequestSchema`, `AvatarUploadUrlResponseSchema`, `PublicProfileResponseSchema`, `ActivityFeedItemSchema`, `UserBadgeSchema`, `AvailabilitySlotSchema`) in `libs/types/src/profile.ts`
- [ ] T012 [P] Write Zod schemas for all `settings-api.ts` types (`SettingsResponseSchema`, `UpdateAccountRequestSchema`, `UpdateCareerRequestSchema`, `UpdateExpertiseRequestSchema`, `UpdateNotificationsRequestSchema`, `UpdatePrivacyRequestSchema`, `DataExportPayloadSchema`, `DeleteAccountRequestSchema`) in `libs/types/src/settings.ts`
- [ ] T013 Re-export `connect`, `profile`, and `settings` type modules from `libs/types/src/index.ts`
- [ ] T014 Run migration `0004_connect_profile_settings` via `npx drizzle-kit migrate` and verify `user_settings`, `audit_logs` tables exist and `profiles` has new columns (`skills_to_develop`, `expertise_areas`, `availability`)
- [ ] T015 Run sprint-4 seed script and verify via DB query: 10 user rows, corresponding `user_settings` rows with defaults, 5 completed session rows, `lifter-grace` has `profile_visibility = 'connections_only'`
- [ ] T016 [P] Implement `writeAuditLog(actorUserId, action, entityType, entityId, metadata)` helper in `apps/backend/src/services/audit.service.ts` — validates no PII in metadata; no update/delete methods exposed
- [ ] T017 [P] Update account-creation transaction (wherever `users` row is inserted during Clerk webhook or onboarding completion) to also insert `user_settings` row with all defaults in `apps/backend/src/services/auth.service.ts`
- [ ] T018 [P] Implement `requireUserType(...allowedTypes: string[])` guard middleware in `apps/backend/src/middleware/user-type.ts` — returns 403 JSON if authenticated user's `user_type` is not in allowed list

**Checkpoint**: `computeMatchScore` tests green; Zod schemas compiled; migration applied; seed data present; helpers ready.

---

## Phase 3: User Story 1 — Riser Discovers Experts (Priority: P1) 🎯 MVP

**Goal**: Experts tab on `/connect` showing a filterable, sortable grid of Lifter and Dual expert cards with client-side match % badges.

**Independent Test**: Seed 10 experts (mix of verified/unverified, different industries). Sign in as `riser-alice`, navigate to `/connect`, apply filters, confirm cards render and "Request Session" CTA is present.

### Tests for User Story 1 (TDD — write FIRST, confirm FAILING)

- [ ] T019 Write failing integration tests for `GET /api/connect/experts` covering: (a) happy path returns Lifter+Dual cards, excludes Riser-type users, (b) filter by `expertise`, (c) filter by `availability`, (d) sort `most_sessions` order, (e) privacy exclusion — `lifter-grace` excluded for non-connected viewer, (f) `401` when unauthenticated, (g) pagination `page=1&limit=5` in `apps/backend/src/__tests__/connect-experts.test.ts` — run and confirm FAIL
- [ ] T020 [P] Write failing Playwright e2e tests for US1 acceptance scenarios 1, 4, 5 (grid loads, best-match sort, verified badge) in `apps/frontend/src/__tests__/e2e/connect-experts.spec.ts` — run and confirm FAIL

### Implementation for User Story 1

- [ ] T021 [US1] Implement `getExperts(viewerId: string, params: ExpertsQueryParams): Promise<ExpertsResponse>` in `apps/backend/src/services/connect.service.ts` — server-side filter (industry, expertise, availability, experienceLevel), privacy exclusion (skip `connections_only` experts not connected to viewer), server-side sort (`most_sessions`, `recently_active`); excludes `user_type = 'riser'`
- [ ] T022 [US1] Implement `GET /api/connect/experts` route in `apps/backend/src/routes/connect.ts` — apply `connectExperts` rate limiter, validate query params with `ExpertsQueryParamsSchema`, call service, return `ExpertsResponse`
- [ ] T023 [P] [US1] Implement `ExpertCard.tsx` in `apps/frontend/src/components/connect/ExpertCard.tsx` — renders avatar, name, role, company, user type badge (Lifter=gold/Dual=purple token), expertise tags (up to 5), `MatchBadge`, green verified checkmark if `verificationStatus === 'approved'`, "Request Session" CTA navigates to `/profile/:username`
- [ ] T024 [P] [US1] Implement `MatchBadge.tsx` in `apps/frontend/src/components/connect/MatchBadge.tsx` — calls `computeMatchScore(viewerProfile, expert)` from `libs/utils`, displays whole-number percentage 0–100
- [ ] T025 [P] [US1] Implement `ExpertFilters.tsx` in `apps/frontend/src/components/connect/ExpertFilters.tsx` — native `<select>` elements for industry, expertise area, availability, experience level filters plus sort select (Best Match / Most Sessions / Recently Active); no external library (Decision 6)
- [ ] T026 [US1] Implement `ExpertsGrid.tsx` in `apps/frontend/src/components/connect/ExpertsGrid.tsx` — renders `ExpertCard` grid; on "Best Match" sort calls `computeMatchScore` per card and sorts client-side; passes viewer profile from React Query store; single-column at 375px viewport (FR-002)
- [ ] T027 [US1] Implement `apps/frontend/src/app/(app)/connect/page.tsx` — server component; fetches initial experts via `GET /api/connect/experts`; renders "Experts" | "Network" tabs with Experts as default active tab
- [ ] T028 [P] [US1] Add `apps/frontend/src/app/(app)/connect/error.tsx` — React error boundary for the `/connect` page (Constitution VIII)

**Checkpoint**: US1 acceptance scenarios 1–7 pass. "Request Session" CTA navigates to public profile.

---

## Phase 4: User Story 2 — User Edits Own Profile (Priority: P2)

**Goal**: `/profile` page showing the authenticated user's full editable profile — bio, skills, avatar upload, achievement shelf, activity feed; Lifter extras for Lifter/Dual users.

**Independent Test**: Sign in as `riser-alice`, navigate to `/profile`, edit bio, save — bio updates inline without reload.

### Tests for User Story 2 (TDD — write FIRST, confirm FAILING)

- [ ] T029 Write failing integration tests for `GET /api/profile`, `PUT /api/profile`, `POST /api/profile/avatar/upload-url` covering: (a) returns own full profile, (b) bio update persisted, (c) invalid skill key rejected 422, (d) bio > 500 chars rejected 422, (e) avatar upload-url for valid MIME, (f) upload-url rejects file > 5 MB, (g) upload-url rejects invalid MIME, (h) 401 unauthenticated in `apps/backend/src/__tests__/profile-edit.test.ts` — confirm FAIL
- [ ] T030 [P] Write failing Playwright e2e tests for US2 acceptance scenarios 1, 2, 3, 4, 5 in `apps/frontend/src/__tests__/e2e/profile-edit.spec.ts` — confirm FAIL

### Implementation for User Story 2

- [ ] T031 [P] [US2] Implement `profile.service.ts` with `getMyProfile(userId)`, `updateProfile(userId, patch)`, and `getAvatarUploadUrl(userId, contentType, fileSizeBytes)` in `apps/backend/src/services/profile.service.ts` — `getAvatarUploadUrl` generates GCS pre-signed PUT URL (5-min expiry, max 5 MB, allowed MIME types only) and returns both `signedUrl` and `publicUrl`; writes `avatar_uploaded` audit log entry
- [ ] T032 [US2] Implement `GET /api/profile`, `PUT /api/profile`, `POST /api/profile/avatar/upload-url` routes in `apps/backend/src/routes/profile.ts` — validate request bodies with Zod schemas; apply `requireAuth`
- [ ] T033 [P] [US2] Implement `useAvatarUpload.ts` hook in `apps/frontend/src/hooks/useAvatarUpload.ts` — POST to `/api/profile/avatar/upload-url`, PUT file to `signedUrl` with correct `Content-Type` header via browser `fetch()`, then PUT `/api/profile` with `avatarUrl`; exposes `upload(file)`, `uploading`, `error` state
- [ ] T034 [P] [US2] Implement `AvatarUploader.tsx` in `apps/frontend/src/components/profile/AvatarUploader.tsx` — native `<input type="file">` accepting JPEG/PNG/WebP; client-side size validation (> 5 MB shows error before upload); calls `useAvatarUpload`
- [ ] T035 [P] [US2] Implement `BioEditor.tsx` in `apps/frontend/src/components/profile/BioEditor.tsx` — inline click-to-edit textarea; 500-char counter; saves via `PUT /api/profile` using React 19 `useActionState`; no page reload on save
- [ ] T036 [P] [US2] Implement `SkillsEditor.tsx` in `apps/frontend/src/components/profile/SkillsEditor.tsx` — tag list add/remove for `currentSkills` and `skillsToDevelop`; all tags are valid `SkillKey` values from `libs/constants/skills.ts`; no free-text skill input
- [ ] T037 [P] [US2] Implement `ProfileHeader.tsx` in `apps/frontend/src/components/profile/ProfileHeader.tsx` — avatar (with upload control), full name, current role, company, user type badge using design tokens (`text-accent-cyan` for Riser, `text-accent-gold` for Lifter, `text-accent-purple` for Dual)
- [ ] T038 [P] [US2] Implement `AchievementShelf.tsx` in `apps/frontend/src/components/profile/AchievementShelf.tsx` — renders all `UserBadge` rows from `user_badges` table for the user; each badge shows icon (by `iconIdentifier`) and name tooltip
- [ ] T039 [P] [US2] Implement `ActivityFeed.tsx` in `apps/frontend/src/components/profile/ActivityFeed.tsx` — renders last 20 `activity_feed` rows ordered by `created_at DESC`; distinguishes `session_completed`, `milestone_reached`, `level_up`, `badge_earned` types with appropriate icons
- [ ] T040 [US2] Implement `LifterExtras.tsx` in `apps/frontend/src/components/profile/LifterExtras.tsx` — expertise areas (editable tag list using `SkillsEditor`), availability schedule (day/time slot editor), verification status badge, total sessions count, lives impacted count; only rendered when `userType === 'lifter' || userType === 'dual'`
- [ ] T041 [US2] Implement `apps/frontend/src/app/(app)/profile/page.tsx` — fetches `GET /api/profile`; renders `ProfileHeader`, `BioEditor`, `SkillsEditor`, `AchievementShelf`, `ActivityFeed`, conditionally renders `LifterExtras`
- [ ] T042 [P] [US2] Add `apps/frontend/src/app/(app)/profile/error.tsx` — React error boundary for `/profile` (Constitution VIII)

**Checkpoint**: US2 acceptance scenarios 1–7 pass. Avatar upload e2e verified with real GCS signed URL in dev.

---

## Phase 5: User Story 3 — User Views Public Profile (Priority: P3)

**Goal**: Read-only public profile at `/profile/:username` for any authenticated user; respects owner's privacy settings; 404 for unknown usernames; redirects own username to `/profile`.

**Independent Test**: Navigate to `/profile/lifter-carol` as `riser-alice` — profile renders in read-only mode with no edit controls.

### Tests for User Story 3 (TDD — write FIRST, confirm FAILING)

- [ ] T043 Write failing integration tests for `GET /api/profile/:username` covering: (a) full public view for public profile, (b) limited view (`limitedView: true`) for `connections_only` + non-connected viewer, (c) full view for `connections_only` + connected viewer, (d) 404 for non-existent username, (e) `isOwnProfile: true` marker when viewer = owner, (f) 401 unauthenticated in `apps/backend/src/__tests__/profile-public.test.ts` — confirm FAIL

### Implementation for User Story 3

- [ ] T044 [P] [US3] Extend `apps/backend/src/services/profile.service.ts` with `getPublicProfile(viewerId: string, username: string): Promise<PublicProfileResponse>` — applies privacy settings from `user_settings`; sets `isConnected` (viewer + owner share ≥ 1 completed session); sets `limitedView = true` and strips sensitive fields when `connections_only` + not connected; sets `isOwnProfile = true` if viewer matches owner
- [ ] T045 [US3] Implement `GET /api/profile/:username` route in `apps/backend/src/routes/profile.ts` — returns 404 with `{ error: 'Profile not found' }` for unknown username
- [ ] T046 [US3] Implement `apps/frontend/src/app/(app)/profile/[username]/page.tsx` — server component; calls `GET /api/profile/:username`; redirects to `/profile` if `isOwnProfile`; renders same profile components in read-only mode (no edit controls); shows "Connect to see more" placeholder when `limitedView`
- [ ] T047 [P] [US3] Add `apps/frontend/src/app/(app)/profile/[username]/error.tsx` — React error boundary (handles 404 with "Profile not found" message)

**Checkpoint**: US3 acceptance scenarios 1–4 pass.

---

## Phase 6: User Story 4 — Lifter Views Network (Priority: P4)

**Goal**: Network tab on `/connect` showing connection cards (Risers helped) for Lifters and Dual users.

**Independent Test**: Sign in as `lifter-carol` (2 completed sessions with alice and bob), navigate to Network tab — 2 connection cards displayed.

### Tests for User Story 4 (TDD — write FIRST, confirm FAILING)

- [ ] T048 Write failing integration tests for `GET /api/connect/network` Lifter path covering: (a) returns connections for Lifter with completed sessions, (b) empty `connections` array when no sessions, (c) `sharedSkills` is correct intersection of Lifter expertise and Riser skills, (d) `userType: 'dual'` returns both connections and peers in `apps/backend/src/__tests__/connect-network.test.ts` — confirm FAIL

### Implementation for User Story 4

- [ ] T049 [P] [US4] Extend `apps/backend/src/services/connect.service.ts` with `getNetwork(userId: string, userType: string): Promise<NetworkResponse>` Lifter path — queries sessions JOIN profiles for completed sessions where `lifter_id = userId`; computes `sharedSkills` as intersection of Lifter's `expertise_areas` and Riser's `current_skills`
- [ ] T050 [US4] Implement `GET /api/connect/network` route in `apps/backend/src/routes/connect.ts` — apply `connectExperts` rate limiter; call `getNetwork`; return `NetworkResponse`
- [ ] T051 [P] [US4] Implement `ConnectionCard.tsx` in `apps/frontend/src/components/connect/ConnectionCard.tsx` — renders Riser avatar, name, role; highlights shared skill tags
- [ ] T052 [US4] Implement `NetworkTab.tsx` in `apps/frontend/src/components/connect/NetworkTab.tsx` — renders `ConnectionCard` list for Lifter/Dual; empty state "No connections yet — your Risers will appear here after your first session"; conditionally renders peer view (placeholder for US5)
- [ ] T053 [US4] Wire Network tab into `apps/frontend/src/app/(app)/connect/page.tsx` — fetches `GET /api/connect/network`; passes data to `NetworkTab`

**Checkpoint**: US4 acceptance scenarios 1–3 pass.

---

## Phase 7: User Story 5 — Riser Views Network / Peers (Priority: P5)

**Goal**: Network tab showing peer cards (Risers with similar trajectories) for Risers and Dual users.

**Independent Test**: Sign in as `riser-alice`, navigate to Network tab — at least `riser-harry` and `riser-iris` shown as peers.

### Tests for User Story 5 (TDD — write FIRST, confirm FAILING)

- [ ] T054 Write failing integration tests for `GET /api/connect/network` Riser peer path in `apps/backend/src/__tests__/connect-network.test.ts` covering: (a) returns peers sorted by `peerMatchScore` descending, (b) viewer excluded from own peer list, (c) `sharedSkills` correct intersection, (d) empty `peers` array when no matches — confirm FAIL

### Implementation for User Story 5

- [ ] T055 [P] [US5] Extend `apps/backend/src/services/connect.service.ts` with `getNetwork()` Riser peer path — queries Riser profiles with overlapping `current_skills` or `goal_role` similarity; computes server-side `peerMatchScore` (0–100) using same 5-signal formula as `computeMatchScore` from `libs/utils` (import and reuse); excludes requesting user; sorts descending
- [ ] T056 [P] [US5] Implement `PeerCard.tsx` in `apps/frontend/src/components/connect/PeerCard.tsx` — renders peer avatar, name, current role, shared skills highlighted, peer match score badge
- [ ] T057 [US5] Extend `NetworkTab.tsx` in `apps/frontend/src/components/connect/NetworkTab.tsx` — Riser view renders `PeerCard` list; empty state "No peers found yet — check back as more Risers join"

**Checkpoint**: US5 acceptance scenarios 1–3 pass.

---

## Phase 8: User Story 6 — Account, Career, and Expertise Settings (Priority: P6)

**Goal**: `/settings` page with Account, Career (Riser/Dual), and Expertise (Lifter/Dual) sections; real-time username uniqueness validation with 300ms debounce.

**Independent Test**: Sign in as `riser-alice`, navigate to `/settings` → Career section, change goal role, save — change persisted.

### Tests for User Story 6 (TDD — write FIRST, confirm FAILING)

- [ ] T058 Write failing integration tests for `GET /api/settings`, `PUT /api/settings/account` (success + 409 username conflict), `GET /api/settings/username/check` (available, taken), `PUT /api/settings/career` (success + 403 for Lifter), `PUT /api/settings/expertise` (success + 403 for Riser), `GET /api/settings/plan` in `apps/backend/src/__tests__/settings.test.ts` — confirm FAIL
- [ ] T059 [P] Write failing unit tests for `useDebounce` hook (300ms delay, fires once after pause, clears on rapid input) in `apps/frontend/src/__tests__/unit/useDebounce.test.ts` — confirm FAIL

### Implementation for User Story 6

- [ ] T060 [P] [US6] Implement `apps/backend/src/services/settings.service.ts` with `getSettings(userId)`, `updateAccount(userId, data)` (re-checks username uniqueness; writes `settings_updated` audit log), `updateCareer(userId, data)`, `updateExpertise(userId, data)`, `checkUsernameAvailable(username, currentUserId)`, and `getPlanInfo(userId)` — `updateCareer` throws 403 if userType is `'lifter'`; `updateExpertise` throws 403 if userType is `'riser'`
- [ ] T061 [US6] Implement all settings routes in `apps/backend/src/routes/settings.ts`: `GET /api/settings`, `PUT /api/settings/account`, `GET /api/settings/username/check` (rate-limited at `usernameCheck` tier), `PUT /api/settings/career`, `PUT /api/settings/expertise`, `GET /api/settings/plan` — all routes apply `requireAuth`; validate bodies with Zod schemas
- [ ] T062 [P] [US6] Implement `useDebounce.ts` hook in `apps/frontend/src/hooks/useDebounce.ts` — native `setTimeout`/`clearTimeout` (no library); 300ms default delay; generic `<T>` type parameter
- [ ] T063 [P] [US6] Implement `SettingsSidebar.tsx` in `apps/frontend/src/components/settings/SettingsSidebar.tsx` — vertical nav with 8 section links; scroll-spy highlights active section; no route changes (single-page scroll)
- [ ] T064 [P] [US6] Implement `AccountSection.tsx` in `apps/frontend/src/components/settings/AccountSection.tsx` — first/last name fields, username field with `useDebounce` calling `GET /api/settings/username/check` on change (shows "Username not available" inline), email field read-only with "(managed by auth provider)" label, reuses `AvatarUploader`
- [ ] T065 [P] [US6] Implement `CareerSection.tsx` in `apps/frontend/src/components/settings/CareerSection.tsx` — currentRole, goalRole text inputs; `SkillsEditor` for `currentSkills` and `skillsToDevelop`; only rendered when `userType === 'riser' || userType === 'dual'`
- [ ] T066 [P] [US6] Implement `ExpertiseSection.tsx` in `apps/frontend/src/components/settings/ExpertiseSection.tsx` — expertise areas tag list, bio textarea (500-char limit), availability day/time slot editor (add/remove slots); only rendered when `userType === 'lifter' || userType === 'dual'`
- [ ] T067 [US6] Implement `apps/frontend/src/app/(app)/settings/page.tsx` — fetches `GET /api/settings`; renders `SettingsSidebar` and all section components; wraps each section in an anchor for scroll-spy; conditionally renders Career and Expertise sections based on `userType`
- [ ] T068 [P] [US6] Add `apps/frontend/src/app/(app)/settings/error.tsx` — React error boundary for `/settings` (Constitution VIII)

**Checkpoint**: US6 acceptance scenarios 1–5 pass. Real-time username validation works within 500ms of blur (SC-009).

---

## Phase 9: User Story 7 — Notifications and Privacy Settings (Priority: P7)

**Goal**: Notifications section (per-category toggles, quiet hours, digest preference) and Privacy section (profile visibility, stats visibility) stored in `user_settings` table.

**Independent Test**: Sign in as any user, toggle "Match suggestions" OFF, save — `user_settings.match_suggestions = false` confirmed in DB.

### Tests for User Story 7 (TDD — write FIRST, confirm FAILING)

- [ ] T069 Write failing integration tests for `PUT /api/settings/notifications` (full update, quiet-hours one-without-other 422) and `PUT /api/settings/privacy` (valid enum values, invalid enum 422) in `apps/backend/src/__tests__/settings.test.ts` — confirm FAIL

### Implementation for User Story 7

- [ ] T070 [P] [US7] Extend `apps/backend/src/services/settings.service.ts` with `updateNotifications(userId, data)` — validates that `quietHoursStart` and `quietHoursEnd` are both set or both null (422 if only one provided); and `updatePrivacy(userId, data)` — validates `profileVisibility` enum; both write `settings_updated` audit log entry
- [ ] T071 [US7] Implement `PUT /api/settings/notifications` and `PUT /api/settings/privacy` routes in `apps/backend/src/routes/settings.ts` — validate with Zod; call respective service methods
- [ ] T072 [P] [US7] Implement `NotificationsSection.tsx` in `apps/frontend/src/components/settings/NotificationsSection.tsx` — four boolean toggles (Session reminders, Progress updates, Match suggestions, Platform announcements); quiet hours start/end time inputs with paired validation; digest preference radio group (`immediate` / `daily` / `weekly`); submits via React 19 `useActionState`
- [ ] T073 [US7] Implement `PrivacySection.tsx` in `apps/frontend/src/components/settings/PrivacySection.tsx` — profile visibility radio (Public / Connections only); four stat visibility toggles (XP, Streak, Sessions count, Value created); update `apps/frontend/src/app/(app)/settings/page.tsx` to include `NotificationsSection` and `PrivacySection`

**Checkpoint**: US7 acceptance scenarios 1–3 pass.

---

## Phase 10: User Story 8 — Data Rights: Download, Delete, Withdraw Consent (Priority: P8)

**Goal**: Data & Privacy section with three GDPR/DPDP-compliant flows: JSON data export, hard account deletion (with PII removal), and consent withdrawal — all audit-logged.

**Independent Test**: Sign in as `riser-alice`, navigate to Data & Privacy, click "Download my data" — JSON file delivered within 10s containing profile + sessions + activity.

### Tests for User Story 8 (TDD — write FIRST, confirm FAILING)

- [ ] T074 Write failing integration tests for `GET /api/data/export` covering: (a) correct `DataExportPayload` JSON shape, (b) sessions with counterparty show counterparty name (not anonymised — counterparty is active), (c) sessions with deleted counterparty show "Deleted User", (d) empty user has empty arrays, (e) 401 unauthenticated in `apps/backend/src/__tests__/data.test.ts` — confirm FAIL
- [ ] T075 [P] Write failing integration tests for `DELETE /api/data/account` covering: (a) blocked with 409 when user has PENDING/SCHEDULED sessions, (b) wrong confirmation email returns 422, (c) successful deletion: users/profiles/consent_records/activity_feed rows deleted, sessions with counterparty anonymised, audit_log entry written, (d) 401 unauthenticated in `apps/backend/src/__tests__/data.test.ts` — confirm FAIL
- [ ] T076 [P] Write failing integration tests for `POST /api/data/consent/withdraw` covering: (a) `consent_records.withdrawn_at` set to current timestamp, (b) audit_log entry written with `action = 'consent_withdrawn'`, (c) Clerk session revocation called (mocked), (d) 401 unauthenticated in `apps/backend/src/__tests__/data.test.ts` — confirm FAIL

### Implementation for User Story 8

- [ ] T077 [P] [US8] Implement `revokeClerkSession` BullMQ job in `apps/backend/src/jobs/revoke-clerk-session.ts` — job payload: `{ userId: string, clerkSessionId: string }`; max 3 retries; exponential backoff; logs start/success/failure with `jobId` + `userId` (no PII); dead-letters on exhaustion; idempotent (Clerk `revokeSession` is safe to call twice)
- [ ] T078 [P] [US8] Implement `apps/backend/src/services/data.service.ts` with three methods: `exportUserData(userId)` → `DataExportPayload`; `deleteAccount(userId, confirmationEmail)` → runs single `db.transaction()` deleting users/profiles/consent_records/activity_feed rows, anonymising sessions with counterparty, writing `account_deleted` audit log entry, then calling Clerk session revocation (on failure: enqueues `revokeClerkSession` BullMQ job — Decision 5); `withdrawConsent(userId)` → sets `withdrawn_at`, writes `consent_withdrawn` audit log, revokes Clerk session
- [ ] T079 [US8] Implement `GET /api/data/export`, `DELETE /api/data/account`, `POST /api/data/consent/withdraw` routes in `apps/backend/src/routes/data.ts` — apply `dataExport` and `dataDelete` rate limiters; validate `DeleteAccountRequest` with Zod; set `Content-Disposition: attachment; filename="lyftrr-data-export.json"` on export response
- [ ] T080 [P] [US8] Implement `DataPrivacySection.tsx` in `apps/frontend/src/components/settings/DataPrivacySection.tsx` — "Download my data" button triggers `GET /api/data/export` fetch and creates a temporary `<a download>` element; "Delete my account" shows a confirmation modal requiring user to type their email address before enabling the confirm button; "Withdraw consent" shows a single-click confirmation dialog
- [ ] T081 [P] [US8] Implement `DangerZoneSection.tsx` in `apps/frontend/src/components/settings/DangerZoneSection.tsx` — "Delete my account" card with a link/scroll to the `DataPrivacySection` deletion modal; does NOT implement a second deletion flow (FR-036)
- [ ] T082 [P] [US8] Implement `PlanBillingSection.tsx` in `apps/frontend/src/components/settings/PlanBillingSection.tsx` — displays current plan tier (hard-coded "Free" for Sprint 4), `sessionsThisMonth` count, storage used; "Upgrade" CTA links to a "Coming soon" stub (Razorpay integration deferred to Sprint 6)
- [ ] T083 [US8] Update `apps/frontend/src/app/(app)/settings/page.tsx` to include `DataPrivacySection`, `DangerZoneSection`, and `PlanBillingSection` sections in the settings page

**Checkpoint**: US8 acceptance scenarios 1–5 pass. Audit log entries verifiable in DB for `account_deleted` and `consent_withdrawn` actions.

---

## Phase 11: Polish & Cross-Cutting Concerns

**Purpose**: Quality gates across all Sprint 4 pages — Lighthouse, bundle, accessibility, mobile, coverage.

- [ ] T084 [P] Run Lighthouse CI audits on `/connect`, `/profile`, `/settings`, `/profile/lifter-carol` (desktop) and fix all pages until scores reach ≥ 95 on Performance, Accessibility, and Best Practices (SC-006)
- [ ] T085 [P] Run `@next/bundle-analyzer` (devDependency) on the Connect and Profile pages; verify initial JS bundle ≤ 500 KB; document bundle breakdown in a comment in `apps/frontend/next.config.ts` (SC-007)
- [ ] T086 [P] Run axe-core WCAG 2.1 AA audit on all 4 new pages and fix any contrast ratio, keyboard navigation, or ARIA label failures (SC-008)
- [ ] T087 Verify `ExpertsGrid.tsx` renders in single-column layout at 375px viewport using Playwright mobile emulation in `apps/frontend/src/__tests__/e2e/connect-mobile.spec.ts`
- [ ] T088 [P] Verify all empty states render correctly for a freshly-seeded user with no sessions/peers/activity (US4 empty state, US5 empty state, US2 empty activity feed, US8 empty export)
- [ ] T089 [P] Verify all `error.tsx` boundaries catch errors by temporarily throwing in each page server component — confirm graceful error UI renders for `/connect`, `/profile`, `/settings`, `/profile/[username]`
- [ ] T090 Verify all rate-limited endpoints return HTTP 429 with `Retry-After` header on limit breach (hit `usernameCheck` endpoint 21 times in < 1 min in a test environment)
- [ ] T091 Run `npx vitest --coverage` and confirm ≥ 80% line coverage on backend services (`connect.service`, `profile.service`, `settings.service`, `data.service`, `audit.service`) and ≥ 70% on frontend non-UI logic (`match-score`, `useDebounce`) (SC-011)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies — start immediately
- **Phase 2 (Foundational)**: Depends on Phase 1 — **BLOCKS all user stories**
- **Phase 3–10 (User Stories)**: All depend on Phase 2 completion; can proceed in priority order P1→P8 or in parallel if staffed
- **Phase 11 (Polish)**: Depends on all desired user stories complete

### User Story Dependencies

| Story | Depends On | Can Parallel With |
|---|---|---|
| US1 (P1) — Expert Grid | Phase 2 | US2 backend work |
| US2 (P2) — Edit Profile | Phase 2 | US1 backend work |
| US3 (P3) — Public Profile | US2 (extends profile.service.ts) | US1 frontend |
| US4 (P4) — Lifter Network | US1 (extends connect.service.ts + route) | US2, US3 |
| US5 (P5) — Riser Network | US4 (extends NetworkTab.tsx) | US3 |
| US6 (P6) — Account/Career/Expertise | Phase 2 | US1–US5 |
| US7 (P7) — Notifications/Privacy | US6 (extends settings.service.ts + route + settings/page.tsx) | US3–US5 |
| US8 (P8) — Data Rights | US6 (settings/page.tsx) | US7 |

### Within Each User Story

1. Failing tests MUST be written and run (confirmed failing) BEFORE implementation tasks
2. Backend service before backend route (service must exist before route wires it)
3. Shared components before composite components (e.g. `ExpertCard` before `ExpertsGrid`)
4. All components before the page component that composes them
5. `error.tsx` can be created in parallel with the page (independent file)

---

## Parallel Execution Examples

### Phase 2 (Foundational)
```
Can run in parallel after T008/T009 (match-score):
  T010 — connect Zod schemas
  T011 — profile Zod schemas
  T012 — settings Zod schemas
  T016 — writeAuditLog helper
  T017 — account creation user_settings insert
  T018 — requireUserType middleware
```

### Phase 3 (US1 — Expert Grid)
```
After T019 + T020 tests confirmed failing:
  Parallel group A (frontend components):
    T023 — ExpertCard.tsx
    T024 — MatchBadge.tsx
    T025 — ExpertFilters.tsx
  Sequential after T021:
    T022 — connect.ts route
  Sequential after group A:
    T026 — ExpertsGrid.tsx
  Sequential after T022 + T026:
    T027 — connect/page.tsx
  Parallel with T027:
    T028 — connect/error.tsx
```

### Phase 4 (US2 — Edit Profile)
```
After T029 + T030 tests confirmed failing:
  Parallel group (frontend components, no mutual deps):
    T033 — useAvatarUpload.ts
    T034 — AvatarUploader.tsx
    T035 — BioEditor.tsx
    T036 — SkillsEditor.tsx
    T037 — ProfileHeader.tsx
    T038 — AchievementShelf.tsx
    T039 — ActivityFeed.tsx
  Sequential after T031:
    T032 — profile.ts route
  Sequential after all components:
    T040 — LifterExtras.tsx
    T041 — profile/page.tsx
  Parallel with T041:
    T042 — profile/error.tsx
```

### Phase 10 (US8 — Data Rights)
```
After T074, T075, T076 (tests confirmed failing — run in parallel):
  Parallel group:
    T077 — revokeClerkSession BullMQ job
    T078 — data.service.ts
  Sequential after T078:
    T079 — data.ts route
  Parallel group (frontend):
    T080 — DataPrivacySection.tsx
    T081 — DangerZoneSection.tsx
    T082 — PlanBillingSection.tsx
  Sequential after T080, T081, T082:
    T083 — update settings/page.tsx
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL — blocks all stories)
3. Complete Phase 3: US1 — Expert Grid
4. **STOP and VALIDATE**: seed 10 experts, sign in as riser-alice, verify expert cards + match % + filters work
5. Demo-ready: Connect page Experts tab fully functional

### Incremental Delivery

1. Setup + Foundational → foundation ready
2. US1 (Expert Grid) → demo-able MVP: Risers can discover experts
3. US2 (Edit Profile) → users can build complete profiles, improving match quality
4. US3 (Public Profile) → shareable profiles, trust building
5. US4 + US5 (Network tabs) → social layer: connections and peers visible
6. US6 + US7 (Settings) → users control their data and preferences
7. US8 (Data Rights) → GDPR/DPDP compliance complete
8. Phase 11 (Polish) → production-ready quality gates met

---

## Notes

- `[P]` = different files, no incomplete predecessors — safe to parallelize or run concurrently
- `[US#]` maps task to a user story for traceability to `spec.md` user stories
- TDD is mandatory: write tests, confirm they FAIL, then implement until GREEN
- Commit after each phase or logical group of tasks
- Stop at each **Checkpoint** to validate the story independently before progressing
- Design tokens only — no hardcoded hex values or px values in any component (Constitution VI)
- No raw SQL — all DB access via Drizzle ORM (Constitution VI)
- `audit_logs` table has no ORM update/delete methods — append-only
- `writeAuditLog()` must never include PII in `metadata` field
