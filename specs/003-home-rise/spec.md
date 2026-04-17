# Feature Specification: Home Dashboard and Rise (Trajectory) Page

**Feature Branch**: `spec-kit/v2`  
**Created**: 2026-04-17  
**Status**: Draft  
**Sprint**: 3

## Overview

Two core pages forming the heart of the user experience on the LYFTRR platform. The **Home Dashboard** is the landing page after login, providing a personalised snapshot of progress, upcoming activity, and contextual actions. The **Rise Page** visualises the user's career or impact trajectory as a milestone-based path. Both pages serve all three user types — Riser, Lifter, and Dual — with role-appropriate data panels and views. All trajectory and milestone data is statically seeded in Sprint 3; Gemini AI integration is deferred to Sprint 6.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Riser Home Dashboard (Priority: P1)

A Riser logs in and sees their personalised dashboard: a greeting with their current XP level, an XP progress bar toward the next level, today's estimated value unlocked, a streak counter, three contextual priority action stubs, and a right sidebar showing quick stats, their next upcoming session, and a recent activity feed.

**Why this priority**: The Home Dashboard is the first screen users see after login. Without it, the platform has no coherent entry point. The Riser view is the primary user type in Sprint 3.

**Independent Test**: Can be tested by seeding a Riser user with profile, XP, streak, and one upcoming session, navigating to `/home`, and verifying all widgets render with correct data.

**Acceptance Scenarios**:

1. **Given** a Riser with 450 XP (level "Explorer", threshold 500), **When** they visit `/home`, **Then** the Progress Card shows "Explorer", the XP bar shows 450/500, and the streak count is displayed with a flame icon.
2. **Given** a Riser who completed 2 sessions today each valued at ₹1,500, **When** they view the ROI widget, **Then** it displays "Value unlocked today: ₹3,000".
3. **Given** a Riser with an upcoming session in 2 hours, **When** they view the right sidebar, **Then** the upcoming session card shows the expert's name, avatar, topic, time, and a "Join" button.
4. **Given** a Riser with no upcoming sessions, **When** they view the sidebar, **Then** the upcoming session card is absent or shows a "No sessions scheduled" empty state.
5. **Given** a Riser viewing the dashboard, **When** the Priority Actions section renders, **Then** exactly 3 static action cards are displayed (stubs — Pulse AI integration deferred to Sprint 6).

---

### User Story 2 — Lifter Home Dashboard (Priority: P2)

A Lifter logs in and sees their impact-focused dashboard: "Lives Impacted" counter, "Value Created" this month and total, return rate %, Legacy Score, and contextual action stubs. The right sidebar shows Lifter-specific quick stats (total sessions given, sessions this month, match quality %). The ROI widget is replaced by "Value Created" framing.

**Why this priority**: Lifters are a core user type. Their dashboard must speak their language — impact, not personal growth. Without this, Lifters have no meaningful home screen.

**Independent Test**: Can be tested by seeding a Lifter user and navigating to `/home`, verifying Lifter-specific widgets render (no XP bar, no career goal — shows Legacy Score and Lives Impacted instead).

**Acceptance Scenarios**:

1. **Given** a Lifter who has completed 34 sessions, **When** they visit `/home`, **Then** the dashboard shows "Lives Impacted: 34" and their Legacy Score.
2. **Given** a Lifter, **When** they view the home dashboard, **Then** no XP progress bar or career goal progress widget is visible.
3. **Given** a Lifter, **When** they view the Value Created widget, **Then** it shows total value created and value created this month (not "Value unlocked today").

---

### User Story 3 — Dual User Home Dashboard (Priority: P3)

A Dual user sees both the Riser and Lifter panels on the same dashboard, with a toggle labelled "My Growth / My Impact" to switch between the two views. By default, the Growth view is shown first.

**Why this priority**: Dual users are the most advanced persona and the dashboard must accommodate both their growth and impact identities. The toggle mechanism is also needed for the Rise page.

**Independent Test**: Can be tested by seeding a Dual user and navigating to `/home`, toggling between views, and verifying each view renders the correct widgets.

**Acceptance Scenarios**:

1. **Given** a Dual user, **When** they visit `/home`, **Then** a "My Growth / My Impact" toggle is visible and the Growth view is active by default.
2. **Given** a Dual user on the Growth view, **When** they click "My Impact", **Then** the dashboard switches to the Lifter view (Lives Impacted, Value Created, Legacy Score).
3. **Given** a Dual user, **When** they switch views, **Then** the sidebar updates to reflect the active view's stats.

---

### User Story 4 — Riser Rise (Trajectory) Page (Priority: P4)

A Riser visits `/rise` and sees a visual timeline of their career trajectory from their current role to their goal role. The page shows 4–6 milestone cards with completion percentage and locked/unlocked state, a progress summary ("X of Y milestones completed"), an estimated time to goal, a projected ROI uplift in LPA, and a skills gap analysis tag list showing skills they have vs. skills needed.

