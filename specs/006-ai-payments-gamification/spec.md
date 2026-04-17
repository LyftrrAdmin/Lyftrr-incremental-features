# Feature Specification: Pulse AI Engine, Matching Algorithm, Career Trajectory AI, Gamification System, and Razorpay Payments

**Feature Branch**: `spec-kit/v2`
**Created**: 2026-04-17
**Status**: Draft
**Sprint**: 6

---

## Clarifications

### Session 2026-04-17

- Q: Is the session value a platform-wide constant or per-Lifter configurable for Sprint 6? → A: Platform-wide constant defined in `libs/constants/session-value.ts`. No per-Lifter pricing UI in Sprint 6; per-Lifter pricing deferred to a future sprint.
- Q: Where do Pulse AI insight cards appear on the Home page — replacing the Priority Actions section or in a new dedicated section? → A: Pulse insights replace the Priority Actions section on the Home page (the Sprint 3 static stubs are swapped out). The section is renamed "Pulse Insights" and renders up to 3 AI-generated cards.
- Q: Does "max 3 insights per page visit" mean per HTTP request (fresh on each navigation) or per client session (same 3 persist until page reload)? → A: Per HTTP request — a fresh set of up to 3 insights is fetched on each Home page navigation. The server tracks delivered impressions to enforce idempotency, but the 3-insight cap resets on each request.

---

## Overview

Sprint 6 activates the intelligence layer and the monetisation layer of LYFTRR. The Pulse AI engine delivers proactive, event-driven insights to every user. The real 8-signal matching algorithm replaces the Sprint 4 stub. Career trajectory generation (Gemini) populates the Rise page with AI-authored milestones. The full gamification system (XP, levels, badges, streaks, Lifter metrics) is codified and enforced. Razorpay handles session payments and subscription plans. Together these five systems complete the platform's core loop: discover → book → pay → meet → grow.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Riser Earns XP and Levels Up via the Gamification System (Priority: P1)

A Riser completes a session, submits feedback, and updates their profile. Each action awards XP, with streak multipliers applied. When XP crosses a level threshold, the Riser's level badge updates and an activity event fires. A badge is awarded when a qualifying milestone is reached.

**Why this priority**: XP and levels are the engagement backbone. They feed every other system — streak multipliers, badge eligibility, Pulse insights. All other Sprint 6 features depend on XP being correct and idempotent. This is also the highest-risk system for double-awarding.

**Independent Test**: Seed a Riser at 490 XP (near Explorer threshold). Simulate a session completion event. Verify: XP increments by 100 → 590, level updates to Explorer, `level_up` activity event created, `First Session` badge awarded if not already held. Simulate the same session completion again → XP unchanged (idempotency).

**Acceptance Scenarios**:

1. **Given** a Riser who completes a session, **When** the completion is processed, **Then** 100 XP is awarded (subject to daily cap and streak multiplier), an XP grant record is written, and the session cannot re-award XP.
2. **Given** a Riser whose XP crosses a level threshold, **When** the XP is applied, **Then** their profile level updates to the new tier and a `level_up` activity feed event is created.
3. **Given** a Riser with a 7-day login streak, **When** they earn XP that day, **Then** all XP earned on that day is multiplied by 1.2x; at a 21-day streak the multiplier is 1.5x.
4. **Given** a Riser has completed 5 sessions in a single day, **When** they complete a 6th session, **Then** no additional session XP is awarded for that day (daily cap enforced).
5. **Given** a Riser who earns the "First Session" badge trigger, **When** the badge check runs, **Then** the badge is awarded exactly once and cannot be awarded again (idempotent).
6. **Given** a Lifter who completes a session, **When** the session is marked COMPLETED, **Then** their `lives_impacted` count increments (unique Risers), `value_created` is updated (session value × 0.85), and `return_rate` is recomputed.

---

### User Story 2 — Riser Pays for a Session via Razorpay (Priority: P2)

When a Riser submits a session request in Sprint 5, they are now required to pay the session value before the session enters PENDING state. A Razorpay order is created server-side. The Riser completes payment via the Razorpay checkout. On webhook confirmation, the session enters PENDING. On failure, the Riser is offered a retry without losing their booking data.

