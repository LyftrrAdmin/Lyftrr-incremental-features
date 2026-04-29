# Research: Pulse AI Engine, Matching Algorithm, Career Trajectory AI, Gamification, and Razorpay Payments

**Feature**: 006-ai-payments-gamification | **Date**: 2026-04-17

---

## Decision 1: XP Grant Idempotency — DB UNIQUE Constraint + INSERT ON CONFLICT

**Decision**: Create a `xp_grants` table with `UNIQUE(user_id, action_type, source_entity_id)`. The XP grant job uses `INSERT INTO xp_grants ... ON CONFLICT DO NOTHING` — if the row already exists, zero rows are inserted and zero XP is awarded. No application-level check needed; the DB constraint is the single source of truth.

**Job flow**:
```ts
const inserted = await db.insert(xpGrants)
  .values({ userId, actionType, sourceEntityId, xpAmount, multiplier })
  .onConflictDoNothing()
  .returning()
// If inserted.length === 0: duplicate — exit no-op
// If inserted.length === 1: apply XP delta to profiles.xp_total, check level threshold
```

**Rationale**: A DB-level UNIQUE constraint is the only reliable idempotency mechanism when the same event can arrive via multiple paths (direct service call, BullMQ retry, webhook re-delivery). Application-level checks ("does this grant exist?") are subject to race conditions under concurrent requests.

**Alternatives considered**:
- Redis-based idempotency key (SET NX): Works but introduces Redis as a dependency for correctness, not just caching. If Redis flushes, idempotency is lost.
- Application-level check before insert: Race condition between check and insert under load.

---

## Decision 2: Razorpay Integration Pattern — Server-Side Order, Client-Side Checkout, HMAC Webhook

**Decision**: Use the `razorpay` npm package (backend only). Three-step flow:
1. **Order creation**: `POST /api/payments/create-order` → `razorpay.orders.create({ amount, currency: 'INR', receipt: sessionBookingRef })` → returns `{ orderId, amount, currency }` to frontend.
2. **Client-side checkout**: Frontend loads Razorpay checkout script (CDN, no npm package) with the order ID. Payment is handled entirely by Razorpay — no card data touches LYFTRR servers.
3. **Webhook validation**: Razorpay sends signed webhook to `POST /api/payments/webhook`. Validation via `razorpay.webhooks.validateWebhookSignature(rawBody, signature, webhookSecret)`. Raw body required — use `express.raw({ type: 'application/json' })` on this endpoint only. On success: create session row, write audit log.

**HMAC re-delivery protection**: Webhook events carry a unique `razorpay_payment_id`. Store it as a UNIQUE constraint on `razorpay_orders.razorpay_payment_id`. A re-delivered webhook fails on conflict — idempotent by design.

**Receipt email**: Postmark HTML template email (no PDF library). The receipt is an HTML email with receipt layout. Spec assumption says "no third-party PDF library" — the email receipt satisfies the user's need for a payment record. The `razorpay_payment_id` and `amount` are included in the email. Postmark sends the email after webhook validation.

**Rationale**: The `razorpay` SDK provides typed methods and built-in HMAC validation. Raw REST calls are possible but require manual auth header management and HMAC implementation (though `crypto` built-in is sufficient). SDK is the cleaner choice given the number of Razorpay API calls in this sprint.

**Alternatives considered**:
- Direct REST calls with `fetch()` + `crypto.createHmac`: Viable but requires 30+ lines of boilerplate for auth headers, error parsing, and HMAC.
- Razorpay Payment Links: Simpler UX but loses embedded checkout experience; also doesn't support the session booking flow's "submit + pay" UX.

---

## Decision 3: Gemini API Integration — `@google-cloud/vertexai` SDK

**Decision**: Use `@google-cloud/vertexai` (backend only). Two use cases:

**Career Trajectory generation**:
```ts
const model = vertexai.getGenerativeModel({ model: 'gemini-2.5-pro' })
const result = await model.generateContent({
  contents: [{ role: 'user', parts: [{ text: trajectoryPrompt }] }],
  generationConfig: { responseMimeType: 'application/json' }
})
```
Response is JSON parsed and validated against a Zod schema. If validation fails → retry once. If < 4 milestones → accept partial result. Job timeout: 55s (leaves 5s buffer within the 60s SLA).

**Pulse insights generation**:
```ts
// Called from Pub/Sub push webhook handler
const insights = await generatePulseInsights(userId, triggerEvent)
// Returns up to 3 PulseInsight objects, each with rationale
```
Gemini called per user per triggering event. Response cached in `pulse_insights` table. If Gemini call exceeds 8s → timeout, log warning, return cached/empty — insight silently skipped (FR-044).

**Rationale**: Official SDK handles auth (ADC - Application Default Credentials on Cloud Run), retry logic, and streaming. Streaming is enabled for trajectory generation to show incremental progress on the frontend skeleton (via polling the trajectory status endpoint).

