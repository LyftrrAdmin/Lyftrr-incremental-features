# LYFTRR Monorepo

NX monorepo with npm workspaces.

## Structure

- `apps/frontend` — Next.js 16 (React 19, Tailwind 4)
- `apps/backend` — Express API (TypeScript)
- `libs/` — Shared libraries
- `infra/` — Docker Compose orchestration
- `docs/` — Design system, architecture, guides

## Commands

- `npm run dev` — Run all apps
- `npm run dev:frontend` — Frontend only
- `npm run dev:backend` — Backend only
- `npx nx build frontend` — Build frontend
- `npx nx build backend` — Build backend
- `npx nx graph` — View dependency graph

@apps/frontend/AGENTS.md

## Database Changes

**Never execute SQL directly.** All schema changes must go through Drizzle migration files so local and deployment environments stay in sync.

- Schema changes → edit `apps/backend/src/db/schema/*.ts`, then run `npx drizzle-kit generate` to produce a migration file
- Apply migrations → `npx drizzle-kit migrate` (never `drizzle-kit push`)
- One-off data fixes → write a script in `apps/backend/src/db/scripts/` and run it explicitly, never raw `psql`
- The following are **banned**: `psql -c`, `docker exec ... psql`, `drizzle-kit push`, any inline SQL string passed to a shell

## Source of Truth

- **`docs/user-stories-phase-1-revised.csv`** is the single and final source of truth for all PI 1 requirements — for every feature, screen, API, or data model decision, this file takes precedence over all other documents, wireframes, or verbal agreements.
- When there is any conflict between the CSV and other artefacts (wireframes, specs, plan.md, tasks.md), the CSV wins. Flag the discrepancy and align other artefacts to the CSV, not the other way around.

## UX / Design Gaps (as of 2026-04-20)

The following PI 1 user stories have **no wireframe** in `docs/web-ux/`. Frontend build is blocked on these until UX delivers screens. Full analysis: `docs/web-ux-coverage-review.md`.

| # | Missing Screen | Blocking |
|---|---|---|
| 1 | Trajectory Generation Loading State (animated + error/retry) | Yes — critical path |
| 2 | Standalone Rise Page (full trajectory view for returning Risers) | Yes — critical path |
| 3 | Lifter Profile Review screen (between Screen E and Screen F) | Yes — critical path |
| 4 | Trajectory Stage & Milestone Drill-Down (expanded states) | Needed before Sprint 4 FE |
| 5 | "What Changed" Summary / Trajectory Updated indicator | Needed before Sprint 4 FE |

Three existing screens also merge two separate user stories each — UX team must confirm these single-screen treatments are intentional before dev builds step/progress logic:
- `screen-a-role-aspiration.png` — merges Riser Current Role + Career Aspiration stories
- `screen-d-background-achievements.png` — merges Lifter Background + Accomplishments stories
- `screen-e-expertise-offerings.png` — merges Lifter Expertise Areas + Service Offerings stories

## Active Technologies
- TypeScript 5.x (frontend + backend + libs) (spec-kit/v2)
- PostgreSQL (primary state), Redis (rate limit counters + BullMQ queues) (spec-kit/v2)
- PostgreSQL (primary) — 5 new tables (`career_trajectories`, `trajectory_milestones`, `legacy_trajectories`, `legacy_milestones`, `activity_feed`); `profiles` extended with XP/streak/Lifter stats. No Redis usage in Sprint 3. (spec-kit/v2)
- React Server Components for `/home` and `/rise` pages; Zustand for Dual view-toggle state only (spec-kit/v2)
- `libs/constants/skills.ts` (SKILLS keyed map), `libs/constants/xp-levels.ts` (getLevelForXp), `libs/constants/session-value.ts` (SESSION_VALUE_INR) (spec-kit/v2)

## Recent Changes
- spec-kit/v2: Sprint 3 plan — Home Dashboard + Rise page. 5 new DB tables, 2 new API endpoints (GET /api/home, GET /api/rise), 3 new constants files. No new npm packages.
- spec-kit/v2: Sprint 4 plan — Connect Page, Profile Pages, Settings. 2 new DB tables (`user_settings`, `audit_logs`); `profiles` +3 columns (`skills_to_develop`, `expertise_areas`, `availability`). 4 new API route groups (connect, profile, settings, data). `libs/utils/src/match-score.ts` (computeMatchScore, 5-signal formula). No new npm packages.
- spec-kit/v2: Sprint 5 plan — Sessions, Video, Activity Feed, Lifter Verification. 4 schema changes (`sessions` +6 cols, `users.is_admin`, `session_feedback`, `lifter_verifications`, `in_app_notifications`). 6 new API route groups. `@100mslive/react-sdk` (frontend only, dynamic import to video room). 2 new BullMQ job types (`session-reminder`, `session-expiry`). 3 new utils (`computeAvailableSlots`, `computeVerificationScore`, `generateIcsContent`).
