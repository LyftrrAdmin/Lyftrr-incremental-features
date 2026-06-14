# Data model: Reputation & Reliability (Risers + Lifters)

**Status:** Design (greenfield — not yet built)
**Last updated:** 2026-06-12
**Related:** [Skills, roles & trajectories data model](./data-model-skills-roles-trajectories.md), [Architecture improvements](./improvements.md)

---

## Why this doc

Today the platform makes a **Lifter evaluatable on paper** (the Sprint 5/6 specs describe verification scores, `legacy_score`, `return_rate`, ratings, levels) but captures **almost nothing about a Riser's track record**, and the counterparty sees neither side's history at decision time.

Two corrections from a codebase audit (2026-06-12) frame this design:

1. **The reputation layer is spec-only.** None of `session_feedback`, `lifter_verifications`, `match_scores`, `xp_grants`, `badges`, or the lifter reputation columns (`legacy_score`, `return_rate`, `value_created`, `lifter_level`) exist in the Drizzle schema. `sessions` is still the minimal Sprint-1 shape. Matching has **zero implementation** anywhere in the repo.
2. **So this is greenfield**, and the right move is a **bidirectional** model from the start — not re-implementing the spec's lifter-only asymmetry.

This doc specifies a reputation + reliability model that applies symmetrically to both roles, with reputation living in a dedicated `user_reputation` table (not denormalized columns on `profiles`).

---

## Concepts

Two distinct, separately-stored signals per user **per role**:

| Signal | Question | Source | Example |
|--------|----------|--------|---------|
| **Reputation** | How good were they in the engagement? | Feedback *received* as this role | avg rating, "would request again" rate |
| **Reliability** | Do they show up and honor commitments? | Session *lifecycle events* as this role | no-show rate, completion rate, late-cancel rate |

**Role-scoped, not user-scoped.** A `both` user has two reputations: as a mentor (`lifter`) they're rated on mentoring quality; as a mentee (`riser`) they're rated on preparedness/engagement. Reliability is measured separately from the sessions where they held each role. This is why `user_reputation` is keyed by `(user_id, role)`.

```
session events  ──► reliability metrics ─┐
                                          ├──► user_reputation (user_id, role) ──► decision-time card + matching input
session_feedback ──► reputation metrics ─┘
```

---

## Entity relationship

```mermaid
erDiagram
  users ||--o{ sessions : "as riser_id / lifter_id"
  sessions ||--o{ session_feedback : "0-2 per session"
  users ||--o{ session_feedback : "author / subject"
  users ||--o{ user_reputation : "1 per role held"
```

---

## 1. `session_feedback` (NEW — build it)

Post-session feedback, **bidirectional**. Each completed session can yield up to two rows (riser→lifter, lifter→riser). `subject_user_id` makes reputation aggregation a simple group-by; `author_role` gives direction.

```sql
CREATE TABLE session_feedback (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id          UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  author_user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- person being rated
  author_role         TEXT NOT NULL CHECK (author_role IN ('riser','lifter')),
  star_rating         SMALLINT NOT NULL CHECK (star_rating BETWEEN 1 AND 5),
  free_text           TEXT,                                  -- max 1000 chars at service layer
  would_request_again BOOLEAN,                               -- riser → lifter only; null otherwise
  mentee_prepared     BOOLEAN,                               -- lifter → riser only; null otherwise
  dimensions          JSONB NOT NULL DEFAULT '{}',           -- optional sub-ratings (communication, knowledge, …) — future
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (session_id, author_user_id)                        -- one submission per author per session
);

CREATE INDEX idx_session_feedback_subject ON session_feedback(subject_user_id);
CREATE INDEX idx_session_feedback_session ON session_feedback(session_id);
```

**Notes**
- Supersedes the Sprint-5 `session_feedback` spec; adds `subject_user_id` (direct aggregation) and `dimensions` (forward-compatible). `riser_prepared` is renamed `mentee_prepared` for clarity.
- Feedback is only solicited for `COMPLETED` sessions.
- `would_request_again` is required when `author_role = 'riser'`; `mentee_prepared` required when `author_role = 'lifter'` (enforced at service layer).

---

## 2. `sessions` (EXTEND — capture the raw reliability events)

