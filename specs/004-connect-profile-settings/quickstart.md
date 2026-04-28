# Quickstart: Connect Page, Profile Pages, and Settings

**Feature**: 004-connect-profile-settings | **Sprint**: 4

---

## Prerequisites

- Sprint 1–3 migrations applied (`0001_initial`, `0002_gamification`, `0003_home_rise`)
- Sprint 4 migration applied: `0004_connect_profile_settings`
- Clerk dev instance running; at least 3 test users seeded in Clerk
- Backend on `http://localhost:4000`, frontend on `http://localhost:3000`

---

## Seed Data Setup

Run the Sprint 4 seed script:

```bash
npx tsx apps/backend/src/db/seeds/sprint-4-connect-profile-settings.ts
```

### What the seed creates

| User | Type | Details |
|---|---|---|
| `riser-alice` | Riser | Skills: `['sql', 'communication', 'python']`; goal: "Product Manager"; XP: 320 |
| `riser-bob` | Riser | Skills: `['javascript', 'react', 'communication']`; goal: "Frontend Lead"; XP: 150 |
| `lifter-carol` | Lifter | Expertise: `['product_strategy', 'leadership']`; verified; 12 sessions; 9 lives impacted |
| `lifter-dave` | Lifter | Expertise: `['sql', 'data_analysis']`; verification pending; 3 sessions |
| `lifter-eve` | Lifter | Expertise: `['javascript', 'react', 'frontend']`; verified; 22 sessions; 18 lives impacted |
| `dual-frank` | Dual | Skills: `['communication', 'python']`; expertise: `['leadership', 'python']`; verified; 5 sessions |
| `lifter-grace` | Lifter | Expertise: `['product_strategy', 'sql']`; privacy: `connections_only`; 7 sessions |
| `riser-harry` | Riser | Skills: `['sql', 'python']`; goal: "Data Analyst"; XP: 890; peer of alice |
| `riser-iris` | Riser | Skills: `['communication', 'python']`; goal: "Product Manager"; XP: 410; peer of alice |
| `riser-jack` | Riser | Skills: `['react', 'javascript']`; goal: "Frontend Lead"; XP: 200; peer of bob |

**Sessions seeded**:
- `lifter-carol` ↔ `riser-alice`: 2 completed sessions
- `lifter-carol` ↔ `riser-bob`: 1 completed session
- `lifter-dave` ↔ `riser-alice`: 1 completed (carol = alice connection, dave = alice connection)
- `lifter-eve` ↔ `riser-bob`: 3 completed sessions

**user_settings rows**: Created with defaults for all seeded users. `lifter-grace` has `profile_visibility = 'connections_only'`.

---

## User Story Test Scenarios

### US1 — Riser Discovers Experts

**Sign in as `riser-alice`**

1. Navigate to `http://localhost:3000/connect`
   - Expected: Experts tab active; grid shows `lifter-carol`, `lifter-dave`, `lifter-eve`, `dual-frank`, `lifter-dave` — **does NOT show** `lifter-grace` (connections_only, alice not connected)
   - Expected: `lifter-carol` and `lifter-eve` and `dual-frank` show green verified checkmark badge

2. Filter by `industry` = "Technology" (or expertise "sql")
   - Expected: Grid narrows to experts with `sql` in their expertise_areas

