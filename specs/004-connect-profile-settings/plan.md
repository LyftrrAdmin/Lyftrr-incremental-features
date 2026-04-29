# Implementation Plan: Connect Page, Profile Pages, and Settings

**Feature**: 004-connect-profile-settings | **Sprint**: 4 | **Date**: 2026-04-17  
**Branch**: `spec-kit/v2`

---

## Technical Context

### Stack Used (No New Packages)

| Layer | Technology |
|---|---|
| Frontend | Next.js App Router, React 19, Tailwind 4 (design tokens), Zustand, React Query |
| Backend | Express + TypeScript on Cloud Run |
| Database | PostgreSQL (Cloud SQL) + Drizzle ORM + Redis (BullMQ) |
| Auth | Clerk (session cookies) |
| Storage | GCP Cloud Storage (pre-signed PUT URLs for avatar upload — Decision 1) |
| Shared Types | `libs/types` (Zod schemas — Constitution IX) |
| Shared Utils | `libs/utils` (`computeMatchScore` — Decision 3) |
| Shared Constants | `libs/constants/skills.ts` (already exists) |
| New npm packages | **Zero** — Decision 6: native browser APIs + React 19 built-ins sufficient |

### New Shared Library Files

| File | Purpose |
|---|---|
| `libs/utils/src/match-score.ts` | `computeMatchScore()` — 5-signal client-side match % (Decision 3) |
| `libs/types/src/connect.ts` | Zod schemas for connect-api.ts types |
| `libs/types/src/profile.ts` | Zod schemas for profile-api.ts types |
| `libs/types/src/settings.ts` | Zod schemas for settings-api.ts types |

### New Database Objects

| Object | Type | Notes |
|---|---|---|
| `user_settings` | New table | Notification prefs + privacy settings, one row per user |
| `audit_logs` | New table | Append-only privileged-action log (Constitution VII) |
| `profiles.skills_to_develop` | New column | JSON array of SkillKey |
| `profiles.expertise_areas` | New column | JSON array of SkillKey (Lifters/Dual) |
| `profiles.availability` | New column | JSON array of AvailabilitySlot |

Migration file: `apps/backend/src/db/migrations/0004_connect_profile_settings.ts`

---

## Constitution Check

| Principle | Status | Compliance Notes |
|---|---|---|
| I — Impact Over Revenue | ✅ | All copy uses "session value", "value created", "lives impacted". No "earnings" or "price" in any endpoint or UI label. |
| II — AI Enhances, Never Replaces | ✅ N/A | No AI features in Sprint 4. `computeMatchScore()` is a deterministic formula, not AI. |
| III — Three User Types | ✅ | All endpoints and UI sections handle Riser/Lifter/Dual. Settings sections conditionally visible by userType. Expert grid shows lifter + dual. Network tab varies by type. |
| IV — Mobile-First, India-Optimised | ✅ | No new packages → zero bundle impact. Expert grid switches to single-column at 375px. All pages must pass Lighthouse ≥95 (SC-006). Target ≤500KB initial bundle (SC-007). |
| V — Config-Driven Navigation | ✅ | `/connect`, `/profile`, `/settings` MUST be added to `nav.config.ts` (no direct nav component edits). |
| VI (Design Tokens) | ✅ | Riser=cyan, Lifter=gold, Dual=purple badges use existing Tailwind tokens. No hardcoded hex values in component code. Verification badge uses design token `text-success`. |
| VI (Data Integrity) | ✅ | All DB access via Drizzle ORM. No raw SQL. `audit_logs` table has no ORM update/delete methods. Account deletion runs in a single `db.transaction()`. |
| VII — Compliance-First | ✅ | GDPR/DPDP Art 17/13: data export, account deletion (hard delete + anonymise), consent withdrawal all implemented. `audit_logs` entries for every privileged action. PII never logged. |
| VIII — Graceful Degradation | ✅ | `error.tsx` boundaries for `/connect`, `/profile`, `/settings`, `/profile/[username]`. GCS upload error: show inline error, preserve existing avatar. Clerk revocation fallback: BullMQ `revokeClerkSession` job (Decision 5). |
| IX — Shared Type Contracts | ✅ | All types from `contracts/connect-api.ts`, `profile-api.ts`, `settings-api.ts` added to `libs/types` as Zod schemas. Backend validates all incoming requests against these schemas. |
| X — Background Job Design | ✅ | `revokeClerkSession` BullMQ job: idempotent (Clerk revoke is idempotent), max 3 retries, exponential backoff, logs start/success/failure (no PII). Dead-letters on max retries. |
| XI — Rate Limiting | ✅ | `/api/connect/experts`: 100 req/min per auth user. `/api/settings/username/check`: 20 req/min per user. `/api/data/export`: 5 req/hour per user. `/api/data/account` (DELETE): 3 req/hour per user. |
| XIII — Clean Code | ✅ | Max 30 lines per function. Guard clauses over nested if-else. No magic strings — use `AUDIT_ACTIONS` constant. `computeMatchScore()` split into 5 sub-signal functions (one per signal). |
| XIV — TDD (Non-Negotiable) | ✅ | All tests written FIRST. Failing tests committed before implementation. Coverage targets: ≥80% backend, ≥70% frontend non-UI logic. |