**Why this priority**: The Rise page is the core differentiator for Risers — it visualises why they're on the platform. Seeded static data makes this achievable in Sprint 3.

**Independent Test**: Can be tested by seeding a Riser with trajectory data (current role, goal role, milestones, skills) and navigating to `/rise`, verifying the timeline and all milestone cards render.

**Acceptance Scenarios**:

1. **Given** a Riser with goal role "Product Manager" and 2 of 5 milestones completed, **When** they visit `/rise`, **Then** the trajectory timeline renders with 5 milestone cards, 2 shown as completed/unlocked, and the summary reads "2 of 5 milestones completed".
2. **Given** a Riser, **When** the Rise page renders, **Then** the ROI display shows "Projected value of reaching [goal role]: ₹X LPA uplift" using seeded data.
3. **Given** a Riser with skills gap data seeded, **When** they view the skills gap section, **Then** skills are rendered as colour-coded tags: "have" tags vs "need" tags, using skills from `libs/constants/skills.ts` — no skill names are hardcoded in any component.

---

### User Story 5 — Lifter Rise (Legacy Trajectory) Page (Priority: P5)

A Lifter visits `/rise` and sees their Legacy Trajectory: an impact goal (e.g., "Help 100 Risers"), progress toward that goal (e.g., "47 of 100 Risers helped"), legacy milestone cards (e.g., "First 10 sessions", "First Riser promoted", "50 sessions"), and total value created plus value created this month.

**Why this priority**: Lifters need their own trajectory view to maintain engagement. Without it, `/rise` is inaccessible or broken for Lifters.

**Independent Test**: Can be tested by seeding a Lifter with impact goal and legacy milestones and navigating to `/rise`, verifying Legacy Trajectory view renders correctly.

**Acceptance Scenarios**:

1. **Given** a Lifter with an impact goal of 100 Risers and 47 helped, **When** they visit `/rise`, **Then** the page shows "47 of 100 Risers helped" and the legacy milestone cards.
2. **Given** a Lifter, **When** the Rise page renders, **Then** no career trajectory elements (current role → goal role, LPA uplift, career skills gap) are visible.

---

### User Story 6 — Dual User Rise Page Toggle (Priority: P6)

A Dual user visits `/rise` and can toggle between "Career Trajectory" (Riser view) and "Legacy Trajectory" (Lifter view). The toggle state persists within the session.

**Why this priority**: Dual users must be able to see both trajectories. This completes the three-persona story for the Rise page.

**Independent Test**: Can be tested by seeding a Dual user with both trajectory and legacy data and navigating to `/rise`, toggling views, and verifying each renders its own content.

**Acceptance Scenarios**:

1. **Given** a Dual user, **When** they visit `/rise`, **Then** a toggle "Career Trajectory / Legacy Trajectory" is visible and Career Trajectory is shown by default.
2. **Given** a Dual user on Career Trajectory, **When** they click "Legacy Trajectory", **Then** the Lifter Rise view renders (impact goal, legacy milestones, value created).

---

### Edge Cases

- What happens when a Riser has no sessions completed yet (XP = 0, streak = 0)? → All widgets render with zero/empty states; no blank screens or JS errors.
- What happens when a Lifter has never given a session? → Lives Impacted shows 0, Value Created shows ₹0, Legacy Score shows starting value.
- What happens when a Dual user has no sessions in either role? → Both views render empty states without errors.
- What if a user has no upcoming sessions? → The upcoming session card in the sidebar shows a friendly empty state, not absent widget.
- What if skills taxonomy data is unavailable from `libs/constants/skills.ts`? → Skills gap section shows a loading/empty state; page does not crash.
- What happens on mobile for the right sidebar (300px desktop-only)? → Sidebar is hidden on mobile (< 1024px); quick stats are rendered as a dedicated stats section above the main content cards, always visible without any tap or toggle.
- What if the trajectory data for a Riser has no milestones seeded (i.e., a `career_trajectories` row exists but `trajectory_milestones` is empty)? → Rise page renders a "Your trajectory is being generated" placeholder; no JS errors from empty array iteration. This is distinct from TRAJECTORY_NOT_FOUND (HTTP 404), which occurs when no `career_trajectories` row exists at all.

---

## Requirements *(mandatory)*

### Functional Requirements

**Home Dashboard — Shared**

