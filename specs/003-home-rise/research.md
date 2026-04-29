# Research: Home Dashboard and Rise (Trajectory) Page

**Branch**: `spec-kit/v2` | **Date**: 2026-04-17

---

## Decision 1: API Granularity — Single Aggregated Endpoint vs Per-Widget Requests

**Decision**: Single aggregated endpoint per page: `GET /api/home` and `GET /api/rise`. Each returns all data required for its page in one response, shaped by the authenticated user's type (`riser | lifter | dual`).

**Rationale**: The Home Dashboard has 6–7 data widgets all required for first render (Progress Card, ROI/Impact widget, Streak, Priority Actions, Sidebar stats, Upcoming session, Activity feed). Separate per-widget endpoints would create a request waterfall and make SC-003 (LCP ≤ 2.5s) difficult to achieve. A single server-side fetch before rendering eliminates the waterfall. React Query caches the response per user, so subsequent visits are instant. The response type is discriminated by `userType` so the frontend knows which optional fields are present.

**Alternatives considered**:
- Per-widget endpoints (e.g., `/api/home/stats`, `/api/home/upcoming-session`): causes waterfall on initial render; cache invalidation becomes complex.
- GraphQL: appropriate at scale, but over-engineered for 2 pages with known, static shapes in Sprint 3.
- Parallel `Promise.all` client-side: still requires multiple round-trips; no benefit over SSR aggregation.

---

## Decision 2: Data Rendering Strategy — React Server Components vs Client-Side Fetch

**Decision**: React Server Components (RSC) for initial page render. The `/home` and `/rise` page components are async server components that call backend API endpoints server-side, passing data as props to client components. Client-side Zustand state manages the Dual toggle (`My Growth / My Impact`, `Career Trajectory / Legacy Trajectory`) — no network request needed for toggle switches.

**Rationale**: RSC fetches happen before HTML is sent to the browser, eliminating the loading skeleton on first paint and achieving SC-003 (LCP ≤ 2.5s). The page bundle is smaller because server components do not ship their data-fetching code to the client. Toggle state (Dual view switching per FR-012, FR-022) is pure client-side UI state with no data refetch — Zustand is ideal. React Query is used for subsequent refetches (e.g., pull-to-refresh on mobile) and cache invalidation.

**Alternatives considered**:
- Client-side only (React Query `useQuery`): loading skeleton on every cold visit; harder to hit LCP targets on 4G India.
- Full SSR with `getServerSideProps` (Pages Router): Sprint 3 uses App Router; RSC is the App Router equivalent and avoids the legacy Pages Router.
- Static Site Generation: data is user-specific, so pre-generation is not applicable.

---

## Decision 3: Skills Taxonomy Structure

**Decision**: Export `SKILLS` from `libs/constants/skills.ts` as a `Record<string, SkillMeta>` where the key is a machine-readable slug (e.g., `"product_management"`) and the value is `{ label: string; category: SkillCategory }`. Export `SKILL_KEYS` as `typeof SKILLS[keyof typeof SKILLS]` for type safety. All DB storage uses keys (slugs); display labels are looked up at render time.

**Rationale**: A keyed map allows O(1) label lookup by key, which is the primary operation when rendering skill tags. Storing slugs in the DB (in `profiles.current_skills` and `career_trajectories.goal_skills`) means display label changes never require a DB migration. Per FR-025 and SC-007, no skill string appears in component code — components always call `SKILLS[key].label`. `category` enables future grouping by domain (e.g., "Technical", "Management", "Domain").

**Alternatives considered**:
- Array of `{ key, label }` objects: O(n) lookup; less ergonomic for component `SKILLS[key].label` access pattern.
- Hardcoded inline arrays in components: violates FR-025 and Constitution Principle XIII (no magic strings) — rejected.
- DB-driven taxonomy: adds infrastructure dependency; taxonomy is stable and belongs in constants for Sprint 3.

---

## Decision 4: Career Trajectory Timeline — CSS Flexbox vs SVG

**Decision**: CSS Flexbox layout with a pseudo-element connecting line for the milestone timeline on the Rise page. Each milestone is a `div` styled with design tokens; the vertical connecting line is a CSS `::before` pseudo-element on the container.