`sessions` currently records only `id, riser_id, lifter_id, status, topic, scheduled_at, video_room_id, created_at`. Reliability cannot be derived without lifecycle timestamps **and attribution of who cancelled / who didn't show**. `sessionStatusEnum` already has `NO_SHOW`, `CANCELLED`, `EXPIRED`, `COMPLETED` — the vocabulary exists; the evidence isn't recorded.

```sql
ALTER TABLE sessions
  ADD COLUMN started_at          TIMESTAMPTZ,                     -- first participant joins
  ADD COLUMN ended_at            TIMESTAMPTZ,                     -- set on COMPLETED
  ADD COLUMN expires_at          TIMESTAMPTZ,                     -- PENDING auto-expiry deadline
  ADD COLUMN message             TEXT,                            -- optional request note
  ADD COLUMN cancelled_by        UUID REFERENCES users(id),       -- attribution
  ADD COLUMN cancelled_at        TIMESTAMPTZ,
  ADD COLUMN cancellation_reason TEXT,
  ADD COLUMN no_show_user_id     UUID REFERENCES users(id);       -- party that did not show
```

**Notes**
- `cancelled_by` + `cancelled_at` let us classify **late** cancellations (within N hours of `scheduled_at`) vs. timely ones — late cancels count against reliability, timely ones much less.
- `no_show_user_id` attributes a `NO_SHOW` to the responsible party. A no-show by the *counterparty* must not penalize the party who showed.

---

## 3. `user_reputation` (NEW — the aggregate, separate table)

One row per `(user_id, role)`. **Recomputed from `sessions` + `session_feedback`**, never written directly by request handlers. A `both` user can have up to two rows.

```sql
CREATE TABLE user_reputation (
  user_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role                 TEXT NOT NULL CHECK (role IN ('riser','lifter')),

  -- Reputation (earned — from feedback received as this role)
  avg_star_rating      NUMERIC(3,2),                       -- null until first rating
  ratings_count        INTEGER  NOT NULL DEFAULT 0,
  recommend_rate       NUMERIC(5,2),                       -- lifter: % would_request_again; riser: % mentee_prepared
  reputation_score     SMALLINT CHECK (reputation_score BETWEEN 0 AND 100),  -- null when cold-start

  -- Reliability (behavioral — from session lifecycle as this role)
  sessions_booked      INTEGER  NOT NULL DEFAULT 0,
  sessions_completed   INTEGER  NOT NULL DEFAULT 0,
  no_show_count        INTEGER  NOT NULL DEFAULT 0,
  cancelled_count      INTEGER  NOT NULL DEFAULT 0,
  late_cancelled_count INTEGER  NOT NULL DEFAULT 0,
  completion_rate      NUMERIC(5,2),                       -- completed / accountable bookings
  no_show_rate         NUMERIC(5,2),
  reliability_score    SMALLINT CHECK (reliability_score BETWEEN 0 AND 100),  -- null when cold-start

  -- Lifecycle
  first_session_at     TIMESTAMPTZ,
  last_session_at      TIMESTAMPTZ,
  is_new               BOOLEAN  NOT NULL DEFAULT TRUE,      -- cold-start flag (see below)
  last_recomputed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (user_id, role)
);

CREATE INDEX idx_user_reputation_role ON user_reputation(role, reputation_score DESC);
```

### Illustrative scoring (tune in eval — keep formulas out of the schema)

```
recommend_rate(lifter) = count(would_request_again = true) / ratings_count
recommend_rate(riser)  = count(mentee_prepared      = true) / ratings_count

reputation_score  = round(100 * (0.7 * avg_star_rating/5 + 0.3 * recommend_rate))     -- null if ratings_count = 0

accountable       = sessions_completed + no_show_count + late_cancelled_count          -- timely cancels excluded
completion_rate   = sessions_completed / accountable
reliability_score = round(100 * (completion_rate - no_show_penalty - late_cancel_penalty))  -- null if accountable = 0
```

- Keep **reputation** and **reliability** as separate scores. A blended "trust score" can be derived at read time if a single number is needed; do not bake the blend into storage.
- Spec mapping: this **supersedes** the planned `profiles.legacy_score` (→ `reputation_score`) and `profiles.return_rate` (→ `recommend_rate`). `value_created` (a monetary sum) and `lifter_level` (a derived tier) are *not* reputation and stay out of this table.