---

## Project Structure

```
apps/
  backend/
    src/
      db/
        migrations/
          0004_connect_profile_settings.ts   ← NEW
        schema/
          user-settings.ts                   ← NEW
          audit-logs.ts                      ← NEW
        seeds/
          sprint-4-connect-profile-settings.ts ← NEW
      routes/
        connect.ts                           ← NEW (GET /api/connect/experts, /network)
        profile.ts                           ← NEW (GET/PUT /api/profile, avatar upload-url, GET /api/profile/:username)
        settings.ts                          ← NEW (all settings + username check)
        data.ts                              ← NEW (export, delete account, withdraw consent)
      services/
        connect.service.ts                   ← NEW
        profile.service.ts                   ← NEW
        settings.service.ts                  ← NEW
        data.service.ts                      ← NEW
      jobs/
        revoke-clerk-session.ts              ← NEW (BullMQ job — Clerk revocation fallback)
      middleware/
        rate-limit.ts                        ← MODIFY (add new endpoint tiers)

  frontend/
    src/
      app/
        (app)/
          connect/
            page.tsx                         ← NEW
            error.tsx                        ← NEW
          profile/
            page.tsx                         ← NEW (My Profile — editable)
            error.tsx                        ← NEW
            [username]/
              page.tsx                       ← NEW (Public profile — read-only)
              error.tsx                      ← NEW
          settings/
            page.tsx                         ← NEW
            error.tsx                        ← NEW
      components/
        connect/
          ExpertsGrid.tsx                    ← NEW
          ExpertCard.tsx                     ← NEW
          ExpertFilters.tsx                  ← NEW
          NetworkTab.tsx                     ← NEW
          ConnectionCard.tsx                 ← NEW
          PeerCard.tsx                       ← NEW
          MatchBadge.tsx                     ← NEW
        profile/
          ProfileHeader.tsx                  ← NEW
          BioEditor.tsx                      ← NEW
          SkillsEditor.tsx                   ← NEW
          AchievementShelf.tsx               ← NEW
          ActivityFeed.tsx                   ← NEW
          LifterExtras.tsx                   ← NEW (expertise, availability, stats)
          AvatarUploader.tsx                 ← NEW
        settings/
          SettingsSidebar.tsx                ← NEW
          AccountSection.tsx                 ← NEW
          CareerSection.tsx                  ← NEW
          ExpertiseSection.tsx               ← NEW
          NotificationsSection.tsx           ← NEW
          PrivacySection.tsx                 ← NEW
          PlanBillingSection.tsx             ← NEW
          DataPrivacySection.tsx             ← NEW
          DangerZoneSection.tsx              ← NEW
      hooks/
        useDebounce.ts                       ← NEW (native setTimeout — no library)
        useAvatarUpload.ts                   ← NEW
      config/
        nav.config.ts                        ← MODIFY (add /connect, /profile, /settings)

libs/
  types/
    src/
      connect.ts                             ← NEW (Zod schemas from connect-api.ts)
      profile.ts                             ← NEW (Zod schemas from profile-api.ts)
      settings.ts                            ← NEW (Zod schemas from settings-api.ts)
      index.ts                               ← MODIFY (re-export new type files)
  utils/
    src/
      match-score.ts                         ← NEW (computeMatchScore + 5 sub-signal fns)
      index.ts                               ← MODIFY (export computeMatchScore)
  constants/
    skills.ts                                ← EXISTS (no changes)
```

