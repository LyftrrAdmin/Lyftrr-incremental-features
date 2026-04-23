# Quickstart: Auth Entry

**Branch**: `spec-kit/v2` | **Date**: 2026-04-23

---

## Seed Data

Run after migrations to populate test users for all auth scenarios.

```ts
// apps/backend/src/db/scripts/seed-auth-entry.ts

// User 1 — Returning Riser (Google, onboarding complete)
const returningRiser = {
  clerk_id: 'user_test_riser_001',
  email: 'riser@example.com',
  name: 'Priya Sharma',
  user_type: 'riser',
};
// oauth_providers row: { provider: 'google', provider_id: 'goog_001', is_primary: true }

// User 2 — Returning Lifter (LinkedIn, onboarding complete, verified)
const returningLifter = {
  clerk_id: 'user_test_lifter_001',
  email: 'lifter@example.com',
  name: 'Arjun Mehta',
  user_type: 'lifter',
};
// oauth_providers row: { provider: 'linkedin', provider_id: 'li_001', is_primary: true }

// User 3 — Dedup test user (Google account, email: shared@example.com)
// Used to test cross-provider collision when LinkedIn sign-in uses same email
const dedupUser = {
  clerk_id: 'user_test_dedup_001',
  email: 'shared@example.com',
  name: 'Dedup Test User',
  user_type: 'riser',
};
// oauth_providers row: { provider: 'google', provider_id: 'goog_dedup_001', is_primary: true }

// User 4 — Apple relay user (email stored as null on oauth_providers)
const appleRelayUser = {
  clerk_id: 'user_test_apple_001',
  email: 'apple.relay.abc123@privaterelay.appleid.com',  // relay address on users table
  name: 'Apple User',
  user_type: 'riser',
};
// oauth_providers row: { provider: 'apple', provider_id: 'apple_001', email: null, is_primary: true }

// User 5 — Discover-tier returning user (for Path B upgrade scenario)
const discoverUser = {
  clerk_id: 'user_test_discover_001',
  email: 'discover@example.com',
  name: 'Free Tier User',
  user_type: 'riser',
  plan_tier: 'discover',
};
// oauth_providers row: { provider: 'google', provider_id: 'goog_discover_001', is_primary: true }
```

---

## Smoke Tests (per user story)

### US1 — New user Path A (Google)

```bash
# Simulate new Google OAuth callback (no existing account)
curl -X GET "http://localhost:3001/api/auth/callback?code=test_code&state=nonce123&provider=google"
# Expected: 302 → /onboarding
# Expected DB: new users row + oauth_providers row (is_primary: true) + sign_up audit_log
```

### US2 — Path B new user (Rise plan)

```bash
# State encodes plan tier: nonce:rise
curl -X GET "http://localhost:3001/api/auth/callback?code=test_code&state=nonce123:rise&provider=google"
# Expected: 302 → /onboarding (with plan badge visible)
# Expected DB: plan_selections row consumed; plan tier stored in session
```

### US3 — Returning user (Google)

```bash
# provider_id goog_001 matches existing user
curl -X GET "http://localhost:3001/api/auth/callback?code=test_code&state=nonce456&provider=google"
# Expected: 302 → /home (riser dashboard)
# Expected DB: sign_in audit_log written; no new users row
```

### US4 — Cross-provider dedup (LinkedIn, email shared@example.com)

```bash
# LinkedIn callback — email matches Google account
curl -X GET "http://localhost:3001/api/auth/callback?code=test_code&state=nonce789&provider=linkedin"
# Expected: 302 → /auth/link-account (NOT a new account created)
# Expected DB: link_attempted audit_log written; no new users row
```

### US5 — Auth failure recovery

```bash
# Provider error simulation (invalid code)
curl -X GET "http://localhost:3001/api/auth/callback?code=INVALID&state=nonce000&provider=google"
# Expected: 302 → /auth/error?reason=provider_error
# Expected DB: auth_failure audit_log written (no user_id, IP address recorded)
```

### Rate limit smoke test

```bash
# Hit the callback 6 times in under 60 seconds from same IP
for i in {1..6}; do
  curl -s -o /dev/null -w "%{http_code}\n" \
    "http://localhost:3001/api/auth/callback?code=test&state=nonce&provider=google"
done
# Expected: first 5 → 302, 6th → 429 with Retry-After header
```
