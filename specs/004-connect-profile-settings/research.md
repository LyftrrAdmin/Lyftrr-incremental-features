# Research: Connect Page, Profile Pages, and Settings

**Feature**: 004-connect-profile-settings | **Date**: 2026-04-17

---

## Decision 1: Avatar Upload Strategy

**Decision**: Backend generates a pre-signed GCS PUT URL → frontend uploads the file directly to GCS → on upload success, frontend calls `PUT /api/profile` with the resulting public URL → backend saves `profiles.avatar_url`.

**Rationale**: Routing large binary payloads through Cloud Run adds latency, memory pressure, and egress cost. Direct-to-GCS via signed URL is the GCP-idiomatic pattern. The pre-signed URL expires in 5 minutes, providing sufficient security without complex token rotation. The backend endpoint `POST /api/profile/avatar/upload-url` generates the URL and returns both the signed PUT URL and the eventual public URL, so the frontend knows what URL to save without a second round-trip.

**Alternatives considered**:
- Backend proxy (multipart upload through Express): Rejected — increases Cloud Run memory usage and adds 100–300ms of unnecessary latency.
- Client uploads directly without backend involvement: Rejected — service account credentials cannot be safely exposed to the browser.
- URL input field (user pastes an image URL): Rejected — security risk (SSRF via URL fetching), poor UX.

---

## Decision 2: Expert Grid Loading — Server-Side Filtering

**Decision**: `GET /api/connect/experts` accepts query parameters for filtering (industry, expertise, availability, experience level) and sorting (most_sessions, recently_active). The server applies all filters including the privacy exclusion (FR-009: "connections only" experts excluded for non-connected viewers). The response returns the full expert data needed for client-side match % computation. "Best Match" sorting is performed client-side after the API response is received.

**Rationale**: Privacy filtering (excluding "connections only" experts) is a server-side concern — doing it client-side would require exposing the private profile data to the browser. Server-side filtering also handles the authentication-aware nature of the connections check correctly. Loading all experts then filtering client-side does not scale and creates privacy leaks.

**Best Match sort exception**: Match % depends on the viewer's own profile data (skills, goal role, XP) cross-referenced with each expert. Computing this server-side would require an O(n) join per viewer per request. The set of experts returned is bounded (≤ 50 per page); computing match % client-side with a pure function is fast (<5ms for 50 cards) and keeps the API clean.

**Alternatives considered**:
- Load all experts + filter client-side: Rejected — leaks private profiles, does not scale beyond 100 users.
- Pre-compute match scores per user pair on the server: Rejected — O(users²) computation; premature optimisation for Sprint 4. Revisit in Sprint 6 when ML matching is introduced.

---

## Decision 3: Client-Side Match % Computation

**Decision**: Export `computeMatchScore(viewerProfile: ViewerMatchData, expert: ExpertCardData): number` as a pure function from `libs/utils/src/match-score.ts`. The function implements the 5-signal formula from FR-006. The API response for `GET /api/connect/experts` includes all expert fields needed for computation (expertiseTags, industry, experienceYears, currentXp).

**5-signal formula**:
```
score = (skillsOverlap × 0.30)
      + (industryMatch × 0.20)
      + (careerStageSimilarity × 0.20)
      + (trajectoryGoalAlignment × 0.20)
      + (xpLevelProximity × 0.10)
```

Where each sub-score is 0–100, and the final result is rounded to a whole number.

Signal computation:
1. **Skills overlap (30%)**: `(|intersection(viewerSkills, expertTags)| / max(|viewerSkills|, |expertTags|, 1)) × 100`
2. **Industry match (20%)**: `viewer.industry === expert.industry ? 100 : 0` (exact match for Sprint 4; fuzzy matching in Sprint 6)
3. **Career stage similarity (20%)**: `max(0, 100 - Math.abs(viewerExpYears - expertExpYears) × 10)` — capped at 0
4. **Trajectory goal alignment (20%)**: `jaccardSimilarity(tokenise(viewerGoalRole), tokenise(expertRole)) × 100`
5. **XP level proximity (10%)**: `max(0, 100 - Math.abs(viewerXpLevel - expertXpLevel) × 25)` (levels 0–7)

**Rationale**: Pure function = easily unit-tested with snapshot data, no server round-trip, deterministic output. The function lives in `libs/utils` (shared) so it can be tested independently of the frontend.

**Alternatives considered**:
- Server-computed match % in API response: Rejected for Sprint 4 (see Decision 2). Will reconsider in Sprint 6.

---

## Decision 4: Username Uniqueness Validation

**Decision**: Dedicated `GET /api/settings/username/check?username=<value>` endpoint returning `{ username, available: boolean }`. Client applies a 300ms debounce before calling. The endpoint is rate-limited at 20 req/min per user (general API tier). The same uniqueness check runs again server-side within `PUT /api/settings/account` before committing.

**Rationale**: A separate lightweight endpoint provides instant feedback on blur without triggering a full settings update. The server-side re-check in the update endpoint prevents race conditions (two users claiming the same username simultaneously).

**Alternatives considered**:
- Check inline in PUT /api/settings/account with a 422 error response: Rejected — users only learn about conflicts on submit, creating a frustrating UX loop.
- Real-time WebSocket validation: Over-engineered for a settings form that is changed infrequently.

---

## Decision 5: Account Deletion + Clerk Session Revocation Fallback

**Decision**: Account deletion runs as a single PostgreSQL transaction (delete PII + write audit log). After the transaction commits, `requireAuth().revokeSession()` is called to invalidate the Clerk session. If Clerk revocation throws a network error or 5xx: log the error with the user ID + request ID (no PII beyond user ID), and enqueue a BullMQ `revokeClerkSession` job (max 3 retries, exponential backoff). The Clerk session TTL (typically 24h) provides an implicit safety net if all retries fail.

**Rationale**: Constitution IX requires a fallback for external service failures. Blocking the deletion transaction on Clerk's availability would degrade reliability and create a bad UX (user's data might not be deleted if Clerk is briefly unavailable). The deleted account has no data remaining in the DB; the worst-case outcome is an orphaned Clerk session valid for up to 24h — acceptable for this edge case.

**Alternatives considered**:
- Block deletion until Clerk confirms: Rejected — makes PII deletion dependent on Clerk uptime.
- Two-phase commit with Clerk: Over-engineered; Clerk does not support 2PC.

---

## Decision 6: No New Production npm Packages

**Decision**: Zero new production npm packages in Sprint 4. All new UI functionality implemented with:
- Avatar upload: Native `<input type="file">` + browser `fetch()` with `Content-Type` header
- Expert grid filters: Native `<select>` elements with Tailwind `form-select` styling
- Settings form sections: React 19 `useActionState` + `useFormStatus` (built-in, no extra library)
- Username debounce: Native `setTimeout`/`clearTimeout` in a custom `useDebounce` hook

**Rationale**: The spec allows up to 2 new packages (clarification Q2) but none are required. Native browser APIs and React 19 built-ins handle all Sprint 4 UI patterns. Avoiding unnecessary packages eliminates bundle budget risk, reduces supply-chain attack surface, and keeps the dependency tree clean.

**Alternatives considered**:
- `cmdk` for combobox filter: Would improve accessibility on the search filter; deferred to Sprint 6 when a proper design system library choice is made.
- `react-hook-form` for settings forms: Would simplify validation; deferred — React 19 `useActionState` is sufficient for the settings form size.