**Why this priority**: Payments are the revenue model. Without payment working, no sessions can be transacted commercially. This directly unblocks platform monetisation.

**Independent Test**: Click "Submit Request" on a booking confirmation screen. Verify a Razorpay order is created server-side and its ID is stored. Complete payment in test mode. Verify: session status = PENDING, payment_success audit_log entry written, Riser receives confirmation. Attempt payment again for the same order → no double charge (idempotency).

**Acceptance Scenarios**:

1. **Given** a Riser on the booking confirmation screen (Step 4 from Sprint 5), **When** they click "Submit Request", **Then** a Razorpay order is created server-side and the Razorpay checkout modal opens client-side.
2. **Given** the Razorpay checkout is open, **When** the Riser completes payment successfully, **Then** the server receives and validates the payment webhook (HMAC), the session row is created with `status = 'PENDING'`, and a `payment_success` audit log entry is written.
3. **Given** payment fails or is abandoned, **When** the failure is detected, **Then** the session is NOT created, the Riser sees a "Payment failed — try again" message with their booking data preserved, and a `payment_failure` audit log entry is written.
4. **Given** Razorpay checkout fails to open (provider error), **When** the failure is detected, **Then** a retry CTA is shown with the order ID preserved — the Riser is never double-charged (Constitution VIII).
5. **Given** a payment success webhook, **When** the HMAC signature fails validation, **Then** the webhook is rejected (HTTP 400) and no session or audit entry is created.

---

### User Story 3 — Riser Subscribes to a Plan and Manages Billing (Priority: P3)

A Riser upgrades from Free to Pro or Pro+ via Settings > Plan & Billing. The Razorpay Subscriptions API manages the recurring billing cycle. Plan limits are enforced (e.g., Free = 1 session/month). Subscription events (created, cancelled, renewed) are audit-logged. A PDF receipt is emailed after each session payment.

**Why this priority**: Subscriptions are the primary revenue driver. Plan limits create upgrade incentives. Receipts are a legal requirement for payments.

**Independent Test**: Sign in as a Free plan Riser. Attempt to book a 2nd session in the same month → blocked with upgrade prompt. Click "Upgrade to Pro". Complete Razorpay subscription flow in test mode. Verify: plan updated to Pro, subscription_created audit log entry written, 5-session limit now available.

**Acceptance Scenarios**:

1. **Given** a Free plan Riser who has used their 1 session this month, **When** they attempt to book another session, **Then** they see "You've used your monthly session — upgrade to Pro for 5 sessions" with an upgrade CTA.
2. **Given** a Riser clicking "Upgrade to Pro/Pro+", **When** the Razorpay Subscription checkout completes, **Then** the plan is updated, a `subscription_created` audit log entry is written, and the new session limit applies immediately.
3. **Given** a Riser who cancels their subscription, **When** the cancellation is confirmed, **Then** a `subscription_cancelled` audit log entry is written and the plan reverts to Free at the end of the billing period.
4. **Given** a session payment completes successfully, **When** the webhook is processed, **Then** a PDF receipt is generated and emailed to the Riser via Postmark.
5. **Given** a Riser in Settings > Billing History, **When** the page loads, **Then** all past session payments and subscription events are listed with amounts and dates.

---

### User Story 4 — Riser's Career Trajectory is Generated by AI (Priority: P4)

On first login after onboarding (or on-demand refresh), Gemini 2.5 Pro generates a 4–6 milestone career trajectory based on the Riser's current role, goal role, skills, experience, and industry. The trajectory is stored in the DB and displayed on the Rise page. A Lifter's Legacy Trajectory is similarly generated.

**Why this priority**: The AI trajectory is the core differentiation of the Rise page (Sprint 3 had static stubs). It directly fulfils the platform's "AI Enhances" constitution principle and personalises the growth roadmap.

**Independent Test**: Seed a Riser with current role "Product Manager", goal role "VP Product", 5 years experience, industry "fintech". Trigger trajectory generation. Verify: 4–6 `trajectory_milestones` rows created in DB within 60 seconds, each with name, description, estimated_months, skills_to_develop, recommended_actions. Rise page renders them in order.

