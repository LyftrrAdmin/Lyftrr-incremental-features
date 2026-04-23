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

### Session 2026-04-23 (v2 reconciliation — Track C)

- Q: Are Adaptive Roadmap Types 2 & 3 (scoped recalculation and background drift) confirmed PI 1 scope? → A: No — v2 CSV rows 28–29 are explicitly marked "Deferred to PI 3". Types 2 & 3 remain deferred. No spec promotion needed.
- Q: Should Trajectory Update Notifications (v2 CSV row 27) be a new story in spec 006 or a separate mini-spec? → A: New story in spec 006 (Story 7). Added as Story 7 with FR-046–FR-050 and SC-014–SC-015.
- Q: For the checkout story (v2 #15): one combined UX flow or separate session vs subscription screens? → A: Session payment (US2) and subscription payment (US3) remain distinct flows as specified. v2 row 23 "Checkout & Payment Processing (Screen L)" maps to both US2 + US3 combined — Screen L is the shared checkout component used by both. Cross-reference: US2 = session payment order creation; US3 = subscription plan checkout via Razorpay Subscriptions API.
- Q: Does v2 row 26 (Type 1 — Real-Time Progress Tracking) have any spec gap? → A: Partially covered by FR-033 and FR-045b. Added FR-045a for explicit milestone completion → progress % recompute without page reload.

### Session 2026-04-20 (Alignment fixes — source of truth: docs/user-stories-phase-1-revised.csv)

- Q: Should plans be stored as a hardcoded enum or a DB table? → A: A `plans` DB table is required. The CSV mandates data-driven pricing (not hardcoded). Plans table schema: `slug` TEXT PK, `display_name` TEXT, `price_inr` INTEGER, `session_limit` INTEGER NULL, `features` JSONB, `is_active` BOOLEAN. `users.plan` and `subscription_records.plan` become FKs to `plans.slug`.
- Q: What are the canonical plan names? → A: Branded names from the CSV are canonical: `discover` (free, ₹0), `rise` (₹499/mo, 5 sessions), `accelerate` (₹999/mo, unlimited). All prior references to `free | pro | pro_plus` are replaced.
- Q: Should the trajectory API return a single trajectory or multiple paths for comparison? → A: The CSV (Screen G) requires 3–4 trajectory path options returned for side-by-side comparison. The user selects one path, which then triggers the detailed trajectory reveal (Screen G2). The trajectory API is redesigned accordingly.
- Q: Should trajectory content be gated by plan tier? → A: Yes — server-side gating is mandatory. Discover tier API response omits: individual skill gap names, detailed milestone descriptions, year-by-year salary breakdown. Client-side blur alone is not sufficient.
- Q: What is the trajectory refinement cooldown? → A: 7 days (not 30). The first refinement after initial generation is free/immediate. Subsequent refinements have a 7-day server-side enforced cooldown. After refinement, the user is returned to the multi-path comparison screen.
- Q: Is there a DPDPA compliance checkbox on checkout? → A: Yes — the CSV requires a Terms & Conditions checkbox on the checkout screen. The payment confirmation action is disabled until the checkbox is checked.
- Q: Is promo code supported on checkout? → A: Yes — the CSV requires a promo code input field with real-time validation and discount application. Invalid codes show an inline error.
- Q: Is there a satisfaction guarantee? → A: Yes — 7-day satisfaction guarantee. `guarantee_start_at` is recorded at the moment of first successful subscription payment. This must be surfaced on both the pricing and checkout screens.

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

A Riser upgrades from Discover to Rise or Accelerate via Settings > Plan & Billing or via the pricing screen (Screen K). The Razorpay Subscriptions API manages the recurring billing cycle. Plan limits are enforced (e.g., Discover = 1 session/month). Subscription events (created, cancelled, renewed) are audit-logged. A PDF receipt is emailed after each session payment. A 7-day satisfaction guarantee window is recorded at first payment. Checkout includes a DPDPA-compliant terms checkbox and an optional promo code field.

**Why this priority**: Subscriptions are the primary revenue driver. Plan limits create upgrade incentives. Receipts are a legal requirement for payments.

**Independent Test**: Sign in as a Discover plan Riser. Attempt to book a 2nd session in the same month → blocked with upgrade prompt. Click "Upgrade to Rise". On the checkout screen, verify: DPDPA checkbox present and payment button disabled until checked; 7-day guarantee notice visible; promo code field present. Complete Razorpay subscription flow in test mode. Verify: plan updated to `rise`, subscription_created audit log entry written, 5-session limit now available, `guarantee_start_at` recorded.

**Acceptance Scenarios**:

1. **Given** a Discover plan Riser who has used their 1 session this month, **When** they attempt to book another session, **Then** they see "You've used your monthly session — upgrade to Rise for 5 sessions" with an upgrade CTA.
2. **Given** a Riser clicking "Upgrade to Rise/Accelerate", **When** the Razorpay Subscription checkout completes, **Then** the plan is updated to `rise` or `accelerate`, a `subscription_created` audit log entry is written, `guarantee_start_at` is recorded, and the new session limit applies immediately.
3. **Given** a Riser who cancels their subscription, **When** the cancellation is confirmed, **Then** a `subscription_cancelled` audit log entry is written and the plan reverts to `discover` at the end of the billing period.
4. **Given** a session payment completes successfully, **When** the webhook is processed, **Then** a PDF receipt is generated and emailed to the Riser via Postmark.
5. **Given** a Riser in Settings > Billing History, **When** the page loads, **Then** all past session payments and subscription events are listed with amounts and dates.
6. **Given** a Riser on the checkout screen, **When** the screen loads, **Then** a DPDPA-compliant Terms & Conditions checkbox is displayed and the payment confirmation button is disabled until the checkbox is checked.
7. **Given** a Riser enters a valid promo code on checkout, **When** they apply it, **Then** the discount is applied in real time and the updated total is shown. An invalid code shows an inline error message.
8. **Given** a Riser on the pricing screen (Screen K) or checkout (Screen L), **When** the screen loads, **Then** a "7-day satisfaction guarantee" notice is prominently displayed.

---

### User Story 4 — Riser's Career Trajectory is Generated by AI (Priority: P4)

After completing onboarding, Gemini 2.5 Pro generates **3–4 trajectory path options** for the Riser to compare (Screen G). Each path card shows match %, salary range INR, ROI indicator, timeline, skill gap count, and effort level. The Riser selects one path, which triggers a detailed trajectory reveal (Screen G2) with 4–6 milestones. Trajectory content is gated by plan — Discover tier receives a redacted response server-side. Refinement is available immediately after initial generation; subsequent refinements have a 7-day cooldown.

**Why this priority**: The AI trajectory is the core differentiation of the Rise page (Sprint 3 had static stubs). Multi-path comparison gives the Riser agency. Tier gating drives upgrade conversion.

**Independent Test**: Seed a Riser with current role "Product Manager", goal role "VP Product", 5 years experience, industry "fintech". Trigger trajectory generation. Verify: 3–4 path option cards returned; each has match_score, salary_range_inr, roi_indicator, timeline_months, skill_gap_count, effort_level. Riser selects path 1. Verify: 4–6 `trajectory_milestones` rows created in DB within 60 seconds. For Discover plan Riser: verify API response omits skill gap names and detailed milestone descriptions. For Rise plan Riser: verify full response returned. Trigger refinement → returns to path comparison screen. Trigger refinement again within 7 days → blocked with cooldown message.

**Acceptance Scenarios**:

1. **Given** a Riser who has completed onboarding but has no trajectory yet, **When** they visit the Rise page, **Then** an animated "Generating your trajectory..." loading screen is shown with cycling messages; no blank screen is displayed.
2. **Given** trajectory generation completes, **When** the paths are ready, **Then** 3–4 path comparison cards (Screen G) are displayed, each showing: path name, match score %, salary range INR, ROI indicator, total timeline, skill gap count, and effort level (Low/Medium/High).
3. **Given** a Riser selects a path on Screen G, **When** the selection is confirmed, **Then** the detailed trajectory reveal (Screen G2) is shown with 4–6 milestone cards. Each milestone has: name, description, estimated time, skills to develop, recommended actions, and a human-readable rationale (Constitution II).
4. **Given** a Discover plan Riser viewing Screen G2, **When** the trajectory is loaded, **Then** individual skill gap names, detailed milestone descriptions, and year-by-year salary breakdowns are NOT returned in the API response (server-side gating — not client-side blur only). An upgrade CTA is shown in place of the gated content.
5. **Given** a Rise or Accelerate plan Riser viewing Screen G2, **When** the trajectory is loaded, **Then** the full trajectory is returned with no gating.
6. **Given** a Riser clicks "Adjust My Trajectory" for the first time after generation, **When** they submit the refinement form, **Then** regeneration triggers immediately (no cooldown) and the user is returned to the path comparison screen (Screen G) with regenerated paths.
7. **Given** a Riser attempts a second refinement within 7 days, **When** they click "Adjust My Trajectory", **Then** they see a cooldown message "Next adjustment available in X days" and refinement is blocked server-side.
8. **Given** the Gemini API fails or times out, **When** the failure is detected, **Then** the previously stored trajectory (or loading skeleton if none exists) is shown — the failure is silent to the user and logged for retry (Constitution VIII).
9. **Given** a Lifter with sessions completed and an impact goal set, **When** their Legacy Trajectory is generated, **Then** 4–6 legacy milestone cards appear on their Rise page.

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
- What if a trajectory change diff is ambiguous (e.g., a milestone renamed but not substantively changed)? → Apply the change silently (treated as minor). Only structural changes (new skill gap, salary revision >10%, timeline shift >4 weeks) trigger the indicator.
- What if the trajectory_updated flag is set but the Riser never visits the Rise page? → The indicator persists indefinitely until the user dismisses it or views the "What Changed" summary. No auto-expiry in PI 1.

---

### User Story 7 — Riser is Notified When Their Trajectory Meaningfully Changes (Priority: P4)

When a significant trajectory change occurs — new skill gaps identified, salary benchmarks revised by more than 10%, or a stage reordering — the Riser is shown a "Trajectory Updated" indicator on the Rise page. A dismissible "What Changed" summary explains what changed and why. Minor adjustments (timeline shift under 4 weeks, milestone reorder within a stage) are applied silently. Push notifications for trajectory updates are deferred to PI 5; the in-app indicator must work independently.

**Why this priority**: Without awareness of trajectory changes, Risers continue working toward outdated milestones. The "What Changed" summary is the trust mechanism that keeps the AI plan credible. v2 story row 27 (Adaptive Roadmap).

**Independent Test**: Seed a Riser with an existing trajectory. Simulate a significant change (add a new skill gap to Stage 2). Verify: `trajectories.trajectory_updated = true`; Rise page shows the "Trajectory Updated" badge; opening the "What Changed" panel lists "New skill gap added at Stage 2". Dismiss the indicator → `trajectory_updated` reset to false. Simulate a minor change (shift milestone by 2 weeks) → no indicator shown.

**Acceptance Scenarios**:

1. **Given** a trajectory undergoes a significant change, **When** the change is persisted, **Then** `career_trajectories.trajectory_updated` is set to `true` and an in-app notification record is created
2. **Given** `trajectory_updated = true`, **When** the Riser visits the Rise page, **Then** a "Trajectory Updated" badge is visible on the trajectory widget and does not auto-dismiss
3. **Given** the Riser opens the "What Changed" panel, **When** the panel renders, **Then** each change is listed in plain language (e.g., "New skill gap added at Stage 2", "Salary benchmark for Stage 3 revised from ₹18L–₹24L to ₹20L–₹28L"); the panel closes on explicit dismiss and `trajectory_updated` is set to `false`
4. **Given** a trajectory undergoes a minor change (timeline shift under 4 weeks or milestone reorder within a stage), **When** the change is applied, **Then** `trajectory_updated` is NOT set and no indicator or notification is shown
5. **Given** the significance thresholds are changed in configuration, **When** the next trajectory change is evaluated, **Then** the new thresholds are applied without a code redeploy (thresholds stored as config, not hardcoded)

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

**Plans Table (Data-Driven Pricing)**

- **FR-021**: A `plans` table MUST be created in the database as the single source of truth for plan definitions. Schema: `slug` TEXT PK (`discover` | `rise` | `accelerate`), `display_name` TEXT NOT NULL, `price_inr` INTEGER NOT NULL, `session_limit` INTEGER NULL (NULL = unlimited), `features` JSONB NOT NULL, `is_active` BOOLEAN NOT NULL DEFAULT true. The table MUST be seeded with the three plans on migration.
- **FR-022**: `users.plan` and `subscription_records.plan` columns MUST be foreign keys referencing `plans.slug` (not a raw enum). This ensures all plan references resolve to a single authoritative definition and prices/features can change without a code deploy.
- **FR-022a**: All prior references to plan values `free`, `pro`, `pro_plus` throughout the codebase MUST be replaced with `discover`, `rise`, `accelerate` respectively.

**Subscription Plans**

- **FR-023**: Three plans MUST be enforced via the `plans` table: Discover (1 session/month, ₹0), Rise (5 sessions/month, ₹499/mo, priority matching), Accelerate (unlimited sessions, ₹999/mo, on-demand AI trajectory refresh). Plan limits are read from `plans.session_limit`.
- **FR-024**: When a Riser attempts to book beyond their monthly session quota, they MUST be blocked with an upgrade prompt and no session or payment is initiated.
- **FR-025**: Plan upgrades MUST be managed via Razorpay Subscriptions API. On subscription creation webhook, `users.plan` MUST be updated to the new plan slug and a `subscription_created` audit log entry written.
- **FR-026**: On subscription cancellation, a `subscription_cancelled` audit log entry MUST be written and the plan reverts to `discover` at the end of the billing period.
- **FR-027**: After each successful session payment, an HTML receipt email MUST be sent to the Riser via Postmark. The receipt includes: session date, Lifter name, amount paid, order ID.
- **FR-028**: Settings > Billing History MUST list all past session payments and subscription events with date, amount, and status.
- **FR-029**: At the moment of the first successful subscription payment, a `guarantee_start_at` timestamp MUST be recorded on `subscription_records`. This represents the start of the 7-day satisfaction guarantee window.
- **FR-029a**: The 7-day satisfaction guarantee notice MUST be displayed on both the pricing screen (Screen K) and the checkout screen (Screen L).
- **FR-029b**: The checkout screen MUST include a DPDPA-compliant Terms & Conditions checkbox. The payment confirmation button MUST be disabled until the checkbox is checked. Acceptance is recorded server-side before the Razorpay order is created.
- **FR-029c**: The checkout screen MUST include an optional promo code input field. Applying a code MUST trigger real-time server-side validation. A valid code updates the displayed total immediately. An invalid code MUST show an inline error. The discount amount MUST be applied to the Razorpay order amount server-side before the checkout opens.

**Career Trajectory AI**

- **FR-030**: When a Riser completes onboarding, Gemini 2.5 Pro MUST generate **3–4 trajectory path options**. Each path option MUST include: `path_name`, `match_score_pct` (0–100), `salary_range_inr` (min/max), `roi_indicator` (string), `timeline_months` (integer), `skill_gap_count` (integer), `effort_level` (`low` | `medium` | `high`). These are displayed on the multi-path comparison screen (Screen G).
- **FR-031**: An animated loading screen with cycling messages ("Analysing your profile…", "Mapping career paths…", "Identifying skill gaps…", "Building your trajectory…") MUST be shown during generation. The loading screen MUST NOT be skippable. On generation failure, an error state with a retry option MUST be shown.
- **FR-032**: When a Riser selects a path on Screen G, the detailed trajectory for that path MUST be generated (or retrieved if already computed). The detailed trajectory MUST contain 4–6 milestones, each with: name (max 60 chars), description (max 300 chars), estimated_months (integer), skills_to_develop (string array), recommended_actions (string array), rationale (max 200 chars — Constitution II).
- **FR-033**: Trajectory milestones MUST be stored in the `trajectory_milestones` table and displayed on the Rise page in order.
- **FR-034**: The trajectory API response MUST enforce server-side plan gating. For `discover` plan users the response MUST omit: individual skill gap names, detailed milestone descriptions, year-by-year salary breakdown. These fields MUST NOT be present in the API response (client-side blur alone is not sufficient).
- **FR-035**: Trajectory refinement ("Adjust My Trajectory") MUST be available immediately after initial generation with no cooldown. Subsequent refinements MUST be blocked for 7 days (server-side enforced via `last_refined_at` timestamp). After refinement the user MUST be returned to the multi-path comparison screen (Screen G) with regenerated paths.
- **FR-036**: Accelerate plan users MAY refine their trajectory at any time — the 7-day cooldown does not apply to Accelerate.
- **FR-037**: If trajectory generation fails or exceeds 60 seconds, the previously stored trajectory (or skeleton) MUST be shown — the failure MUST be logged and silently retried (Constitution VIII, Constitution II).
- **FR-038**: Lifter Legacy Trajectory generation MUST be triggered after the Lifter's first completed session. Input: expertise areas, impact goal (from `profiles.impact_goal`), sessions completed. Output: 4–6 legacy milestones stored in `legacy_milestones` table.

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

**Type 1 — Real-Time Progress Tracking**

- **FR-045a**: When a Riser marks a trajectory milestone as complete, `trajectory_milestones.completed_at` MUST be set and the trajectory's overall progress percentage MUST be recomputed server-side. The Rise page MUST reflect the updated progress on the next data fetch — no full page reload is required (optimistic client update + server recompute on next GET). This covers v2 row 26 (Type 1 — Real-Time Progress Tracking).
- **FR-045b**: When a session is marked COMPLETED via the session state machine, `career_trajectories.sessions_count` MUST be incremented atomically within the same DB transaction as the session status update.

**Trajectory Update Notifications & "What Changed" Summary (Story 7)**

- **FR-046**: A `trajectory_updated BOOLEAN NOT NULL DEFAULT false` column MUST be added to `career_trajectories`. When a trajectory undergoes a significant change, this flag MUST be set to `true` and an in-app notification record MUST be created (notification delivery mechanism per spec 005).
- **FR-047**: The Rise page trajectory widget MUST display a "Trajectory Updated" badge when `career_trajectories.trajectory_updated = true`. The badge MUST be dismissible. Dismissal MUST set `trajectory_updated = false` server-side.
- **FR-048**: The "What Changed" panel MUST list each significant change in plain language. Changes MUST be derived from a diff of the old and new trajectory structures stored as `career_trajectories.previous_snapshot JSONB NULL`. Minor changes (timeline shift < 4 weeks, milestone reorder within a stage) MUST be applied silently — no flag, no indicator, no notification.
- **FR-049**: Significance thresholds MUST be stored in a configuration object (not hardcoded). Initial thresholds: new skill gap added = significant; salary benchmark revision > 10% = significant; timeline shift ≥ 4 weeks = significant; stage reordering = significant. Changing thresholds MUST NOT require a code redeploy.
- **FR-050**: Push notification for trajectory updates is explicitly deferred to PI 5. The in-app indicator (FR-047) MUST function independently of any push notification infrastructure. The in-app notification record created by FR-046 is the sole delivery mechanism for PI 1.

### Key Entities

- **XpGrant**: `id`, `user_id`, `action_type` (session_complete | feedback_received | profile_update | milestone_reached | referral | streak_bonus), `source_entity_id` (session_id, feedback_id, etc.), `xp_amount`, `multiplier` (1.0 | 1.2 | 1.5), `created_at`. UNIQUE on `(user_id, action_type, source_entity_id)`.
- **Badge**: `id`, `user_id`, `badge_type` (enum of 10 types), `awarded_at`. UNIQUE on `(user_id, badge_type)`.
- **MatchScore**: `id`, `riser_id`, `lifter_id`, `score` (0–100), `breakdown` (JSONB — {skill_match, experience_relevance, role_proximity, industry_match, learning_style, availability, engagement, trajectory}), `computed_at`. UNIQUE on `(riser_id, lifter_id)`.
- **PulseInsight**: `id`, `user_id`, `insight_type` (enum of 8 types), `triggering_event_id`, `content` (JSONB — title, description, rationale, cta_url), `delivered_at`, `dismissed_at` (nullable). UNIQUE on `(user_id, insight_type, triggering_event_id)`.
- **Plan**: `slug` TEXT PK (`discover` | `rise` | `accelerate`), `display_name` TEXT, `price_inr` INTEGER, `session_limit` INTEGER NULL (NULL = unlimited), `features` JSONB, `is_active` BOOLEAN. Seeded on migration. Referenced by FK from `users.plan` and `subscription_records.plan`.
- **RazorpayOrder**: `id`, `user_id`, `session_booking_ref`, `razorpay_order_id`, `amount_paise`, `currency` (INR), `status` (`created` | `paid` | `failed`), `terms_accepted` BOOLEAN NOT NULL, `promo_code` TEXT NULL, `discount_paise` INTEGER NULL DEFAULT 0, `created_at`.
- **SubscriptionRecord**: `id`, `user_id`, `plan` TEXT FK → `plans.slug`, `razorpay_subscription_id`, `status` (`active` | `cancelled` | `past_due`), `current_period_start`, `current_period_end`, `guarantee_start_at` TIMESTAMPTZ NULL, `created_at`.
- **TrajectoryPathOption**: `id`, `riser_id`, `generation_id` (groups 3–4 options from one generation run), `path_name`, `match_score_pct` (0–100), `salary_min_inr`, `salary_max_inr`, `roi_indicator`, `timeline_months`, `skill_gap_count`, `effort_level` (`low` | `medium` | `high`), `is_selected` BOOLEAN, `created_at`. When a Riser selects a path, `is_selected` is set to true and `trajectory_milestones` are generated for that path.
- **CareerTrajectory** / **TrajectoryMilestone**: Already defined in Sprint 3 schema. Sprint 6 adds AI-generated content, `last_refined_at` TIMESTAMPTZ NULL, `trajectory_updated BOOLEAN NOT NULL DEFAULT false`, `previous_snapshot JSONB NULL`, and `sessions_count INTEGER NOT NULL DEFAULT 0` on `career_trajectories`. Plan-gated fields on the API response layer only (not in DB — gating applied at query/serialisation time).
- **TrajectoryChangeConfig**: Configuration object (not a DB table) stored in a server-side config file defining significance thresholds for trajectory change classification. Loaded at startup; no code redeploy required to update.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: XP is awarded correctly and idempotently for all 6 action types. Re-triggering any action with the same source entity produces zero additional XP (verified by unit test and DB row count).
- **SC-002**: Razorpay checkout opens within 3 seconds of the Riser clicking "Submit Request" on a stable connection.
- **SC-003**: Payment webhook processing (HMAC validation → session creation → audit log) completes within 5 seconds of webhook receipt.
- **SC-004**: Career trajectory generation produces 3–4 path option cards within 60 seconds. Skeleton/loading screen is shown within 500ms of generation trigger. Path selection and detailed reveal complete within a further 30 seconds.
- **SC-004a**: Discover plan API response is verified server-side to contain no individual skill gap names, detailed milestone descriptions, or year-by-year salary data (confirmed by integration test asserting field absence, not just UI).
- **SC-004b**: Trajectory refinement cooldown of 7 days is enforced at the API level — a second refinement request within 7 days returns HTTP 429 with a `retry_after` value.
- **SC-005**: Match scores are served from cache in under 200ms for 99% of Connect page loads after the nightly batch completes.
- **SC-006**: Pulse insights appear on the Home page within 2 seconds of page load (insights fetched from cache or generated synchronously within SLA).
- **SC-007**: All new pages and flows achieve Lighthouse ≥ 95 on Performance, Accessibility, and Best Practices.
- **SC-008**: No PII appears in any BullMQ job payload, log entry, or audit trail (verified by log scan and payload schema enforcement).
- **SC-009**: Test coverage ≥ 80% on all business logic: XP engine, badge system, Lifter metrics, match scoring, payment webhook handler, Pulse delivery. ≥ 70% on frontend non-UI logic (hooks, payment flow state).
- **SC-010**: Plan limits are enforced with zero bypass paths — Discover plan users cannot create a 2nd session in a month regardless of API endpoint used (verified via integration test).
- **SC-011**: The `plans` table is seeded correctly on migration with all three plans (discover, rise, accelerate) including correct price_inr, session_limit, and features. Changing a plan's price_inr in the DB is immediately reflected in the checkout without a code redeploy.
- **SC-012**: DPDPA checkbox acceptance is recorded server-side before the Razorpay order is created — no order can exist without `terms_accepted = true` (verified by attempting to call the order endpoint without prior consent, expecting HTTP 400).
- **SC-013**: A valid promo code correctly reduces the Razorpay order `amount_paise` before checkout opens. An invalid code returns an inline error and does not proceed to Razorpay.
- **SC-014**: When a significant trajectory change is applied, `career_trajectories.trajectory_updated` is set to `true` within the same DB transaction as the change. The "Trajectory Updated" badge appears on the Rise page on the Riser's next visit — verified by integration test.
- **SC-015**: Milestone completion updates the trajectory progress % server-side; the Rise page reflects the new value on the next API fetch without page reload — verified by optimistic update integration test.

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
- The `plans` table does not exist yet — Sprint 6 migration creates it, seeds the three plan rows (discover/rise/accelerate), and adds `users.plan` as an FK column. All prior `free | pro | pro_plus` enum values in existing code are replaced with `discover | rise | accelerate`.
- A promo codes infrastructure table (`promo_codes`: code TEXT PK, discount_pct INTEGER, max_uses INTEGER, uses_count INTEGER, expires_at TIMESTAMPTZ) is created in Sprint 6. Promo code generation/management UI is out of scope for Sprint 6 (admin-only, via DB).
- The 7-day satisfaction guarantee is a display and data-recording obligation only in Sprint 6 — refund processing is handled manually by ops and is out of scope for automated enforcement in this sprint.
- DPDPA compliance review by legal is assumed complete before Sprint 6 ships to production. The checkbox text and linked policy URL are provided by the legal/product team before build begins.
- Matching algorithm uses `profiles.availability` (Sprint 4) for the availability alignment signal, and `session_feedback.star_rating` average for the engagement signal.