---

## Implementation Phases

### Phase A — Shared Foundation (Prerequisite for all phases)

1. Write `libs/utils/src/match-score.ts` — failing tests first, then implement
   - 5 sub-signal functions + `computeMatchScore(viewer, expert)` → number (0–100)
   - Tests in `libs/utils/src/__tests__/match-score.test.ts`

2. Write Zod schemas in `libs/types/src/connect.ts`, `profile.ts`, `settings.ts`
   - Derive from contracts in `specs/004-connect-profile-settings/contracts/`
   - Re-export from `libs/types/src/index.ts`

3. Write Drizzle schema files:
   - `apps/backend/src/db/schema/user-settings.ts` — `userSettings` table
   - `apps/backend/src/db/schema/audit-logs.ts` — `auditLogs` table

4. Write and run migration `0004_connect_profile_settings.ts`:
   - Create `user_settings` and `audit_logs` tables
   - Alter `profiles`: add `skills_to_develop`, `expertise_areas`, `availability` columns

5. Update `nav.config.ts` to include `/connect`, `/profile`, `/settings` routes

**Exit criteria**: `npx drizzle-kit migrate` succeeds; all type tests pass; `computeMatchScore` unit tests green.

---

### Phase B — Connect Page: Expert Grid (US1)

**Backend**:

1. Write integration tests for `GET /api/connect/experts` (failing first):
   - Happy path with filters, 401 unauthenticated, privacy exclusion (FR-009), pagination
2. Implement `connect.service.ts`:
   - `getExperts(viewerId, queryParams)` — server-side filter + privacy exclusion + sort
   - Returns `ExpertsResponse` — no match % (client-side concern)
3. Implement `connect.ts` route with rate limiting (100 req/min per auth user)
4. Apply Zod validation on query params

**Frontend**:

1. Write `ExpertCard.tsx` — renders avatar, name, role, company, user type badge, expertise tags, match %, verification badge, "Request Session" CTA
2. Write `MatchBadge.tsx` — calls `computeMatchScore()` with viewer profile data from Zustand/React Query
3. Write `ExpertFilters.tsx` — native `<select>` elements (no library)
4. Write `ExpertsGrid.tsx` — renders `ExpertCard` grid with sort, filter, search
5. Write `connect/page.tsx` — server component loads initial data, tabs "Experts" | "Network"
6. Write `connect/error.tsx` — error boundary

**Exit criteria**: US1 acceptance scenarios 1–7 pass (manual + integration tests).

---

### Phase C — Profile: My Profile Editable (US2)

**Backend**:

1. Write integration tests for `GET /api/profile`, `PUT /api/profile`, `POST /api/profile/avatar/upload-url` (failing first)
2. Implement `profile.service.ts`:
   - `getMyProfile(userId)` → `MyProfileResponse`
   - `updateProfile(userId, patch)` → updated `MyProfileResponse`
   - `getAvatarUploadUrl(userId, contentType, fileSizeBytes)` → `AvatarUploadUrlResponse`
     - Generate GCS signed PUT URL via `@google-cloud/storage` (already in backend deps)
     - Validate: max 5 MB, allowed MIME types only