**Acceptance Scenarios**:

1. **Given** a Riser who has completed onboarding but has no trajectory yet, **When** they visit the Rise page, **Then** a "Generating your trajectory..." skeleton is shown while the AI call is in progress (no blank screen).
2. **Given** the Gemini API call completes, **When** milestones are returned, **Then** 4–6 milestone cards appear on the Rise page with: name, description, estimated time, skills to develop, and recommended actions. Each milestone has a human-readable rationale (Constitution II).
3. **Given** a Riser clicks "Refresh trajectory" (available once every 30 days), **When** the new trajectory is generated, **Then** the old trajectory is archived (not deleted) and the new one is displayed.
4. **Given** the Gemini API fails or times out, **When** the failure is detected, **Then** the previously generated trajectory is shown (or a "trajectory generating" skeleton if none exists) — the failure is silent to the user and logged for retry (Constitution VIII).
5. **Given** a Lifter with sessions completed and an impact goal set, **When** their Legacy Trajectory is generated, **Then** 4–6 legacy milestone cards appear on their Rise page.

---

### User Story 5 — Riser Sees Accurate Match Scores on the Connect Page (Priority: P5)

The Connect page's match percentage is now computed by the real 8-signal algorithm instead of the Sprint 4 placeholder. Scores are pre-computed nightly and cached. The Connect page serves cached scores in under 200ms. Scores are recalculated in real time when a Riser updates their profile.

**Why this priority**: Match quality directly affects whether Risers book sessions with the right Lifters. The Sprint 4 stub returned incorrect scores; this sprint makes them meaningful.

**Independent Test**: Seed a Riser with goal role "Engineering Manager" and skills "leadership, system design". Seed a Lifter with expertise "engineering management, system design, leadership". Verify match score ≥ 80%. Seed a Lifter with no skill overlap → match score ≤ 20%. Cache served within 200ms on second request.

**Acceptance Scenarios**:

1. **Given** the Connect page loads for a Riser, **When** Lifter cards are rendered, **Then** each card shows a match % computed by the 8-signal algorithm (skill match 30% + experience relevance 20% + role proximity 15% + industry 10% + learning style 10% + availability 8% + engagement 5% + trajectory 2%).
2. **Given** a Riser updates their skills or goal role, **When** the update is saved, **Then** match scores for all Lifters are recomputed and cached within 5 minutes.
3. **Given** cached match scores are requested, **When** the response is served, **Then** it is delivered within 200ms.
4. **Given** a Riser with no profile data, **When** match scores are computed, **Then** a default score of 50% is shown with a prompt to "Complete your profile for accurate matches."

---

### User Story 6 — User Receives Proactive Pulse AI Insights (Priority: P6)

When a user visits the Home page, the Pulse AI engine delivers up to 3 contextually relevant insights based on their recent activity, upcoming sessions, skills gap, and streak state. Insights respect quiet hours and a daily notification cap. Each insight has a human-readable rationale.

**Why this priority**: Pulse AI differentiates LYFTRR from a plain booking platform — it is the "AI enhances" constitution principle in action. It drives engagement and guides users toward high-value actions.

**Independent Test**: Seed a Riser with a session tomorrow and a 7-day streak. Visit the Home page. Verify: at most 3 insight cards appear; one is `session_prep` (session tomorrow); one is `streak_celebration` (7-day streak). Each card shows a rationale sentence. Verify no insights appear during quiet hours (10PM–8AM).

**Acceptance Scenarios**:

1. **Given** a user visits the Home page, **When** insights are loaded, **Then** at most 3 insight cards are shown, each with: icon, title, description, rationale sentence, and a CTA linking to the relevant resource.
2. **Given** an insight has already been delivered in this session, **When** the same insight type is generated again, **Then** it is NOT shown again (idempotent delivery per triggering event).
3. **Given** the current time is within quiet hours (default 10PM–8AM IST), **When** a push notification would be sent, **Then** it is held until after quiet hours. In-page insights are still shown.
4. **Given** a user has already received 2 push notifications today, **When** a 3rd would be triggered, **Then** it is queued for the next day — the daily cap of 2 is enforced.
5. **Given** the Gemini API fails while generating an insight, **When** the failure is detected, **Then** the insight card is silently skipped — no error is shown to the user (Constitution VIII, AI principle II).