3. Sort by "Best Match"
   - Expected: Match % computed client-side; `lifter-dave` (expertise includes 'sql', 'data_analysis' matching alice's skills) ranks above `lifter-eve`

4. Sort by "Most Sessions"
   - Expected: Order: `lifter-eve` (22) → `lifter-carol` (12) → `dual-frank` (5) → `lifter-dave` (3)

5. Click "Request Session" on `lifter-carol`'s card
   - Expected: Navigates to `/profile/lifter-carol`

---

### US2 — User Edits Own Profile

**Sign in as `riser-alice`**

1. Navigate to `http://localhost:3000/profile`
   - Expected: Header shows Alice's avatar, name, role, company, "Riser" badge (cyan)
   - Expected: Bio, skills, achievement shelf, and last 20 activity events visible

2. Click "Edit" on bio, type "Aspiring PM with 3 years in data.", save
   - Expected: Bio updates inline (no reload); new text persisted

3. Add skill "excel" to current skills, remove "python"
   - Expected: Skills section updates; `profiles.current_skills` reflects change

4. Upload a new avatar (JPEG < 5 MB)
   - Expected: POST /api/profile/avatar/upload-url called → file uploaded to GCS → PUT /api/profile with avatarUrl → avatar rendered in header

5. Upload a 6 MB file
   - Expected: "Image must be under 5 MB" error; current avatar unchanged

**Sign in as `lifter-carol`**

6. Navigate to `/profile`
   - Expected: Expertise areas (editable), availability schedule, "Verified" badge, "12 sessions", "9 lives impacted" all visible

---

### US3 — User Views a Public Profile

**Sign in as `riser-alice`**

1. Navigate to `http://localhost:3000/profile/lifter-eve`
   - Expected: Eve's public profile loads; no edit controls; verification badge visible
   - Expected: `isOwnProfile: false`, `isConnected: false`, `limitedView: false` (eve is public)

2. Navigate to `http://localhost:3000/profile/lifter-grace`
   - Expected: Limited view shown ("Connect to see full profile") because grace is `connections_only` and alice is not connected

3. Navigate to `http://localhost:3000/profile/riser-alice` (own profile)
   - Expected: Redirected to `/profile`

4. Navigate to `http://localhost:3000/profile/nonexistent-user`
   - Expected: "Profile not found" page (HTTP 404)

**Sign in as `lifter-carol`** (connected to alice via sessions)

5. Navigate to `http://localhost:3000/profile/lifter-grace`
   - Expected: Wait — carol is NOT connected to grace (no shared session). Still limited view.

---

### US4 — Lifter Views Network

**Sign in as `lifter-carol`**

1. Navigate to `/connect` → Network tab
   - Expected: 2 connection cards shown: `riser-alice`, `riser-bob`
   - Expected: `riser-alice` card shows shared skills (intersection of carol's expertise and alice's skills): `['communication']` highlighted

2. Check empty state: **Sign in as `lifter-dave`** → Network tab
   - Wait — dave has 1 completed session with riser-alice, so 1 card shown. Actually from seed: `lifter-dave ↔ riser-alice: 1 completed`. So dave sees alice.
   - Expected: 1 connection card (riser-alice)

---

### US5 — Riser Views Network (Peers)

**Sign in as `riser-alice`** (skills: sql, communication, python; goal: "Product Manager")

1. Navigate to `/connect` → Network tab
   - Expected: Peer cards for `riser-harry` and `riser-iris` shown (similar skills + goal); `riser-alice` herself excluded from results
   - Expected: Cards sorted by peerMatchScore descending

2. **Sign in as `riser-bob`** → Network tab
   - Expected: `riser-jack` shown as peer (shared skills: react, javascript + similar goal: Frontend Lead)

---

### US6 — User Updates Account and Career/Expertise Settings

**Sign in as `riser-alice`**

1. Navigate to `/settings` → Account section
   - Type "alice-new" in username field, wait for blur
   - Expected: GET /api/settings/username/check?username=alice-new → `{ available: true }` shown inline
   - Type "riser-bob" (taken), wait for blur
   - Expected: "Username not available" shown inline
   - Save with "alice-new"
   - Expected: Username updated; public profile URL now `/profile/alice-new`

2. Navigate to `/settings` → Career section (visible because alice is Riser)
   - Change goal role to "Chief Product Officer"
   - Expected: PUT /api/settings/career succeeds; change reflected in trajectory if applicable

**Sign in as `lifter-carol`**

3. Navigate to `/settings`
   - Expected: Career section NOT visible (carol is pure Lifter); Expertise section IS visible
   - Update availability: add Monday 09:00–12:00
   - Expected: `profiles.availability` updated; slot visible on carol's public profile

**Sign in as `dual-frank`**

4. Navigate to `/settings`
   - Expected: BOTH Career AND Expertise sections visible and independently editable

---

### US7 — Notifications and Privacy

**Sign in as `riser-alice`**

1. Navigate to `/settings` → Notifications
   - Toggle "Match suggestions" OFF, save
   - Expected: `user_settings.match_suggestions = false` persisted

2. Set quiet hours 22:00–07:00, save
   - Expected: `quiet_hours_start = '22:00:00'`, `quiet_hours_end = '07:00:00'` persisted

3. Navigate to Privacy → set profile visibility to "connections only", save
   - Expected: `user_settings.profile_visibility = 'connections_only'`
   - Sign out, sign in as `lifter-carol`, navigate to `/profile/riser-alice`
   - Expected: Limited view shown (carol is connected to alice via sessions — this should show full profile)
   - Sign in as `lifter-eve` (no session with alice), navigate to `/profile/riser-alice`
   - Expected: Limited view

---

### US8 — Data Rights

**Sign in as `riser-alice`** (has completed sessions, activity feed entries)

1. Navigate to `/settings` → Data & Privacy
   - Click "Download my data"
   - Expected: JSON file downloaded within 10s; contains `profile`, `consentRecords`, `sessions`, `activityFeed`
   - Verify sessions with `lifter-carol` are present; counterparty name shown as carol's actual name (counterparty has NOT deleted their account)
   - Verify `activityFeed` is not empty

2. Test deletion blocked: Navigate to Data & Privacy → "Delete my account"
   - First, seed a PENDING session for alice
   - Expected: "You have pending sessions — please complete or cancel them before deleting your account."

3. Test full deletion (use `riser-jack` — no active sessions):
   **Sign in as `riser-jack`**
   - Navigate to `/settings` → Data & Privacy → Delete my account
   - Type wrong email → Expected: button remains disabled
   - Type jack's correct email → click confirm
   - Expected: DELETE /api/data/account called; jack's user/profile/consent/activity deleted; sessions anonymised; audit_log entry written; immediate sign-out
   - Verify: navigate to `/profile/riser-jack` → 404

4. Test consent withdrawal:
   **Sign in as `lifter-dave`**
   - Navigate to Data & Privacy → "Withdraw consent"
   - Click confirm
   - Expected: `consent_records.withdrawn_at` set; audit_log entry (`action = 'consent_withdrawn'`); immediate sign-out
   - Expected: Dave cannot log back in normally (account suspended)

---

## API Smoke Tests (curl)

```bash
# Requires: CLERK_SESSION_TOKEN set to a valid dev session token for riser-alice

# Load all settings
curl -H "Cookie: __session=$CLERK_SESSION_TOKEN" http://localhost:4000/api/settings

# Check username availability
curl "http://localhost:4000/api/settings/username/check?username=alice-new" \
  -H "Cookie: __session=$CLERK_SESSION_TOKEN"
# Expected: { "username": "alice-new", "available": true }

# Get connect experts (no filters)
curl "http://localhost:4000/api/connect/experts" \
  -H "Cookie: __session=$CLERK_SESSION_TOKEN"
# Expected: experts array with lifter + dual users; grace excluded

# Get avatar upload URL
curl -X POST "http://localhost:4000/api/profile/avatar/upload-url" \
  -H "Cookie: __session=$CLERK_SESSION_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"contentType":"image/jpeg","fileSizeBytes":102400}'
# Expected: { "signedUrl": "https://storage.googleapis.com/...", "publicUrl": "https://..." }

# Trigger data export
curl "http://localhost:4000/api/data/export" \
  -H "Cookie: __session=$CLERK_SESSION_TOKEN" \
  -o lyftrr-data-export.json
# Expected: JSON file with profile, consentRecords, sessions, activityFeed
```

---

## Match Score Verification

To verify `computeMatchScore()` client-side:

```typescript
import { computeMatchScore } from 'libs/utils/src/match-score';

const viewer = {
  currentSkills: ['sql', 'communication', 'python'],
  industry: 'technology',
  experienceYears: 3,
  goalRole: 'Product Manager',
  currentXp: 320,
};

const lifterDave = {
  expertiseTags: ['sql', 'data_analysis'],
  industry: 'technology',
  experienceYears: 8,
  role: 'Senior Data Analyst',
  currentXp: 1200,
};

const score = computeMatchScore(viewer, lifterDave);
// Skills overlap: |{sql}| / max(3, 2, 1) = 1/3 * 100 = 33 → 33 * 0.30 = 9.9
// Industry match: same → 100 * 0.20 = 20
// Career stage: |3 - 8| * 10 = 50 → max(0, 100-50) = 50 → 50 * 0.20 = 10
// Goal alignment: jaccard('product manager', 'senior data analyst') ≈ 0 → 0 * 0.20 = 0
// XP proximity: levels differ (alice L2, dave L5) → |2-5| * 25 = 75 → max(0, 25) = 25 → 25 * 0.10 = 2.5
// Total ≈ round(42.4) = 42
console.assert(score === 42, `Expected 42, got ${score}`);
```