**Rationale**: A CSS-only timeline is fully responsive (no viewport-size SVG calculations), purely driven by design tokens (Constitution Principle VI), requires no JavaScript for layout, and meets SC-008 (no hardcoded pixel values). SVG would require explicit coordinate calculations that break responsive layouts without additional JS. Libraries like `vis-timeline` or `react-chrono` add bundle weight conflicting with SC-004 (≤ 500KB page weight).

**Alternatives considered**:
- SVG timeline: pixel-perfect but requires JS for responsive coordinate recalculation; incompatible with pure Tailwind token approach.
- `react-chrono` or similar library: ~120KB additional bundle; exceeds page weight budget with other dependencies.
- Table/list layout (no visual line): loses the timeline metaphor — the spec explicitly calls for "visual timeline".

---

## Decision 5: XP Level Constants and Computation

**Decision**: Export `XP_LEVELS` from `libs/constants/xp-levels.ts` as a sorted array `Array<{ name: string; minXp: number; maxXp: number }>`. Export a helper `getLevelForXp(xp: number): XPLevel` that returns the matching level object. Profiles store `current_xp` (integer); level name and progress bar are computed at render time from the constant.

**Rationale**: Level thresholds defined in Sprint 6 (gamification) — storing the level name redundantly in the DB creates a sync risk. Computing from a constant is always correct. Per Constitution Principle XIII, magic numbers are forbidden — `getLevelForXp(450)` returning `{ name: "Explorer", minXp: 300, maxXp: 500 }` is clear and testable. Sprint 3 seeds `current_xp` directly; Sprint 6 adds the XP grant job.

Level definitions (Sprint 3 seeding baseline):
- Starter: 0–499 XP
- Explorer: 500–1499 XP
- Climber: 1500–2999 XP
- Achiever: 3000–5999 XP
- Trailblazer: 6000–9999 XP
- Visionary: 10000–15999 XP
- Luminary: 16000–24999 XP
- Legend: 25000+ XP

**Alternatives considered**:
- Store level name in DB: denormalized; requires migration whenever level thresholds change.
- Compute in backend and return in API response: correct, but the frontend still needs the threshold for the XP progress bar (current / max). Returning all level data from the API is redundant — the constant already ships with the frontend bundle.

---

## Decision 6: Session Value Constant

**Decision**: Export `SESSION_VALUE_INR = 1500` from `libs/constants/session-value.ts`. The ROI widget computes `sessionsToday × SESSION_VALUE_INR`. Dynamic session pricing is out of scope for Sprint 3.

**Rationale**: FR-007 specifies "estimated session value" for the ROI widget. The clarification confirmed ₹1,500 per session for Sprint 3. Per Constitution Principle XIII, this must be a named constant — not a magic number in the component. The constant is in `libs/constants` (shared) because the backend may also use it for seeding.

**Alternatives considered**:
- Fetch from backend: adds unnecessary round-trip for a static value.
- Inline `1500` in component: violates Constitution Principle XIII (no magic numbers) and makes future updates error-prone.

---

## Decision 7: Page-Level API Response — Union Type vs Discriminated Union

**Decision**: The `GET /api/home` response type is a discriminated union on `userType`: `RiserHomeData | LifterHomeData | DualHomeData`. The frontend narrows the type using `if (data.userType === 'riser')` before accessing type-specific fields. Shared fields (greeting, upcomingSession, activityFeed) are in a `HomeDataBase` interface that all three extend.

**Rationale**: Constitution Principle X requires all API types in `libs/types`. A discriminated union ensures TypeScript enforces that Riser-only fields (xpProgress, roiToday) cannot be accessed on Lifter data and vice versa — preventing a class of runtime bugs. The alternative (one large optional-field object) compiles but loses type narrowing and violates the intent of shared type contracts.

**Alternatives considered**:
- Single flat response type with all fields optional: compiles but no type safety; frontend must defensive-check every optional field.
- Separate endpoints per user type: tripplication of backend logic; user type routing is trivial at the service layer.
