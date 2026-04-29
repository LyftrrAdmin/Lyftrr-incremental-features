# Quickstart: Home Dashboard and Rise (Trajectory) Page

**Sprint 3** | Last updated: 2026-04-17

---

## Prerequisites

Before starting Sprint 3 implementation:

- [ ] Sprint 1 schema is migrated (`users`, `profiles`, `sessions`, `audit_logs`, `consent_records`, `verification_status`)
- [ ] Sprint 2 onboarding flows are complete (all three user types have valid profile rows after onboarding)
- [ ] `libs/auth/adapter.ts` exists with `requireAuth()` and `getCurrentUser()`
- [ ] Sprint 1 design tokens are in `tailwind.config.ts` + `globals.css`
- [ ] Sprint 1 `AppShell` / `MobileShell` layouts are in place

---

## Seed Data Setup

Sprint 3 uses static seeded data. Run the seed script after running the Sprint 3 migration:

```bash
# From repo root
npm run db:migrate             # applies Sprint 3 migration (new columns + tables)
npm run db:seed:sprint3        # seeds 3 test users with trajectory + activity feed data
```

**Seeded test users** (all pre-onboarded in Sprint 2 seed as well):

| Email | Type | XP | Streak | Trajectory |
|-------|------|----|--------|------------|
| priya@test.lyftrr.com | Riser | 450 | 7 days | PM path, 2/5 milestones |
| arjun@test.lyftrr.com | Lifter | — | — | Help 100 Risers, 47/100 |
| ritu@test.lyftrr.com | Dual | 1200 | 14 days | PM path + Legacy |

---

## Local Development

```bash
npm run dev          # starts both frontend (:3000) and backend (:4000)
```

### Test Home Dashboard

1. Sign in as `priya@test.lyftrr.com` → navigate to `/home`
   - Verify Progress Card: "Explorer", XP bar 450/500, 7-day streak flame
   - Verify ROI widget shows ₹0 (no sessions today unless seeded for today)
   - Verify sidebar shows quick stats + upcoming session (if seeded) + 5 activity items

2. Sign in as `arjun@test.lyftrr.com` → navigate to `/home`
   - Verify: Lives Impacted, Value Created, Legacy Score visible
   - Verify: No XP bar, no career goal widget

3. Sign in as `ritu@test.lyftrr.com` → navigate to `/home`
   - Verify: "My Growth / My Impact" toggle visible, Growth view default
   - Toggle to "My Impact" → verify Lifter panel switches in

### Test Rise Page

1. Sign in as `priya@test.lyftrr.com` → navigate to `/rise`
   - Verify: timeline with 5 milestone cards, 2 unlocked
   - Verify: "2 of 5 milestones completed"
   - Verify: ROI display shows projected LPA uplift
   - Verify: skills gap section has "have" tags + "need" tags; inspect source — no hardcoded strings

2. Sign in as `arjun@test.lyftrr.com` → navigate to `/rise`
   - Verify: Legacy Trajectory view — "47 of 100 Risers helped"
   - Verify: legacy milestone cards (3 shown, at least 1 completed)
   - Verify: No career trajectory elements visible

3. Sign in as `ritu@test.lyftrr.com` → navigate to `/rise`
   - Verify: "Career Trajectory / Legacy Trajectory" toggle
   - Toggle between views; verify each renders its content

---

## Key API Endpoints (Sprint 3)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/home` | Home Dashboard data (all widgets, by user type) |
| GET | `/api/rise` | Rise page data (career/legacy trajectory) |

Both endpoints require a valid Clerk session cookie. Return 401 if unauthenticated.

---

## Key File Paths

### New constants
- `libs/constants/src/skills.ts` — SKILLS taxonomy (SkillKey, SkillMeta)
- `libs/constants/src/xp-levels.ts` — XP_LEVELS + getLevelForXp()
- `libs/constants/src/session-value.ts` — SESSION_VALUE_INR

### New shared types (libs/types)
- `HomeResponse`, `RiserHomeData`, `LifterHomeData`, `DualHomeData`
- `RiseResponse`, `RiserRiseData`, `LifterRiseData`, `DualRiseData`
- `TrajectoryMilestoneData`, `SkillsGapData`, `LegacyTrajectoryData`

### New DB schema
- `apps/backend/src/db/schema/trajectories.ts` — career/legacy tables + milestones
- `apps/backend/src/db/schema/activity-feed.ts` — activity_feed table
- `apps/backend/src/db/schema/profiles.ts` — extended columns

### New backend
- `apps/backend/src/routes/home.ts` — GET /api/home
- `apps/backend/src/routes/rise.ts` — GET /api/rise
- `apps/backend/src/services/home.service.ts` — dashboard data aggregation
- `apps/backend/src/services/rise.service.ts` — trajectory data + skills gap

### New frontend
- `apps/frontend/src/app/(protected)/home/page.tsx` — Home Dashboard RSC
- `apps/frontend/src/app/(protected)/rise/page.tsx` — Rise page RSC
- `apps/frontend/src/components/home/` — widget components
- `apps/frontend/src/components/rise/` — trajectory components
- `apps/frontend/src/stores/view-toggle.store.ts` — Zustand store for Dual toggle state

---

## Running Tests

```bash
# From repo root
npx nx test backend -- --testPathPattern="home|rise"    # backend unit + integration
npx nx test frontend -- --testPathPattern="home|rise"   # frontend component + unit
npm run test:coverage                                    # verify ≥80% backend / ≥70% frontend
npx nx lighthouse frontend                              # verify Lighthouse ≥95
```
