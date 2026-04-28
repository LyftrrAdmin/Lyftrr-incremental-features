# LYFTRR User Stories v2 — Reconciliation Runbook

This runbook tracks the work required to bring the six sprint specs into alignment with
`docs/user-stories-phase-1-revised-v2.xlsx` (exported: `docs/user-stories-v2-P1_Features.csv`).

Full sync analysis: `docs/user-stories-v2-vs-specs-sync.md`

---

## Why This Runbook Exists

The v2 spreadsheet is the new source of truth for PI 1 (per `CLAUDE.md`). The six sprint
specs were written against an earlier story set. The gaps fall into three categories:

| Category | Count |
|---|---|
| v2 stories fully aligned with existing spec | 14 |
| v2 stories partially covered — spec needs amendment | 10 |
| v2 stories with **no spec at all** | 5 |
| Spec stories missing from v2 CSV (legal/compliance) | 2 |
| Spec stories missing from v2 CSV (feature scope) | 14 |

The remediation work is grouped into three tracks below.

---

## Reconciliation Workflow (per spec)

```
review-gaps  →  speckit-clarify  →  amend spec.md  →  speckit-tasks (re-run)  →  speckit-analyze
```

| Step | Action | Purpose |
|---|---|---|
| 1 | Review gap report | Identify which FRs and user stories in the spec conflict with v2 |
| 2 | `/speckit-clarify` | Resolve any ambiguity introduced by v2 changes before amending |
| 3 | Amend `spec.md` | Update or add user stories and FRs to match v2 intent |
| 4 | `/speckit-tasks` | Re-generate or patch `tasks.md` to reflect amended scope |
| 5 | `/speckit-analyze` | Cross-check the amended spec → plan → tasks for new gaps |

> `/speckit-implement` is **not** part of this runbook — it remains deferred until the full
> reconciliation is complete and implementation is scheduled.

---

## Decisions Log (2026-04-23)

| # | Decision | Answer |
|---|---|---|
| D1 | Consent Gate in v2 CSV? | Infrastructure only — stays in spec 002 Story 1, no v2 CSV entry |
| D2 | v2 #32 Both Role prompt — standalone story or scenario? | Scenario in spec 002 Story 5 |
| D3 | "so that" clause for v2 #11 (Lifter Step 3/3)? | Resolve during Track B clarify |
| D4 | Types 2 & 3 PI 1 confirmed? | ✅ Confirmed PI 1 — promote to full spec 006 stories |
| D5 | Trajectory Update Notifications — new story or separate spec? | New Story 7 in spec 006 |
| D6 | Connect Page scope? | ✅ Full feature — update v2 #22; spec 004 Story 1 is correct |
| D7 | Network tabs PI 1? | ✅ PI 1 — keep spec 004 Stories 4 & 5; add v2 CSV entries |
| D8 | Data Rights in v2 CSV? | Infrastructure only — stays in spec 004 Story 8, no v2 CSV entry |
| D9 | Sessions PI 1 or PI 2? | ✅ PI 1 — add 8 stories to v2 CSV; spec 005 stays |
| D10 | Mobile app native or web? | Out of scope — separate project and separate specs |

---

## Progress Tracker