---

## Cold start (first-timers)

A user with no history must not read as `0/100`. That's the asymmetry that punishes newcomers and the thing to get right up front.

| State | Condition | What the counterparty sees |
|-------|-----------|----------------------------|
| **New** | `is_new = true` (no accountable sessions / no ratings) | "New to Lyftrr" — *not* a zero score |
| **Provisional** | a few sessions but below a confidence threshold | Score shown with a "limited history" qualifier |
| **Established** | enough sessions/ratings | Full score |

Optional provisional trust at zero-history: lifters can lean on verification status; risers on profile completeness / `resume_parsed`. Treat as a soft prior, clearly labelled — never silently fabricate a score.

---

## Recompute (event-driven, idempotent)

A BullMQ job recomputes a single `(user_id, role)` row by **re-aggregating from source tables** (full recompute, not incremental — self-healing and simpler).

| Job | Queue | Idempotency key | Trigger |
|-----|-------|-----------------|---------|
| `reputation-recompute` | `reputation` | `user_id:role:trigger_event_id` | `session → COMPLETED / NO_SHOW / CANCELLED`, `session_feedback` inserted |

Mirrors the existing trajectory/gamification queue pattern (`docs/improvements.md`). On a session event, enqueue a recompute for **both** parties (each in their session role).

---

## #4 — History at decision time (read model)

What a counterparty sees **before accepting**, role-appropriate, served from `user_reputation` + a little session context:

- **Reputation:** avg rating, ratings count, recommend/prepared rate
- **Reliability:** completion rate, no-show/late-cancel signal, reliability badge
- **Context:** sessions completed, tenure (`users.created_at`), recurring topics, "New" if cold-start

**Privacy:** gate exposure behind the planned `user_settings` privacy toggles (`profile_visibility`, `show_*`) — also not yet built. Reliability shown to a prospective counterparty is a legitimate-interest signal; decide per field what is public vs. matching-internal-only.

Surfaces: the Lifter's incoming `session_request` view (today's notification payload is just `{ sessionId, lifterId, riserId }`), and the Riser's Lifter cards.

---

## Build order

| Step | Work |
|------|------|
| R0 | Extend `sessions` (lifecycle + attribution columns); set them in the session state machine |
| R1 | Build `session_feedback`; collect on `COMPLETED`, both directions |
| R2 | Build `user_reputation`; `reputation-recompute` job; enqueue on session/feedback events |
| R3 | Decision-time read model + counterparty card; cold-start handling |
| R4 | Feed `reliability_score` / `reputation_score` into matching as a signal (matching itself is unbuilt) |

---

## Open questions

- **Reliability symmetry of penalty:** should a riser no-show and a lifter no-show weigh the same, given only one side is paying? If the lifter is paying and it's a no show, then obviously we don't need to penalize them. It's just the feed that would matter. But if the lifter cancels and takes a refund for example, that should be penalized, if done multiple times. Like uber
- **Decay:** should old no-shows/ratings fade (rolling window vs. lifetime)? Recommend a half-life so users can recover. - Agree, let's keep 1 month half-life?
- **Visibility of reliability:** public on profiles, or only surfaced contextually at request/accept time? - Public on profiles, but rather than a score we just need to have metrics (for lifters, things like how likely they turn up on time, average session feedback, cancellation risk etc.)
- **Disputes:** can a no-show / low rating be contested before it hits the aggregate? - Not through an UI for now, it's like an email and adjusted through backend db manually for now

---

## File reference (target)

| Concern | Path |
|---------|------|
| Sessions schema (extend) | `apps/backend/src/db/schema/sessions.ts` |
| Session feedback (new) | `apps/backend/src/db/schema/session-feedback.ts` |
| User reputation (new) | `apps/backend/src/db/schema/user-reputation.ts` |
| Status enum (has NO_SHOW/CANCELLED) | `apps/backend/src/db/schema/enums.ts` |

---

## Revision log

| Date | Change |
|------|--------|
| 2026-06-12 | Initial design: bidirectional reputation + reliability; separate `user_reputation` table; greenfield audit correction (reputation/matching layer is spec-only) |