**Alternatives considered**:
- Direct REST to `generativelanguage.googleapis.com`: Works but requires manual ADC token refresh and lacks TypeScript types.
- LangChain.js: Over-engineered — adds 40+ transitive dependencies for what is a 2-endpoint Gemini integration.

---

## Decision 4: Cloud Pub/Sub — Push Subscription to Express Endpoint

**Decision**: Use Pub/Sub **push subscriptions** (not pull). Pub/Sub sends HTTP POST to `POST /api/pulse/events` on session.completed, session.upcoming, profile.updated, streak.milestone events. The backend validates the OIDC token in the `Authorization: Bearer <token>` header using Google's public JWKS endpoint, then processes the event synchronously.

**Publishing**: Backend publishes events using `@google-cloud/pubsub` client:
```ts
await pubsubClient.topic('lyftrr-events').publishMessage({
  data: Buffer.from(JSON.stringify({ type: 'session.completed', sessionId, userId })),
  attributes: { eventType: 'session.completed' }
})
```

**Receiving**: Express endpoint `POST /api/pulse/events` — validates OIDC token, extracts event, calls `generatePulseInsights()`, stores result in `pulse_insights` table. No PII in Pub/Sub message data — only entity IDs.

**Rationale**: Push subscriptions eliminate the need for a long-running pull worker. The existing Express server already handles HTTP — one more endpoint is simpler than a separate Pub/Sub worker process. OIDC validation prevents unauthorized calls to the endpoint.

**Alternatives considered**:
- Pub/Sub pull subscription in a separate worker: Requires additional Cloud Run service or background thread management.
- Direct service-to-service call (skip Pub/Sub): Tighter coupling — Pulse generation becomes synchronous with the event that triggers it, risking latency spikes.
- BullMQ for Pulse job queue: Possible but mixes Pub/Sub events with BullMQ jobs unnecessarily.

---

## Decision 5: Match Score Computation and Caching

**Decision**: 8-signal score computed in `libs/utils/src/match-score.ts` (extending Sprint 4's 5-signal `computeMatchScore` function to 8 signals). Scores cached in Redis under key `match:${riserId}:${lifterId}` with TTL = 25 hours (ensures nightly refresh without staleness).

**Nightly batch job**: BullMQ `match-score-nightly` job fans out one `match-score-pair` job per (riser, lifter) pair. Each pair job: compute score → write to `match_scores` table → update Redis cache. Job idempotency: `jobId = match-pair:${riserId}:${lifterId}:${date}`.

**Real-time recompute trigger**: On profile update or session completion, `POST /api/matching/recompute/:riserId` enqueues `match-score-pair` jobs for all lifters (bounded to top 200 lifters by engagement level to limit burst).

**Fallback**: If Redis cache miss, synchronous `computeMatchScore()` call → cache result → return. P99 latency for fallback: <500ms (compute) + <5ms (Redis write). Well within the 200ms SLA for cache hits.

**"Growth trajectory similarity" (2%)**: Computed as `jaccardSimilarity(riser.goalSkills, lifter.expertiseAreas)` — Jaccard index of the skill sets. Simple set intersection / union. No semantic embedding needed in Sprint 6 (pgvector similarity search deferred to a future sprint).

**Rationale**: Redis TTL-based caching is the standard pattern for pre-computed scores. The 25h TTL ensures nightly freshness without requiring explicit cache invalidation on every profile update. Real-time recompute is bounded to prevent thundering herd.

**Alternatives considered**:
- PostgreSQL-only (no Redis cache): Match score queries join 5–8 profile tables per pair — too slow for Connect page load with 100+ Lifters.
- pgvector cosine similarity as the primary score: Powerful but requires embedding generation per profile update — complexity out of Sprint 6 scope.

---

## Decision 6: New npm Packages (3 Backend, 0 Frontend)

**Decision**: Exactly **3 new production npm packages**, all backend-only:
1. `razorpay` — Razorpay Node.js SDK. Order creation, subscription management, webhook HMAC validation. No frontend package needed (Razorpay checkout loads from CDN script tag).
2. `@google-cloud/vertexai` — Gemini 2.5 Pro API. Career trajectory generation, Pulse insight generation. Cloud Run uses ADC — no explicit credential management needed.
3. `@google-cloud/pubsub` — Cloud Pub/Sub client. Publishing events (session.completed, profile.updated, etc.) to Pub/Sub topics for Pulse AI consumption.

**Packages evaluated and rejected**:
- `pdfkit` / `html-pdf-node` / `puppeteer` for PDF receipts: Rejected — spec assumption says no third-party PDF library; Postmark HTML email receipt is equivalent.
- `langchain` for Gemini: Over-engineered — 40+ transitive dependencies for 2 API endpoints.
- `bull-board` / `arena` for BullMQ dashboard: Already added in Sprint 5 (assumption).
- `@google-cloud/pubsub` pull mode worker: Replaced by push subscription endpoint.

**Bundle impact**: All 3 packages are backend-only (Cloud Run). No frontend bundle impact. Constitution IV preserved.