---

### Edge Cases

- What if a Riser's XP grant job fires twice with the same `(user_id, action_type, source_entity_id)`? → Second invocation is a no-op — no XP awarded, no duplicate record written.
- What if a Razorpay webhook arrives before the session row is created? → The webhook handler checks for an existing session; if absent, it creates the PENDING session. If the webhook arrives twice, the second is idempotent (session already PENDING — no duplicate).
- What if Gemini returns fewer than 4 milestones? → Retry once. If still < 4, accept partial result and display what was returned with a "More milestones coming…" placeholder for the remainder.
- What if Gemini returns more than 6 milestones? → Truncate to the first 6 and log a warning.
- What if a match score computation is triggered during a nightly batch run AND a real-time profile update simultaneously? → The real-time update wins; it sets a `recomputed_at` timestamp, and the nightly job skips already-recomputed pairs (idempotency via timestamp comparison).
- What if a Lifter has zero completed sessions when Legacy Trajectory is requested? → Display a "Complete your first session to generate your Legacy Trajectory" placeholder. Do not call Gemini.
- What if a subscription renewal payment fails? → Razorpay sends a `subscription.charged.failed` webhook; the plan remains active for the grace period (per Razorpay defaults: 3 retries over 7 days). After exhaustion, plan reverts to Free; user is notified via in-app notification and email.
- What if a Riser exceeds their Free plan session limit but their subscription renewal has not yet processed? → Enforce the limit — do not allow over-quota sessions. Show "Your plan renewal is processing — check back shortly."
- What if the Pulse AI insight would include the user's name or sensitive data in the job payload? → Job payloads MUST NOT contain PII — only entity IDs. The insight text is generated at runtime from the template, not stored in the job.
- What if a badge trigger fires before the user's XP has been committed to the DB (race condition)? → Badge checks run as part of the XP grant job transaction. Both writes are atomic — badge check uses the XP value after the grant is applied.

---

## Requirements *(mandatory)*

### Functional Requirements

**Gamification — XP System**

- **FR-001**: When a Riser completes a session, 100 XP MUST be awarded. The same session completion MUST NOT award XP more than once (idempotency key: `user_id + 'session_complete' + session_id`).
- **FR-002**: When a Riser receives feedback on a session, 20 XP MUST be awarded (idempotency key: `user_id + 'feedback_received' + feedback_id`).
- **FR-003**: When a Riser updates their profile, 10 XP MUST be awarded (idempotency key: `user_id + 'profile_update' + date`). Profile update XP is limited to once per calendar day.
- **FR-004**: When a Riser achieves a 7-day login streak, 50 XP MUST be awarded per login day at 1.2x multiplier applied to all XP earned that day. At 21 days, the multiplier is 1.5x.
- **FR-005**: Session completion XP MUST be capped at 5 completions per calendar day per user. Completions beyond the daily cap award 0 XP.
- **FR-006**: When a Riser's XP total crosses a level threshold, their `profiles.current_level` MUST be updated and a `level_up` activity feed event MUST be created.
- **FR-007**: Level thresholds: Starter (0), Explorer (500), Climber (1500), Achiever (3000), Trailblazer (6000), Visionary (10000), Luminary (16000), Legend (25000+). These values MUST be sourced from `libs/constants/xp-levels.ts`.
- **FR-008**: When a badge trigger condition is met, the badge MUST be awarded exactly once. Re-triggering the same condition MUST NOT award a duplicate badge.
- **FR-009**: The 10 Riser badges: First Session, 5 Sessions, 10 Sessions, First Milestone, First Streak, 7-Day Streak, 21-Day Streak, Profile Complete, First Review Given, Referred a Friend. Badge definitions MUST be sourced from `libs/constants/badges.ts`.

**Gamification — Lifter Metrics**