| Track | Spec | Status | Key Changes Required |
|---|---|---|---|
| **Track A — Auth & Entry (new spec)** | `007-auth-entry` | ✅ Done (2026-04-23) | spec.md + tasks.md created; analyze pass; all 10 findings remediated |
| **Track B — Onboarding** | `002-onboarding-flows` | ✅ Done (2026-04-23) | Story 5 Scenario 6 (v2 #32); FR-022; Phase 11+12 tasks; TDD fixes; lowercase audit enum; onboarding_phase column; 5 service categories |
| **Track C — Trajectory & AI** | `006-ai-payments-gamification` | ✅ Done (2026-04-23) | Types 2 & 3 confirmed deferred (PI 3); Story 7 (Trajectory Notifications) added with FR-046–050 and Phase 10 tasks (T113–T121); FR-045a/b for Type 1 real-time progress |
| **Track D — Home & Rise** | `003-home-rise` | ✅ Done (2026-04-23) | Recommended Mentors + Profile Strength confirmed in CSV (no spec change needed); BecomeLifterPrompt wiring tasks T094a/b added |
| **Track E — Connect / Profile / Settings** | `004-connect-profile-settings` | ✅ Done (2026-04-23) | Connect confirmed full feature (not shell); all 8 spec 004 stories added to v2 CSV (rows 30–37); clarification note added to spec |
| **Track F — Sessions (v2 CSV update)** | `005-sessions-video-verification` | ✅ Done (2026-04-23) | Sessions confirmed PI 1; all 8 spec 005 stories added to v2 CSV (rows 38–45); clarification note added to spec; spec 005 unchanged |
| **Track G — Mobile Shell** | — | ⛔ Dropped | Separate project; separate specs |

---

## Track A — Auth & Entry (new spec needed)

> v2 stories #1, #2, #3 have **no spec**. Auth entry, OAuth, and routing are implicit
> prerequisites in spec 002 but were never written as a spec of their own.

**v2 stories to cover:**

| v2 # | Story | Key intent |
|---|---|---|
| 1 | Landing / First-Time Entry | Clear first impression + entry point; Path A (sign in first) and Path B (pick plan first) |
| 2 | OAuth Authentication (Google, LinkedIn, Apple) | Three providers; LinkedIn highlighted; CSRF protection via state param |
| 3 | New vs. Returning User Routing (with Account Deduplication) | Route new → onboarding, returning → dashboard; cross-provider dedup via Link Account flow |

**Proposed spec:** `specs/000-auth-entry/`

### Step 1: Create Auth & Entry Spec

```
/speckit-specify
```

**Input:**

```
Feature: Auth Entry — Landing, OAuth, and New vs Returning User Routing

Covers the pre-onboarding surface: the landing/entry screen, OAuth sign-in, and the
routing logic that determines whether a user is new or returning.

--- LANDING / FIRST-TIME ENTRY ---

Web: single landing page with brand messaging ("We Lift. You Rise."), value proposition,
and a Pricing section surfacing the three tiers: Discover (free), Rise (₹499/mo),
Accelerate (₹999/mo).

Two entry paths:
- Path A: user clicks "Sign In" in header/hero → goes directly to OAuth
- Path B: user clicks a paid-plan CTA on Pricing → plan stored in session → routed to
  OAuth with banner "Create your account to activate your [Plan] plan". Plan badge
  persists through onboarding. Must survive the OAuth redirect via state param or
  session storage.

Mobile: 3-slide intro carousel on first launch (skippable). "Get Started" CTA on the
final slide routes to auth. First-launch detection via local storage.

Pricing data is config-driven (not hardcoded). ₹499 / ₹999 are v1.2 final values.

--- OAUTH AUTHENTICATION ---

Three providers: Google, LinkedIn (visually highlighted as recommended), Apple.
LinkedIn is recommended because it pre-populates professional details and speeds up
Lifter verification.

- Redirect-based OAuth flow (web); ASWebAuthenticationSession / Custom Tabs (mobile)
- Apple Sign-In: native UI on iOS
- CSRF protection: OAuth state parameter required on all providers
- Tokens managed server-side; refresh token rotation in place
- LinkedIn: import name, email, current role, company, years of experience where available
- Path B plan selection preserved through the OAuth redirect
- Failure cases (provider error, user cancellation, network loss) handled by
  Authentication & Payment Failure Handling story

Mobile returning users: biometric login (Face ID / fingerprint) offered on next launch.
Fallback to OAuth re-auth if biometric fails.

--- NEW VS RETURNING USER ROUTING (with Account Deduplication) ---

After OAuth, the system checks user existence by OAuth provider ID AND by verified email.

New user (no match): account created, professional details imported, routed to Role
Selection (onboarding).

Returning user (provider ID match): signed in, routed to role-specific dashboard.
If onboarding is incomplete, resume via Onboarding Session Persistence story.

Deduplication case — email match but different provider:
- Show Link Account screen: existing provider displayed, two options:
  (a) Link new provider to existing account (requires re-auth on original provider)
  (b) Cancel and sign in with original provider
- Linking: primary provider = the one that created the account; subsequent = linked secondaries
- Account creation is idempotent (dedup key: provider ID + email hash)
- DPDPA: users notified when accounts are linked; option to unlink from Settings

Apple relay email edge case: relay addresses treated as provider-specific, NOT used as
a dedup key. If user signs up with Apple relay then later tries Google with real email
→ treated as separate accounts, with Settings > Link option offered.

Path B returning user with a lower-tier subscription: routed to upgrade confirmation screen.

--- FAILURE HANDLING ---

Authentication failures (provider error, user cancellation, network loss) and payment
failures (checkout error, provider timeout) must show a clear message and a recovery
path — retry, pick another provider, or go back — without losing the user's progress
(Path B plan selection must survive a failure).

--- MOBILE-SPECIFIC ---

- First-launch vs returning-user detection via local storage
- Biometric login for returning users (Face ID / fingerprint); fallback to OAuth re-auth
- Apple Sign-In requires Apple Developer account + App Store entitlement

Compliance:
- OAuth state parameter MUST be used on all providers (CSRF prevention)
- Tokens managed server-side; no client-side token storage beyond secure cookies
- Auth event audit logging (sign_in, sign_up, auth_failure) as per spec 002 Story 6
- Apple relay email edge case documented in DPDPA risk register
```

### Step 2: Clarify

```
/speckit-clarify
```

### Step 3: Plan

```
/speckit-plan
```

### Step 4: Tasks

```
/speckit-tasks
```

### Step 5: Analyze

```
/speckit-analyze
```

---

## Track B — Onboarding (amend spec 002)

> Two discrepancies between v2 CSV and `specs/002-onboarding-flows/spec.md`:
>
> 1. **Consent Gate (spec 002 Story 1) is missing from v2 CSV** — this is a legal DPDP
>    Act 2023 requirement. It must be added to v2 CSV or confirmed as intentionally omitted
>    (e.g., treated as infrastructure, not a user story). Do not remove from spec.
>
> 2. **v2 #32 (Both Role — Lifter Onboarding Prompt on Riser Dashboard)** is a new story
>    in v2 that aligns with spec 002 Story 5 Scenario 5 but is not its own spec story yet.

**Action required:**

| Item | Change |
|---|---|
| Consent Gate | Confirm with product whether it belongs in v2 CSV. If yes, add it. If no, add a note in spec 002 explaining the omission. |
| v2 #31 (Onboarding Session Persistence) | Already covered by spec 002 Story 7 — no change needed. |
| v2 #32 (Both Role prompt) | Add as a dedicated acceptance scenario to spec 002 Story 5, or promote to Story 9 if it needs its own FR. |
| Riser onboarding: "skills to develop" | Spec 002 Story 3 explicitly removes `skills_to_develop` from the onboarding flow. v2 #7 also removes self-assessment. Aligned — no change. |
| Lifter Step 3/3 incomplete story | v2 #11 is missing the "so that" clause. Add it to spec 002 Story 8. |

### Step 1: Clarify

```
/speckit-clarify
```

> **Questions to answer before amending:**
> 1. Should Consent Gate appear as a v2 CSV user story, or is it treated as infrastructure?
> 2. Should v2 #32 (Lifter Onboarding Prompt) be a standalone spec story or a scenario in Story 5?
> 3. What is the intended "so that" for v2 #11 (Lifter Step 3/3 — Verification Status)?

### Step 2: Amend spec.md

Update `specs/002-onboarding-flows/spec.md`:
- Add "so that" clause to Story 8 (Verification Pending) based on clarification answer
- Add a scenario to Story 5 for the dashboard prompt mechanic (v2 #32)
- Add a clarification note on Consent Gate status

### Step 3: Re-run tasks (if FRs changed)

```
/speckit-tasks
```

### Step 4: Analyze

```
/speckit-analyze
```

---

## Track C — Trajectory & AI (amend spec 006)

> Two discrepancies between v2 CSV and `specs/006-ai-payments-gamification/spec.md`:
>
> 1. **v2 #15 (Checkout & Payment Processing)** is a single story that conflates two
>    separate payment flows: session payment (Razorpay Orders) and subscription payment
>    (Razorpay Subscriptions API). Spec 006 correctly separates them as Stories 2 and 3.
>    The v2 CSV story needs to be split, or spec 006 needs a combined summary story for v2.
>
> 2. **Types 2 & 3** (v2 #24 and #26) were marked `[DEFERRED TO PI 3]` in v1 but appear
>    as `UNCHANGED` in v2 — meaning they are now in scope for PI 1. Spec 006 Story 4
>    partially covers them but not as standalone stories.
>
> 3. **v2 #25 (Trajectory Update Notifications & "What Changed" Summary)** has no spec
>    coverage at all.

**Action required:**

| Item | Change |
|---|---|
| Checkout split | Add a note to spec 006 linking Story 2 (session) and Story 3 (subscription) to v2 #15. Add v2 #15 as a cross-reference umbrella story. |
| Types 2 & 3 un-deferred | Confirm with product that Types 2 & 3 are PI 1 scope. If confirmed, promote to proper spec stories in 006 with full FRs (currently only mentioned in edge cases). |
| v2 #25 (Trajectory notifications) | Write new FRs in spec 006 or a new spec section covering: notification trigger logic, "What Changed" screen, diff summary format. |

### Step 1: Clarify

```
/speckit-clarify
```

> **Questions to answer before amending:**
> 1. Are Types 2 & 3 (scoped recalculation and background drift) confirmed PI 1 scope?
> 2. Should Trajectory Update Notifications (#25) be a new story in spec 006 or a separate mini-spec?
> 3. For the checkout story: is one v2 story (single checkout flow) the intended UX, or should session vs subscription payment remain distinct screens?

### Step 2: Amend spec.md

Update `specs/006-ai-payments-gamification/spec.md`:
- Promote Types 2 & 3 from edge cases to full user stories with FRs (if confirmed PI 1)
- Add Story 7 — Trajectory Update Notifications & "What Changed" Summary
- Add cross-reference note linking v2 #15 to Stories 2 + 3

### Step 3: Re-run tasks

```
/speckit-tasks
```

### Step 4: Analyze

```
/speckit-analyze
```

---

## Track D — Home & Rise (amend spec 003)

> Two minor scope gaps between v2 CSV and `specs/003-home-rise/spec.md`:
>
> 1. **v2 #18 (Riser Home Dashboard)** drops "Recommended Mentors" from the story goal.
>    Spec 003 Story 1 includes it as a core widget. Confirm whether this is an intentional
>    removal or an oversimplification in v2.
>
> 2. **v2 #19 (Lifter Home Dashboard)** drops "Profile Strength" and adds "requests" as a
>    primary element. Spec 003 Story 2 has Profile Strength as a named widget.

**Action required:**

| Item | Change |
|---|---|
| Recommended Mentors | Confirm intent. If still in scope, add it back to v2 #18. If removed, update spec 003 Story 1 to demote it. |
| Profile Strength | Confirm whether Profile Strength remains a Lifter Home widget. If yes, add it to v2 #19. |
| v2 #27 (Detailed Roadmap Screen) | Already covered by spec 003 Story 4. No spec change needed. |

### Step 1: Clarify

```
/speckit-clarify
```

> **Questions to answer before amending:**
> 1. Is "Recommended Mentors" still a widget on the Riser Home Dashboard?
> 2. Is "Profile Strength" still a widget on the Lifter Home Dashboard?

### Step 2: Amend spec.md (if needed)

Update `specs/003-home-rise/spec.md` based on clarification answers.

### Step 3: Re-run tasks (only if FRs changed)

```
/speckit-tasks
```

### Step 4: Analyze

```
/speckit-analyze
```

---

## Track E — Connect / Profile / Settings (amend spec 004)

> One critical scope conflict and one missing legal story:
>
> 1. **Connect Page scope conflict** — v2 #22 says "PI-1 Shell (placeholder, not yet
>    usable)". Spec 004 Story 1 specifies a full working expert discovery feature with
>    search, filter, expert cards, and "Request Session" CTA. These are mutually exclusive.
>    A product decision is required before this can be reconciled.
>
> 2. **Data Rights (spec 004 Story 8)** — GDPR / DPDP right to erasure and data
>    portability — is absent from v2 CSV. Same question as Consent Gate: intentionally
>    omitted (infrastructure) or missing from v2?

**Action required:**

| Item | Change |
|---|---|
| Connect scope conflict | Product must decide: is Connect a working feature or a PI-1 shell? If shell → downgrade spec 004 Story 1 to a stub story. If full feature → update v2 #22. |
| Data Rights | Confirm whether it belongs in v2 CSV. Add if yes; annotate spec 004 Story 8 if no. |
| Network tabs (Stories 4, 5) | Not in v2 CSV. Confirm if in PI 1 scope. |

### Step 1: Clarify

```
/speckit-clarify
```

> **Questions to answer before amending:**
> 1. Is Connect Page a fully working feature in PI 1, or a shell/placeholder?
> 2. Are Network tabs (Lifter's Risers Helped + Riser's Peer view) in PI 1 scope?
> 3. Should Data Rights (download, delete, withdraw consent) appear as a v2 CSV user story?

### Step 2: Amend spec.md

Update `specs/004-connect-profile-settings/spec.md` based on decisions.

### Step 3: Re-run tasks (only if FRs changed)

```
/speckit-tasks
```

### Step 4: Analyze

```
/speckit-analyze
```

---

## Track F — Sessions (scope decision needed)

> **All 8 stories in `specs/005-sessions-video-verification` are absent from v2 CSV.**
> This is the largest gap. Sessions, video, feedback, activity feed, Lifter verification,
> admin queue, and reminder jobs have full spec coverage but zero v2 CSV representation.
>
> This is either:
> (a) An oversight — sessions are PI 1 scope and need to be added to v2 CSV
> (b) Intentional — sessions are PI 2 and should be removed from spec 005 scope for now

**No spec changes until the product decision is made.**

| Decision | Action |
|---|---|
| Sessions are PI 1 | Add 8 stories to v2 CSV; spec 005 requires no changes |
| Sessions are PI 2 | Move spec 005 to a `specs-pi2/` directory; update `CLAUDE.md` scope note |

### Step 1: Get product decision

> Ask: "Are sessions (booking, video, feedback, verification, activity feed) PI 1 or PI 2?"

### Step 2a (if PI 1): Add stories to v2 CSV

Add the following to `docs/user-stories-phase-1-revised-v2.xlsx` (and re-export CSV):

| Suggested v2 # | Feature | Maps to |
|---|---|---|
| 33 | Riser Submits a Session Request | spec 005 Story 1 |
| 34 | Lifter Accepts or Declines a Session Request | spec 005 Story 2 |
| 35 | Riser and Lifter Complete a Live Video Session | spec 005 Story 3 |
| 36 | Post-Session Feedback | spec 005 Story 4 |
| 37 | Activity Feed | spec 005 Story 5 |
| 38 | Lifter Submits for Verification | spec 005 Story 6 |
| 39 | Admin Reviews Verification Queue | spec 005 Story 7 |
| 40 | Session Reminders (Automated) | spec 005 Story 8 |

### Step 2b (if PI 2): Move spec

Move `specs/005-sessions-video-verification/` → `specs-pi2/005-sessions-video-verification/`
and update references in `CLAUDE.md`.

---

## Track G — Mobile Shell (new spec or story)

> v2 #28 (Mobile App Shell & Distribution) has no spec. It is currently a single user
> story with no acceptance criteria, no data model, and no tasks.
>
> Depending on scope, this could be:
> (a) A new dedicated spec (`specs/007-mobile-shell/`)
> (b) A section added to spec 001 (Platform Foundation)

**Action required:**

Confirm scope of mobile shell work for PI 1:
- React Native vs web (PWA) vs hybrid (Capacitor/Expo)?
- iOS + Android distribution (App Store + Play Store), or web-only for PI 1?
- If native, Apple Developer account + ASWebAuthenticationSession are blockers

### Step 1: Clarify

```
/speckit-clarify
```

> **Questions to answer:**
> 1. Is the mobile app native (React Native / Expo) or a web wrapper (Capacitor / PWA)?
> 2. Is App Store + Play Store distribution in PI 1 scope, or is a mobile web experience sufficient?
> 3. If native: is Apple Sign-In (requires Apple Developer account + App Store entitlement) a PI 1 requirement?

### Step 2 (if dedicated spec): Create Mobile Shell Spec

```
/speckit-specify
```

### Step 3: Plan

```
/speckit-plan
```

### Step 4: Tasks

```
/speckit-tasks
```

### Step 5: Analyze

```
/speckit-analyze
```

---

## Open Decisions Required Before Work Can Start

The following product/scope decisions must be resolved before any spec amendments are made.
Until they are answered, the reconciliation tracks above are blocked.

| # | Decision | Blocking Track | Options |
|---|---|---|---|
| D1 | Is the **Consent Gate** (DPDP Act 2023) a user story in v2 CSV, or infrastructure? | B | Add to v2 CSV / annotate as compliance-only |
| D2 | Should **v2 #32** (Both Role prompt) be a standalone spec story or a scenario in 002 Story 5? | B | New Story 9 / Scenario in Story 5 |
| D3 | What is the **"so that" clause** for v2 #11 (Lifter Step 3/3 — Verification Status)? | B | Product to provide |
| D4 | Are **Types 2 & 3** (scoped recalc + drift detection) confirmed **PI 1** scope? | C | Confirm in / move to PI 2 |
| D5 | Is **Trajectory Update Notifications** (#25) a new spec 006 story, or a separate spec? | C | Add to 006 / new spec |
| D6 | Is the **Connect Page** a working PI 1 feature or a placeholder shell? | E | Full feature / shell |
| D7 | Are the **Network tabs** (Lifter's Risers Helped, Riser's Peers) PI 1 scope? | E | In / out |
| D8 | Should **Data Rights** (download, delete, withdraw) appear in v2 CSV? | E | Add / annotate as compliance |
| D9 | Are **Sessions** (booking, video, feedback, verification) **PI 1 or PI 2**? | F | Keep in PI 1 / move to PI 2 |
| D10 | Is the **Mobile App** native (React Native/Expo) or web (PWA/Capacitor) for PI 1? | G | Native / web |

---

## File Reference

| File | Purpose |
|---|---|
| `docs/user-stories-phase-1-revised-v2.xlsx` | v2 source of truth (32 stories) |
| `docs/user-stories-v2-P1_Features.csv` | CSV export of v2 P1 Features sheet |
| `docs/user-stories-v2-vs-specs-sync.md` | Full row-by-row sync analysis |
| `docs/user-stories-v1-vs-v2-comparison.md` | v1 → v2 story-level diff |
| `specs/00X-*/spec.md` | Six sprint specs (source for reconciliation) |
| `SPECKIT_RUNBOOK.md` | Original sprint workflow runbook |
