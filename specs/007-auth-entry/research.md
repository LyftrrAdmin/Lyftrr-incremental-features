# Research: Auth Entry — Landing, OAuth, and New vs Returning User Routing

**Branch**: `spec-kit/v2` | **Date**: 2026-04-23

---

## Decision 1: Plan Selection Persistence Across OAuth Redirect

**Decision**: OAuth `state` parameter (primary) + server-side session (fallback).

**Rationale**: The `state` parameter is a URL-safe, opaque string attached to the OAuth
authorization request and echoed back in the callback. Encoding the selected plan tier
(`discover|rise|accelerate`) directly in the state value (alongside the CSRF nonce) is
the most reliable approach — it survives browser restarts, incognito sessions, and does
not rely on cookies being sent cross-domain. Server-side session is the fallback for the
rare case where the state parameter is stripped by a provider. Both mechanisms are already
available via Clerk's session infrastructure.

**Implementation pattern**: state = `{csrfNonce}:{planTier}` — the backend decodes and
validates the nonce portion for CSRF, and reads the plan portion to restore Path B intent.

**Alternatives considered**:
- `localStorage` only: Lost on OAuth redirect if provider opens in a new tab; not viable.
- Cookie only: Can be blocked by third-party cookie restrictions during OAuth redirect.
- No persistence: Users would lose their plan selection on every provider error or redirect — unacceptable for conversion.

---

## Decision 2: Account Deduplication Check Order

**Decision**: Check by `(provider_id, provider_type)` first, then by `email` (verified emails only).

**Rationale**: Provider ID is the canonical identity token from the OAuth provider and
is globally unique per provider. Email lookup is the dedup fallback for cross-provider
linking. Apple relay emails (`@privaterelay.appleid.com`) are explicitly excluded from
the email lookup — they are stored as a provider-specific identifier and never used as
a cross-provider key. This prevents false dedup matches for users who signed up with Apple
using a relay address and later try Google with their real address.

**Implementation**: Two-phase DB lookup:
1. `SELECT * FROM users JOIN oauth_providers ON ... WHERE provider_id = $1 AND provider = $2`
2. If no match: `SELECT * FROM users WHERE email = $1 AND email NOT LIKE '%privaterelay.appleid.com'`

**Alternatives considered**:
- Email-only lookup: Breaks for Apple relay users; creates false dedup matches.
- Provider ID only: Misses the case where same user signs in with two different providers using the same real email — the whole point of the dedup flow.

---

## Decision 3: Link Account Re-Auth Flow

**Decision**: Full-page redirect to original provider, preserving link intent via state parameter.

**Rationale**: The Link Account flow requires re-authentication with the original provider
to prove ownership before a new provider can be linked. A popup OAuth flow is unreliable
on mobile Safari (blocked by default) and some desktop browsers. A full-page redirect via
the standard OAuth flow, with a `link_intent` flag encoded in the state parameter, is the
most reliable cross-platform approach. On callback, the backend reads the flag to route to
link confirmation rather than standard sign-in.

**State parameter format for link flow**: `{csrfNonce}:link:{pendingProviderId}`

**Alternatives considered**:
- Popup window: Blocked by mobile Safari and many browser popup blockers; rejected.
- Email verification to prove ownership: No provider involvement — weaker proof of identity ownership.

---

## Decision 4: Auth Rate Limiting Strategy

**Decision**: `rate-limiter-flexible` (Redis-backed) re-using the same Redis connection as BullMQ.

**Rationale**: Same library already chosen in spec 001 (Platform Foundation) for general
API rate limiting. Auth endpoints get a stricter limit: 5 req/min/IP (vs 100 req/min for
general API). The Redis sliding-window counter is reset per minute per IP. The `Retry-After`
header value is derived from `msBeforeNext / 1000` (ceiling). Auth failures are rate-limited
separately from successful sign-ins to prevent credential stuffing even when OAuth is used
(the callback endpoint can be hit repeatedly by a bot).

**Limits**:
- `POST /api/auth/callback` (OAuth callback): 5 req/min/IP
- `GET /api/auth/link` (Link Account initiation): 5 req/min/IP
- `POST /api/auth/link/confirm` (Link Account confirmation): 3 req/min/IP (stricter — high-value action)

**Alternatives considered**:
- IP + User-Agent fingerprint: More complex, easier to spoof; standard IP limit is sufficient for auth.
- Clerk-native rate limiting: Clerk has its own limits but they are not configurable at this granularity; platform-level enforcement is the correct layer.

---

## Decision 5: Audit Log Write Timing

**Decision**: Audit log writes are synchronous within the same DB transaction as the auth action.

**Rationale**: SOC 2 requires that every auth event produces a corresponding audit record.
Async writes (fire-and-forget) risk losing the audit entry if the process crashes between
the auth action and the log write. Synchronous writes within the same transaction guarantee
atomicity: either both the auth action and the audit entry commit, or neither does.

**For auth failures** (where no user account exists yet): the audit entry is written in a
separate transaction (no account row to link to), using only IP address and failure reason.
No `user_id` is recorded. This is compliant with SOC 2 because the audit trail is about
the event, not the identity.

**Alternatives considered**:
- BullMQ job for audit writes: Introduces async latency and failure risk; not acceptable for SOC 2 compliance.
- Separate audit DB: Overkill for PI 1; the append-only trigger on `audit_logs` (spec 001) provides sufficient immutability guarantees on the same DB.

---

## Decision 6: LinkedIn Profile Import Error Handling

**Decision**: Silent field omission on partial import; sign-up is never blocked by LinkedIn API failures.

**Rationale**: LinkedIn's API may return partial data (e.g., current role missing if the
user's profile is incomplete) or time out entirely. In either case, the user proceeds to
onboarding with whatever data was successfully imported, and missing fields are left blank
for manual entry. A timeout or API error is logged but does not block account creation.
This prevents LinkedIn API instability from becoming a sign-up blocker.

**Timeout threshold**: 3 seconds. If the LinkedIn profile import does not complete in 3s,
the account is created without imported data and the user proceeds to onboarding.

**Alternatives considered**:
- Block sign-up on LinkedIn import failure: Unacceptable — users would be locked out by a third-party API outage.
- Retry with exponential backoff during sign-up: Adds latency to the sign-up path; the UX cost outweighs the data completeness benefit.