- **FR-010**: When a session completes, the Lifter's `lives_impacted` (unique Riser count) MUST be recomputed. The same Riser's repeat sessions do NOT increase this count.
- **FR-011**: The Lifter's `value_created` MUST be updated: `sum(session_value_inr) × 0.85` across all completed sessions.
- **FR-012**: The Lifter's `return_rate` MUST be computed as: `(Risers with ≥2 sessions) / (total unique Risers)`, updated on each session completion.
- **FR-013**: The Lifter's `legacy_score` MUST be computed as: `(40% × sessions_completed_pct) + (30% × return_rate) + (20% × avg_star_rating_pct) + (10% × streak_score_pct)`. Updated on each session completion.
- **FR-014**: Lifter levels: Mentor (0–24 sessions), Guide (25–99), Champion (100–499), Legend (500+). Stored as `profiles.lifter_level`.

**Session Payments**

- **FR-015**: When a Riser clicks "Submit Request" on the booking confirmation screen, a Razorpay order MUST be created server-side before the checkout opens. The order amount equals the platform-wide session value constant defined in `libs/constants/session-value.ts`. Per-Lifter pricing is out of scope for Sprint 6.
- **FR-016**: The Razorpay checkout MUST open client-side with the server-generated order ID. Payment completion is handled entirely by Razorpay — no card data passes through the LYFTRR backend.
- **FR-017**: On payment success, the Razorpay webhook MUST be received and HMAC-validated. Only after validation MUST the session row be created with `status = 'PENDING'` and a `payment_success` audit log entry written.
- **FR-018**: On payment failure or abandonment, the session MUST NOT be created. The Riser MUST be shown a retry option with the booking data preserved. A `payment_failure` audit log entry MUST be written.
- **FR-019**: If the Razorpay checkout fails to open (network error, provider outage), a retry CTA with the preserved order ID MUST be shown. The same order ID MUST be reused — no new order is created — preventing double-charge (Constitution VIII).
- **FR-020**: No card data, CVV, or raw payment instrument details MUST be stored or logged at any point. Only `razorpay_payment_id`, `order_id`, and `amount` are stored in audit logs.

**Subscription Plans**

- **FR-021**: Three plans MUST be enforced: Free (1 session/month), Pro (5 sessions/month, priority matching), Pro+ (unlimited sessions, on-demand AI trajectory refresh). Plan is stored on `users.plan`.
- **FR-022**: When a Riser attempts to book beyond their monthly session quota, they MUST be blocked with an upgrade prompt and no session or payment is initiated.
- **FR-023**: Plan upgrades MUST be managed via Razorpay Subscriptions API. On subscription creation webhook, `users.plan` MUST be updated and a `subscription_created` audit log entry written.
- **FR-024**: On subscription cancellation, a `subscription_cancelled` audit log entry MUST be written and the plan reverts to Free at the end of the billing period.
- **FR-025**: After each successful session payment, a PDF receipt MUST be generated and emailed to the Riser via Postmark. The receipt includes: session date, Lifter name, amount paid, order ID.
- **FR-026**: Settings > Billing History MUST list all past session payments and subscription events with date, amount, and status.

**Career Trajectory AI**

- **FR-027**: When a Riser visits the Rise page for the first time after onboarding and no trajectory exists, a Gemini 2.5 Pro generation MUST be triggered. A "Generating your trajectory..." skeleton MUST be displayed immediately — no blank screen.
- **FR-028**: The generated trajectory MUST contain 4–6 milestones, each with: name (max 60 chars), description (max 300 chars), estimated_months (integer), skills_to_develop (string array), recommended_actions (string array), and rationale (max 200 chars — human-readable explanation, Constitution II).
- **FR-029**: Trajectory milestones MUST be stored in the `trajectory_milestones` table (Sprint 3 schema) and displayed on the Rise page in order.
- **FR-030**: On-demand trajectory refresh MUST be available once every 30 days for all plans; Pro+ users may refresh at any time. A refresh archives the previous trajectory and generates a new one.
- **FR-031**: If trajectory generation fails or exceeds 60 seconds, the previously stored trajectory (or skeleton) MUST be shown — the failure MUST be logged and silently retried (Constitution VIII, Constitution II).
- **FR-032**: Lifter Legacy Trajectory generation MUST be triggered after the Lifter's first completed session. Input: expertise areas, impact goal (from `profiles.impact_goal`), sessions completed. Output: 4–6 legacy milestones stored in `legacy_milestones` table.