3. Implement `profile.ts` route
4. Implement `audit_logs` write helper: `writeAuditLog(actorUserId, action, entityType, entityId, metadata)`

**Frontend**:

1. Write `AvatarUploader.tsx` — `<input type="file">` + fetch() to signedUrl + PUT /api/profile
2. Write `BioEditor.tsx` — inline edit with `useActionState` + 500-char counter
3. Write `SkillsEditor.tsx` — tag list with add/remove using `libs/constants/skills.ts` keys
4. Write `ProfileHeader.tsx` — avatar, name, role, company, user type badge
5. Write `AchievementShelf.tsx` — badge icons from `user_badges`
6. Write `ActivityFeed.tsx` — last 20 activity_feed items
7. Write `LifterExtras.tsx` — expertise areas, availability, verification badge, sessions/lives stats
8. Write `profile/page.tsx`
9. Write `profile/error.tsx`

**Exit criteria**: US2 acceptance scenarios 1–7 pass. Avatar upload e2e verified with real GCS pre-signed URL in dev.

---

### Phase D — Profile: Public Profile (US3)

**Backend**:

1. Write integration tests for `GET /api/profile/:username` (failing first):
   - Happy path, 404 not found, privacy filtering, own-profile redirect hint
2. Extend `profile.service.ts`:
   - `getPublicProfile(viewerId, username)` → `PublicProfileResponse`
   - Apply privacy settings: mask fields if `profile_visibility = 'connections_only'` and viewer not connected
   - `isConnected` = viewer and owner share ≥1 completed session

**Frontend**:

1. Write `profile/[username]/page.tsx` — server component; redirects to `/profile` if `isOwnProfile`
2. Write `profile/[username]/error.tsx`
3. Reuse profile components in read-only mode (no edit controls rendered when `isOwnProfile: false`)

**Exit criteria**: US3 acceptance scenarios 1–4 pass.

---

### Phase E — Connect Page: Network Tab (US4, US5)

**Backend**:

1. Write integration tests for `GET /api/connect/network` (failing first):
   - Lifter: connections list, empty state
   - Riser: peers list with `peerMatchScore`, empty state
   - Dual: both populated
2. Extend `connect.service.ts`:
   - `getNetwork(userId, userType)` → `NetworkResponse`
   - Lifter path: query sessions JOIN users JOIN profiles → ConnectionCardData[]
   - Riser path: peer scoring (5-signal, server-side for `peerMatchScore`); exclude self
   - Dual path: both

**Frontend**:

1. Write `ConnectionCard.tsx` — avatar, name, role, shared skills highlighted
2. Write `PeerCard.tsx` — avatar, name, current role, shared skills, peer match score
3. Write `NetworkTab.tsx` — renders correct card list based on userType; empty state
4. Wire up Network tab in `connect/page.tsx`

**Exit criteria**: US4 acceptance scenarios 1–3 and US5 scenarios 1–3 pass.

---

### Phase F — Settings: Account, Career, Expertise (US6)

**Backend**:

1. Write integration tests for all settings endpoints (failing first)
2. Implement `settings.service.ts`:
   - `getSettings(userId)` → `SettingsResponse`
   - `updateAccount(userId, data)` — validate uniqueness, write audit log
   - `updateCareer(userId, data)` — 403 if userType = 'lifter'
   - `updateExpertise(userId, data)` — 403 if userType = 'riser'
   - `checkUsernameAvailable(username, currentUserId)` → boolean
3. Implement `settings.ts` route with rate limits:
   - Username check: 20 req/min per user
4. Implement `useDebounce.ts` hook (300ms, native `setTimeout`/`clearTimeout`)

**Frontend**:

1. Write `SettingsSidebar.tsx` — vertical nav; scroll-spy to sections
2. Write `AccountSection.tsx` — name, username (debounced check), avatar (reuse `AvatarUploader`), email read-only
3. Write `CareerSection.tsx` — currentRole, goalRole, currentSkills, skillsToDevelop (conditional on Riser/Dual)
4. Write `ExpertiseSection.tsx` — expertiseAreas, bio, availability (conditional on Lifter/Dual)
5. Write `settings/page.tsx`
6. Write `settings/error.tsx`

**Exit criteria**: US6 acceptance scenarios 1–5 pass.

---

### Phase G — Settings: Notifications and Privacy (US7)

**Backend**:

1. Write integration tests for notification + privacy update endpoints (failing first)
2. Extend `settings.service.ts`:
   - `updateNotifications(userId, data)` — validate quiet_hours: both or neither must be set
   - `updatePrivacy(userId, data)`

**Frontend**:

1. Write `NotificationsSection.tsx` — toggles using `useActionState`; quiet hours time inputs
2. Write `PrivacySection.tsx` — profile visibility radio + stats toggles

**Exit criteria**: US7 acceptance scenarios 1–3 pass.

---

### Phase H — Settings: Data Rights (US8)

**Backend**:

1. Write integration tests for data export, deletion, consent withdrawal (failing first):
   - Export: correct JSON shape, anonymised counterparty fields
   - Deletion: transaction rollback on error; blocked if pending sessions; audit log written
   - Consent withdrawal: `withdrawn_at` set; audit log written; Clerk session revoked
2. Implement `data.service.ts`:
   - `exportUserData(userId)` → `DataExportPayload`
   - `deleteAccount(userId, confirmationEmail)`:
     - Block if sessions in PENDING/SCHEDULED state (FR-035)
     - `db.transaction()`: delete users, profiles, consent_records, activity_feed; delete or anonymise sessions
     - Write `audit_log` entry: `action = 'account_deleted'`
     - Revoke Clerk session; on failure: enqueue `revokeClerkSession` BullMQ job
   - `withdrawConsent(userId)`:
     - Update `consent_records.withdrawn_at`
     - Write `audit_log` entry: `action = 'consent_withdrawn'`
     - Revoke Clerk session immediately
3. Implement `revokeClerkSession` BullMQ job (fallback — max 3 retries, exponential backoff):
   - `apps/backend/src/jobs/revoke-clerk-session.ts`
4. Implement `data.ts` route with rate limits: export 5 req/hr; DELETE 3 req/hr

**Frontend**:

1. Write `DataPrivacySection.tsx`:
   - "Download my data": trigger GET /api/data/export → `<a download>` click simulation
   - "Delete my account": confirmation input (email), submit calls DELETE /api/data/account
   - "Withdraw consent": single-click confirm → POST /api/data/consent/withdraw
2. Write `DangerZoneSection.tsx` — "Delete my account" card with scroll-link to DataPrivacySection
3. Write `PlanBillingSection.tsx` — current plan, usage stats, "Coming soon" upgrade CTA

**Exit criteria**: US8 acceptance scenarios 1–5 pass. Audit log entries verifiable in DB.

---

### Phase I — Polish and Cross-Cutting (Final)

1. **Lighthouse audits**: run on `/connect`, `/profile`, `/settings`, `/profile/[username]` — fix until ≥95
2. **Bundle analysis**: run `@next/bundle-analyzer` (devDependency — not subject to zero-package rule). Verify initial bundle ≤ 500 KB for Connect + Profile pages.
3. **WCAG 2.1 AA audit**: verify all interactive elements (sort dropdowns, filter selects, skill tag inputs, avatar upload, settings toggles) pass axe-core checks
4. **Mobile viewport**: verify expert grid single-column at 375px; filter drawer on mobile
5. **Empty states**: verify all empty states render (no connections, no peers, no sessions, no activity)
6. **Error boundaries**: smoke-test all `error.tsx` files by temporarily throwing in the page server component
7. **Rate limit headers**: verify 429 + `Retry-After` on all rate-limited endpoints
8. **Coverage gate**: run `npx vitest --coverage` — ensure ≥80% backend, ≥70% frontend non-UI