- **FR-001**: System MUST display a Progress Card on the Home Dashboard containing: personalised greeting (user's first name), current level name, XP progress bar (current XP / next threshold), and streak count with flame icon. The greeting format MUST be: "Hello, {firstName}!" where {firstName} is the user's first name from their profile.
- **FR-002**: System MUST display a "Priority Actions" section with exactly 3 static contextual action cards (stubs for Sprint 3; Pulse AI replacement deferred to Sprint 6).
- **FR-003**: System MUST display a right sidebar (desktop only, 300px) containing: quick stats panel, upcoming session card (if any), and recent activity feed (last 5 actions).
- **FR-004**: The recent activity feed MUST show the last 5 rows from a dedicated `activity_feed` table, ordered by timestamp descending. Supported event types: `session_completed`, `badge_earned`, `milestone_reached`. The table is written to by the backend at event time; in Sprint 3 it is populated via seed data.
- **FR-005**: The upcoming session card MUST show: expert name, expert avatar, session topic, scheduled time, and a "Join" button. If no upcoming session exists, an empty state message is shown.
- **FR-006**: The right sidebar MUST be hidden on mobile viewports (< 1024px). On mobile, the quick stats (total sessions, match quality %, upcoming session card) MUST be rendered as a stats section injected above the main content cards — always visible, requiring no tap or toggle.

**Home Dashboard — Riser View**

- **FR-007**: The Riser dashboard MUST display a "Value unlocked today" ROI widget showing: total value from sessions completed today × estimated session value, formatted as ₹X,XXX.
- **FR-008**: The Riser dashboard MUST display a Streak widget showing: current streak in days, longest streak, and last active date.
- **FR-009**: The quick stats panel for Risers MUST show: Total sessions attended, Sessions this month, Match quality average %.

**Home Dashboard — Lifter View**

- **FR-010**: The Lifter dashboard MUST display "Lives Impacted" (total unique Risers helped), "Value Created" (total and this month), return rate %, and Legacy Score in place of the XP/career goal widgets.
- **FR-011**: The quick stats panel for Lifters MUST show: Total sessions given, Sessions this month, Match quality average %.

**Home Dashboard — Dual View**

- **FR-012**: The Dual dashboard MUST display a "My Growth / My Impact" toggle that switches the main content between the Riser view and the Lifter view. The Growth view MUST be shown by default.
- **FR-013**: When a Dual user toggles views, the sidebar stats MUST update to reflect the active view (Riser stats or Lifter stats).

**Rise Page — Riser View**

- **FR-014**: The Rise page for Risers MUST display a visual career trajectory timeline from current role to goal role.
- **FR-015**: The timeline MUST contain 4–6 milestone cards. Each card MUST show: milestone name, description, completion percentage, and locked/unlocked state.
- **FR-016**: The Rise page MUST show a progress summary: "X of Y milestones completed" and estimated time to goal.
- **FR-017**: The Rise page MUST show an ROI display: "Projected value of reaching [goal role]: ₹X LPA uplift" (seeded data in Sprint 3).
- **FR-018**: The Rise page MUST show a skills gap analysis section with skills displayed as tags: "have" tags (skills from `profiles.current_skills`) and "need" tags (skills required for the goal role, stored in `career_trajectories`). All skill keys MUST resolve to display names via `libs/constants/skills.ts`; skill names MUST NOT be hardcoded inline in any component.

**Rise Page — Lifter View**

- **FR-019**: The Rise page for Lifters MUST display a Legacy Trajectory view showing: impact goal label (e.g., "Help 100 Risers"), current progress (e.g., "47 of 100 Risers helped"), and a visual progress indicator.
- **FR-020**: The Lifter Rise page MUST display legacy milestone cards with milestone name and completion state. Seeded milestones: "First 10 sessions", "First Riser promoted", "50 sessions".
- **FR-021**: The Lifter Rise page MUST display: total value created (all time) and value created this month.

**Rise Page — Dual View**

- **FR-022**: The Rise page for Dual users MUST display a "Career Trajectory / Legacy Trajectory" toggle. Career Trajectory is shown by default.
- **FR-023**: Toggle state on the Rise page MUST persist within the user's session (not required to persist across sessions in Sprint 3).

**Data & Seeding**

- **FR-024**: All trajectory, milestone, and stats data for Sprint 3 MUST be statically seeded via seed scripts or fixtures — no live AI computation. The data MUST be realistic and consistent with the schema.
- **FR-025**: Skills taxonomy used throughout the Rise page skills gap analysis MUST reference the named export from `libs/constants/skills.ts` — not hardcoded arrays or objects in components.

### Key Entities

- **UserProfile**: User's first name, user type (riser/lifter/dual), current role, goal role, current XP, current level, streak count, longest streak, last active date, current_skills (JSON array of skill keys from `libs/constants/skills.ts`).
- **XPLevel**: Level name, XP threshold for the level, XP threshold for the next level.
- **CareerTrajectory**: User ID, current role, goal role, estimated time to goal, projected LPA uplift, list of milestones.
- **TrajectoryMilestone**: Milestone ID, name, description, completion percentage (0–100), locked/unlocked boolean, order index.
- **SkillsGap**: User ID, skills the user has (sourced from `profiles.current_skills` JSON array), skills needed for goal role (array stored in `career_trajectories`). All skill values are keys from `libs/constants/skills.ts`.
- **LegacyTrajectory**: User ID, impact goal label, impact goal target (number), current impact count, list of legacy milestones, total value created, value created this month.
- **LegacyMilestone**: Milestone ID, name, completed boolean, completion date (nullable).
- **SessionStats**: User ID, total sessions, sessions this month, match quality average %.
- **DailyROI**: User ID, sessions completed today, total estimated value today.
- **ActivityFeedItem**: ID (UUID), user ID, event type (`session_completed` | `badge_earned` | `milestone_reached`), description (human-readable string), timestamp. Stored in a dedicated `activity_feed` table; one row written per event at event time.
- **UpcomingSession**: Session ID, expert name, expert avatar URL, topic, scheduled time.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All 6 user stories render without JS errors or blank screens for all three user types (Riser, Lifter, Dual) when seeded data is present.
- **SC-002**: Home Dashboard and Rise page achieve Lighthouse score ≥ 95 on Performance, Accessibility, and Best Practices on desktop viewport.
- **SC-003**: Home Dashboard LCP (Largest Contentful Paint) ≤ 2.5 seconds on a simulated 4G India connection.
- **SC-004**: Page weight (initial JS bundle) for Home Dashboard ≤ 500 KB per Constitution Principle IV.
- **SC-005**: All components pass WCAG 2.1 AA accessibility checks (contrast ratios, keyboard navigation, ARIA labels on interactive elements).
- **SC-006**: The "My Growth / My Impact" toggle and "Career Trajectory / Legacy Trajectory" toggle switch views without a full page reload (client-side state only).
- **SC-007**: Skill tags on the Rise page are rendered using only values from `libs/constants/skills.ts`; no inline hardcoded skill strings exist anywhere in the component tree (verifiable by static analysis / grep).
- **SC-008**: All visual tokens (colours, spacing, typography) on these pages use Tailwind CSS design tokens from `tailwind.config.ts` + `globals.css`; no hardcoded hex values or pixel sizes in component code (PR blocker if violated, per Constitution Principle VI).
- **SC-009**: Mobile layout for Home Dashboard renders correctly on 375px viewport: sidebar is hidden, quick stats section is rendered above the main content cards (always visible without interaction), no horizontal overflow.
- **SC-010**: Test coverage: ≥ 80% line coverage on backend data-fetching logic for `/home` and `/rise` endpoints; ≥ 70% line coverage on frontend non-UI logic (view-switching state, data transformation utilities).

---

## Assumptions

- Trajectory, milestone, skill gap, and stats data are delivered by a backend API endpoint (not computed client-side). The API returns seeded/static data in Sprint 3.
- The skills taxonomy at `libs/constants/skills.ts` is established and exported before this sprint begins. If not yet created, it must be created as a prerequisite task.
- The XP level system (level names, thresholds) is defined in `libs/constants` (or seeded in the DB) — specific level names and thresholds are not finalised in this spec and will be defined as part of the implementation plan.
- The "estimated session value" used in the ROI widget is a constant (₹1,500 per session) for Sprint 3 seeding purposes; dynamic pricing is out of scope.
- The "Join" button on the upcoming session card navigates to the session room URL but does not initiate video (100ms room creation is a separate sprint).
- The right sidebar is shown only on desktop (≥1024px breakpoint). On tablet (768–1023px) and mobile (<768px), the sidebar is hidden.
- Priority Actions (3 static cards) use hardcoded stub content in Sprint 3. The actual logic and Pulse AI integration come in Sprint 6.
- No real-time updates are required in Sprint 3 — dashboard data is fetched once on page load (no polling, no WebSockets).
- All monetary values displayed on the platform follow the constitution language guide: "value unlocked", "value created", never "earnings" or "price".
- The Dual user toggle state is managed in client-side component state (not persisted to the database in Sprint 3).
- The "Recent Activity" feed reads from a dedicated `activity_feed` table (columns: id, user_id, event_type, description, created_at). The backend writes one row per event at event time; Sprint 3 populates it via seed data. This table MUST be created as a foundational task if not already present.

---

## Clarifications

### Session 2026-04-17

- Q: When a user views the Home Dashboard on mobile and the sidebar is hidden, how are the quick stats (total sessions, match quality %, upcoming session) surfaced? → A: Stats section rendered above the main content cards on mobile (always visible, no tap required)
- Q: Where are a Riser's current skills stored, and how are they populated in Sprint 3? → A: Stored as a JSON array column (`current_skills`) in the existing `profiles` table — seeded directly
- Q: How is the activity feed populated — dedicated write-time table or derived at read time from existing tables? → A: Dedicated `activity_feed` table; backend writes one row per event at event time — seeded with rows in Sprint 3