**Real Matching Algorithm**

- **FR-033**: Match scores MUST be computed using the 8-signal formula: skill match (30%), experience relevance (20%), role proximity (15%), industry match (10%), learning style compatibility (10%), availability alignment (8%), engagement level (5%), growth trajectory similarity (2%).
- **FR-034**: Match scores MUST be pre-computed nightly for all Riser-Lifter pairs via a BullMQ batch job and cached in Redis. Cached scores MUST be served in under 200ms.
- **FR-035**: Match scores MUST be recomputed within 5 minutes when a Riser updates their profile, completes a session, or adds new skills.
- **FR-036**: The matching batch job MUST be idempotent (key: `riser_id + lifter_id + triggered_by`). Re-running the nightly batch MUST NOT produce duplicate cache writes.
- **FR-037**: If no cached score exists for a pair, a synchronous fallback computation MUST be performed at request time. The result is then cached for subsequent requests.
- **FR-038**: A Riser with an incomplete profile (missing goal role or skills) MUST receive a default score of 50% with a "Complete your profile for accurate matches" prompt.

**Pulse AI Engine**

- **FR-039**: Up to 3 Pulse insight cards MUST be shown per Home page navigation request, replacing the Priority Actions section (Sprint 3 static stubs) and renaming it "Pulse Insights". Cards are generated from the 8 supported types: `nudge`, `session_prep`, `progress_summary`, `match_suggestion`, `resource_recommendation`, `milestone_alert`, `streak_celebration`, `next_step_guidance`. A fresh set of up to 3 insights is fetched on each navigation; the server tracks delivered impressions via `PulseInsight.delivered_at` to enforce idempotency across types, but the 3-card cap resets per request.
- **FR-040**: Each insight MUST include a human-readable rationale sentence explaining why it was generated (Constitution II).
- **FR-041**: Insight delivery MUST be idempotent: the same insight (same `user_id + insight_type + triggering_event_id`) MUST NOT be delivered twice.
- **FR-042**: Push notifications from Pulse MUST be capped at 2 per user per day. Quiet hours (default 10PM–8AM user-local time) MUST be respected — notifications are held, not dropped.
- **FR-043**: Pulse AI insights MUST be generated via Gemini 2.5 Pro on Cloud Pub/Sub events. The SLA for generation and delivery is < 10 seconds from the triggering event.
- **FR-044**: If Gemini fails while generating an insight, the failure MUST be logged and the insight silently skipped — no error is surfaced to the user.
- **FR-045**: No PII MUST appear in Pulse job payloads — only entity IDs (user_id, session_id, etc.). Insight text is rendered at delivery time from a template.

### Key Entities