---

## Test Strategy

### Unit Tests (libs/utils)

| File | What to test |
|---|---|
| `libs/utils/src/__tests__/match-score.test.ts` | Each of 5 signal functions with boundary values; `computeMatchScore` with known inputs → expected outputs; edge cases (empty skills, null industry, 0 XP) |

### Integration Tests (backend)

| Endpoint group | Key scenarios |
|---|---|
| `GET /api/connect/experts` | Filters, privacy exclusion (connections_only), pagination, 401, empty results |
| `GET /api/connect/network` | Lifter connections, Riser peers, Dual both, empty states, 401 |
| `GET /api/profile` | Own profile with all user types, 401 |
| `PUT /api/profile` | Valid update, bio > 500 chars rejected, invalid skill key rejected |
| `POST /api/profile/avatar/upload-url` | Valid MIME, oversized (> 5 MB) rejected, invalid MIME rejected |
| `GET /api/profile/:username` | Public full view, connections_only limited view, 404, own-profile marker |
| `PUT /api/settings/account` | Username update unique, username conflict 409, email unchanged |
| `GET /api/settings/username/check` | Available, taken, rate limit 429 |
| `PUT /api/settings/career` | Riser success, Lifter 403 |
| `PUT /api/settings/expertise` | Lifter success, Riser 403 |
| `PUT /api/settings/notifications` | Full update, quiet_hours one-without-other 422 |
| `PUT /api/settings/privacy` | Enum validation, defaults |
| `GET /api/data/export` | Correct JSON shape, no PII in metadata, counterparty anonymised |
| `DELETE /api/data/account` | Block on pending sessions, full deletion, audit log written |
| `POST /api/data/consent/withdraw` | withdrawn_at set, audit log, session revoked |

### Frontend Non-UI Tests (vitest)

- `computeMatchScore()` correctness (covered in libs/utils tests above)
- `useDebounce` timing behaviour
- Settings form validation logic (username length, bio char count)

---

## Definition of Done

- [ ] All 8 user stories have passing acceptance tests
- [ ] `computeMatchScore()` unit tests pass with ≥ 95% line coverage
- [ ] All backend integration tests pass (happy path + error cases)
- [ ] Overall backend coverage ≥ 80%, frontend non-UI ≥ 70%
- [ ] Lighthouse ≥ 95 on Performance, Accessibility, Best Practices for all 4 new pages
- [ ] Initial JS bundle ≤ 500 KB for Connect and Profile pages
- [ ] WCAG 2.1 AA: all interactive elements pass axe-core
- [ ] Expert grid renders in single column on 375px viewport
- [ ] Avatar upload works end-to-end with real GCS pre-signed URL in dev
- [ ] Data export JSON contains all required fields; downloads within 10 s
- [ ] Account deletion: all PII removed, audit log entry written, Clerk session revoked (or fallback job enqueued)
- [ ] `audit_logs` entries verified in DB for: account_deleted, consent_withdrawn, settings_updated, avatar_uploaded
- [ ] `user_settings` row created on account creation (new users have defaults)
- [ ] `nav.config.ts` updated — no direct nav component edits
- [ ] No hardcoded hex values or px values in component code (Constitution VI)
- [ ] No raw SQL queries (Constitution VI — Drizzle ORM throughout)
- [ ] `revokeClerkSession` BullMQ job: idempotent, max 3 retries, dead-letter on exhaustion
- [ ] All new routes rate-limited (Constitution XI)
- [ ] Sprint 4 seed script produces a working test dataset in < 10 s
- [ ] Migration `0004_connect_profile_settings` is reversible (down migration provided)