- **XpGrant**: `id`, `user_id`, `action_type` (session_complete | feedback_received | profile_update | milestone_reached | referral | streak_bonus), `source_entity_id` (session_id, feedback_id, etc.), `xp_amount`, `multiplier` (1.0 | 1.2 | 1.5), `created_at`. UNIQUE on `(user_id, action_type, source_entity_id)`.
- **Badge**: `id`, `user_id`, `badge_type` (enum of 10 types), `awarded_at`. UNIQUE on `(user_id, badge_type)`.
- **MatchScore**: `id`, `riser_id`, `lifter_id`, `score` (0–100), `breakdown` (JSONB — {skill_match, experience_relevance, role_proximity, industry_match, learning_style, availability, engagement, trajectory}), `computed_at`. UNIQUE on `(riser_id, lifter_id)`.
- **PulseInsight**: `id`, `user_id`, `insight_type` (enum of 8 types), `triggering_event_id`, `content` (JSONB — title, description, rationale, cta_url), `delivered_at`, `dismissed_at` (nullable). UNIQUE on `(user_id, insight_type, triggering_event_id)`.
- **RazorpayOrder**: `id`, `user_id`, `session_booking_ref` (temporary reference before session is created), `razorpay_order_id`, `amount_paise`, `currency` (INR), `status` (created | paid | failed), `created_at`.
- **SubscriptionRecord**: `id`, `user_id`, `plan` (free | pro | pro_plus), `razorpay_subscription_id`, `status` (active | cancelled | past_due), `current_period_start`, `current_period_end`, `created_at`.
- **CareerTrajectory** / **TrajectoryMilestone**: Already defined in Sprint 3 schema. Sprint 6 adds AI-generated content instead of static stubs.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: XP is awarded correctly and idempotently for all 6 action types. Re-triggering any action with the same source entity produces zero additional XP (verified by unit test and DB row count).
- **SC-002**: Razorpay checkout opens within 3 seconds of the Riser clicking "Submit Request" on a stable connection.
- **SC-003**: Payment webhook processing (HMAC validation → session creation → audit log) completes within 5 seconds of webhook receipt.
- **SC-004**: Career trajectory generation completes within 60 seconds end-to-end (Gemini call + DB write + Rise page render). Skeleton is shown within 500ms of page load during generation.
- **SC-005**: Match scores are served from cache in under 200ms for 99% of Connect page loads after the nightly batch completes.
- **SC-006**: Pulse insights appear on the Home page within 2 seconds of page load (insights fetched from cache or generated synchronously within SLA).
- **SC-007**: All new pages and flows achieve Lighthouse ≥ 95 on Performance, Accessibility, and Best Practices.
- **SC-008**: No PII appears in any BullMQ job payload, log entry, or audit trail (verified by log scan and payload schema enforcement).
- **SC-009**: Test coverage ≥ 80% on all business logic: XP engine, badge system, Lifter metrics, match scoring, payment webhook handler, Pulse delivery. ≥ 70% on frontend non-UI logic (hooks, payment flow state).
- **SC-010**: Plan limits are enforced with zero bypass paths — Free users cannot create a 2nd session in a month regardless of API endpoint used (verified via integration test).

---

## Assumptions

- Sprint 5 session state machine (PENDING → SCHEDULED → IN_PROGRESS → COMPLETED) is fully implemented and stable. Sprint 6 XP and payment integrations hook into COMPLETED and PENDING transitions respectively.
- `libs/constants/xp-levels.ts` and `libs/constants/session-value.ts` exist from prior sprints. Sprint 6 adds `libs/constants/badges.ts` (badge definitions) and updates `xp-levels.ts` with streak multiplier and daily cap constants.
- `trajectory_milestones` and `legacy_milestones` tables exist from Sprint 3 schema. Sprint 6 populates them with Gemini-generated data instead of seeds.
- Postmark is the email provider (already in the data processing register per constitution VII). Sprint 6 uses it for receipt emails. No new email provider is introduced.
- Session value in INR is a platform-wide constant for Sprint 6 (not Lifter-configurable). It is defined in `libs/constants/session-value.ts` (exists from Sprint 3). Per-Lifter pricing is explicitly out of scope for Sprint 6.
- Razorpay test mode is used in development and staging environments. Prod uses live mode keys sourced from GCP Secret Manager.
- The "learning style compatibility" signal in matching uses `profiles.learning_preferences` (set during Riser onboarding in Sprint 2). If absent, this signal scores 0.
- The `impact_goal` field for Lifters (used for Legacy Trajectory) is assumed to exist on `profiles` from the Sprint 2 Lifter onboarding flow ("Help 100 Risers" style input). If absent, a default of "Help Risers grow their careers" is used.
- Quiet hours for Pulse notifications default to 10PM–8AM in the user's local timezone (from `user_settings.timezone` set in Sprint 4 Settings).
- Cloud Pub/Sub events for Pulse AI are published by the backend on key events (session.completed, session.upcoming, profile.updated, streak.milestone). The Pub/Sub topics and subscriptions are part of the GCP infrastructure setup — Sprint 6 adds the publisher calls to existing event points.
- PDF receipts are generated server-side using a simple HTML-to-PDF template (no third-party PDF library introduced). PDF generation is synchronous within the webhook handler since receipts are small (<10KB).
- The `profiles.plan` column (or `users.plan`) to store the subscription tier does not exist yet — Sprint 6 migration adds it.
- Matching algorithm uses `profiles.availability` (Sprint 4) for the availability alignment signal, and `session_feedback.star_rating` average for the engagement signal.
