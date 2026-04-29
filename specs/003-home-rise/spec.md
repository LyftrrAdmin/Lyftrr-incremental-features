# Feature Specification: Home Dashboard and Rise (Trajectory) Page

**Feature Branch**: `spec-kit/v2`  
**Created**: 2026-04-17  
**Updated**: 2026-04-20 (alignment pass — source of truth: docs/user-stories-phase-1-revised.csv)
**Status**: Draft  
**Sprint**: 3

## Overview

Two core pages forming the heart of the user experience on the LYFTRR platform. The **Home Dashboard** is the landing page after login, providing a personalised snapshot of progress, upcoming activity, and contextual actions. The **Rise Page** visualises the user's career or impact trajectory as a milestone-based path. Both pages serve all three user types — Riser, Lifter, and Dual — with role-appropriate data panels and views. All trajectory and milestone data is statically seeded in Sprint 3; Gemini AI integration is deferred to Sprint 6.

**Alignment notes (2026-04-20)**:
- Riser Home (Screen I) adds: Trajectory Summary Widget, Skill Progress Snapshot, Weekly Actions (replaces Priority Actions), Community Feed (platform-wide, replaces personal activity feed in main content), Recommended Mentors (3–5 matched Lifter cards), tier-aware upgrade nudges; Value Unlocked card is cumulative (milestone-based), not daily-sessions × ₹1,500
- Lifter Home (Screen J) is completely redesigned: Skills in Demand, Value Created Overview, Pending Requests, Profile Strength; removes Lives Impacted / Legacy Score / return rate % from Home (those metrics belong on the Rise page)

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Riser Home Dashboard (Priority: P1)

A Riser logs in and sees their personalised dashboard (Screen I): a trajectory summary widget, a skill progress snapshot, a cumulative Value Unlocked card, Weekly Actions (3 personalised next-step suggestions), a Community Feed, Recommended Mentors, a streak widget, and a right sidebar with upcoming session and quick stats.

**Why this priority**: The Home Dashboard is the first screen users see after login. Without it, the platform has no coherent entry point. The Riser view is the primary user type in Sprint 3.

**Independent Test**: Seed a Riser with profile, XP, streak, trajectory data, and one upcoming session, navigate to `/home`, and verify all widgets render with correct seeded data — including Skill Progress Snapshot, Recommended Mentors, Community Feed, and Trajectory Summary Widget.

**Acceptance Scenarios**:

1. **Given** a Riser with 450 XP (level "Explorer", threshold 500), **When** they visit `/home`, **Then** the Progress Card shows "Explorer", the XP bar shows 450/500, and the streak count is displayed with a flame icon.
2. **Given** a Riser who has completed 2 milestones worth a combined ₹3,00,000 in career value uplift, **When** they view the Value Unlocked card, **Then** it displays "Career value unlocked: ₹3,00,000" based on cumulative milestone completion — not daily session count.
3. **Given** a Riser with an upcoming session in 2 hours, **When** they view the right sidebar, **Then** the upcoming session card shows the expert's name, avatar, topic, time, and a "Join" button.
4. **Given** a Riser with no upcoming sessions, **When** they view the sidebar, **Then** the upcoming session card shows a friendly empty state (not absent widget).
5. **Given** a Riser viewing the dashboard, **When** the Weekly Actions section renders, **Then** exactly 3 action suggestion cards are displayed (seeded in Sprint 3; AI-generated in Sprint 6).
6. **Given** a Riser with seeded skill progress data, **When** the Skill Progress Snapshot renders, **Then** 2–3 skills are shown with visual progress level indicators (e.g., "Python — Intermediate").
7. **Given** a Riser, **When** the Recommended Mentors section renders, **Then** 3–5 Lifter cards are shown with name, avatar, expertise areas, and match score % (seeded in Sprint 3; driven by matching algorithm in Sprint 4).
8. **Given** a Riser, **When** the Community Feed section renders, **Then** recent platform-wide activity items are shown (e.g., "Priya completed a session with Arjun") — not only the current user's personal events.
9. **Given** a Riser, **When** the Trajectory Summary Widget renders, **Then** it shows the current trajectory stage name, next milestone title, and overall progress % (e.g., "Stage 2: Senior Engineer — 40% complete").

---

### User Story 2 — Lifter Home Dashboard (Priority: P2)

A Lifter logs in and sees their management-focused dashboard (Screen J): a Skills in Demand section, a Value Created Overview, a Pending Requests section, a Profile Strength indicator, and tier-aware upgrade nudges. The dashboard enables Lifters to respond to Risers, track their impact value, and improve their profile.

**Why this priority**: Lifters are a core user type. Their dashboard must surface operational information (pending requests, demand signals) to help them manage their Lyftrr presence actively.

**Independent Test**: Seed a Lifter with profile, service offerings, and 2 pending session requests, navigate to `/home`, and verify the Lifter-specific widgets render — Skills in Demand, Value Created Overview, Pending Requests with Accept/Decline, and Profile Strength score.

**Acceptance Scenarios**:

1. **Given** a Lifter who has completed 34 sessions worth ₹85,000 total, **When** they visit `/home`, **Then** the Value Created Overview shows "₹85,000 total value created" and this month's figure separately.
2. **Given** a Lifter, **When** they view the Skills in Demand section, **Then** 3–5 trending skill tags relevant to their expertise areas are shown (seeded in Sprint 3).
3. **Given** a Lifter with 2 pending session requests from Risers, **When** they view the Pending Requests section, **Then** both requests are shown with requester name, avatar, requested topic, scheduled time, and Accept / Decline action buttons per request.
4. **Given** a Lifter with an incomplete profile (no bio added), **When** they view the Profile Strength indicator, **Then** a visual score (e.g., 65/100) is shown alongside 2 actionable tips (e.g., "Add a bio to improve discovery").
5. **Given** a Lifter on the Discover tier, **When** they view the Home Dashboard, **Then** locked feature cards display upgrade nudge CTAs; unlocked cards render normally.
6. **Given** a Lifter, **When** they view the Home Dashboard, **Then** no XP progress bar, career goal widget, or Riser-specific skills gap widget is visible.

---

### User Story 3 — Dual User Home Dashboard (Priority: P3)

A Dual user sees both the Riser and Lifter panels on the same dashboard, with a toggle labelled "My Growth / My Impact" to switch between the two views. By default, the Growth view is shown first.

**Why this priority**: Dual users are the most advanced persona and the dashboard must accommodate both their growth and impact identities. The toggle mechanism is also needed for the Rise page.

**Independent Test**: Can be tested by seeding a Dual user and navigating to `/home`, toggling between views, and verifying each view renders the correct widgets.

**Acceptance Scenarios**:

1. **Given** a Dual user, **When** they visit `/home`, **Then** a "My Growth / My Impact" toggle is visible and the Growth view is active by default.
2. **Given** a Dual user on the Growth view, **When** they click "My Impact", **Then** the dashboard switches to the Lifter view (Skills in Demand, Value Created Overview, Pending Requests, Profile Strength).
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
- What happens when a Lifter has never given a session? → Value Created Overview shows ₹0, Pending Requests shows empty state, Profile Strength still renders with tips.
- What happens when a Dual user has no sessions in either role? → Both views render empty states without errors.
- What if a user has no upcoming sessions? → The upcoming session card in the sidebar shows a friendly empty state, not absent widget.
- What if skills taxonomy data is unavailable from `libs/constants/skills.ts`? → Skills gap section shows a loading/empty state; page does not crash.
- What happens on mobile for the right sidebar (300px desktop-only)? → Sidebar is hidden on mobile (< 1024px); quick stats are rendered as a dedicated stats section above the main content cards, always visible without any tap or toggle.
- What if the trajectory data for a Riser has no milestones seeded (i.e., a `career_trajectories` row exists but `trajectory_milestones` is empty)? → Rise page renders a "Your trajectory is being generated" placeholder; no JS errors from empty array iteration. This is distinct from TRAJECTORY_NOT_FOUND (HTTP 404), which occurs when no `career_trajectories` row exists at all.
- What if Recommended Mentors seeded data is empty? → Section shows "No recommended mentors yet" empty state; page does not error.
- What if a Lifter has no pending session requests? → Pending Requests section shows empty state with "No pending requests" message.

---

## Requirements *(mandatory)*

### Functional Requirements

**Home Dashboard — Shared**

- **FR-001**: System MUST display a Progress Card on the Home Dashboard containing: personalised greeting (user's first name), current level name, XP progress bar (current XP / next threshold), and streak count with flame icon. The greeting format MUST be: "Hello, {firstName}!" where {firstName} is the user's first name from their profile.
- **FR-002**: System MUST display a "Weekly Actions" section with exactly 3 action suggestion cards. In Sprint 3, content is statically seeded. In Sprint 6, content is replaced by AI-generated personalised suggestions refreshed weekly (Pulse AI). The section name is "Weekly Actions" — not "Priority Actions".
- **FR-003**: System MUST display a right sidebar (desktop only, 300px) containing: quick stats panel, upcoming session card (if any), and Community Feed (last 5 platform-wide events).
- **FR-004**: The Community Feed MUST show the last 5 platform-wide activity events from the `activity_feed` table, ordered by timestamp descending. Supported event types: `session_completed`, `badge_earned`, `milestone_reached`. Each item shows the actor's name, event type, and timestamp. In Sprint 3 it is populated via seed data. **This is a platform-wide Community Feed — not the authenticated user's personal activity log.**
- **FR-005**: The upcoming session card MUST show: expert name, expert avatar, session topic, scheduled time, and a "Join" button. If no upcoming session exists, an empty state message is shown.
- **FR-006**: The right sidebar MUST be hidden on mobile viewports (< 1024px). On mobile, the quick stats (total sessions, match quality %, upcoming session card) MUST be rendered as a stats section injected above the main content cards — always visible, requiring no tap or toggle.

**Home Dashboard — Riser View**

- **FR-007**: The Riser dashboard MUST display a "Value Unlocked" card showing the cumulative career value unlocked in INR based on milestones completed to date (e.g., "Career value unlocked: ₹3,00,000"). Value is seeded per trajectory milestone in Sprint 3. This is NOT a daily sessions × ₹1,500 calculation.
- **FR-008**: The Riser dashboard MUST display a Streak widget showing: current streak in days, longest streak, and last active date.
- **FR-009**: The quick stats panel for Risers MUST show: Total sessions attended, Sessions this month, Match quality average %.
- **FR-010**: The Riser dashboard MUST display a Trajectory Summary Widget showing: current trajectory stage name, next milestone title, and overall completion % (e.g., "Stage 2: Senior Engineer — 40% complete"). Tapping the widget navigates to `/rise`.
- **FR-011**: The Riser dashboard MUST display a Skill Progress Snapshot card showing 2–3 skills currently in progress with a visual level indicator per skill (beginner / intermediate / advanced). Skill keys MUST resolve to display names via `libs/constants/skills.ts`. Seeded in Sprint 3.
- **FR-012**: The Riser dashboard MUST display a Recommended Mentors section showing 3–5 Lifter cards matched to the Riser's trajectory and skills. Each card MUST show: Lifter name, avatar, primary expertise areas (max 3), and match score %. Tapping a card navigates to the Lifter's profile page (`/connect/{lifterId}`). In Sprint 3, results are seeded; in Sprint 4, driven by the matching algorithm.

**Home Dashboard — Lifter View**

- **FR-013**: The Lifter dashboard MUST display a "Skills in Demand" section showing 3–5 trending skill tags relevant to the Lifter's expertise areas (derived from platform-wide Riser demand signals). Seeded in Sprint 3.
- **FR-014**: The Lifter dashboard MUST display a "Value Created Overview" card showing: total value created (all time) and value created this month, both in INR. Language MUST follow the constitution guide: "value created", not "earnings".
- **FR-015**: The Lifter dashboard MUST display a "Pending Requests" section listing all open session booking requests from Risers. Each item MUST show: Riser name, Riser avatar, requested topic, requested scheduled time, and Accept / Decline action buttons. If no pending requests exist, an empty state is shown. In Sprint 3, requests are seeded; Accept/Decline API functionality is Sprint 5.
- **FR-016**: The Lifter dashboard MUST display a "Profile Strength" indicator showing: a completeness score (0–100) and 2–3 actionable tips for fields that are incomplete or missing. Score is computed server-side from profile field completeness (bio, expertise areas, service offerings, LinkedIn URL). No separate DB table required — computed at serve time.

**Home Dashboard — Dual View**

- **FR-017**: The Dual dashboard MUST display a "My Growth / My Impact" toggle that switches the main content between the Riser view and the Lifter view. The Growth view MUST be shown by default.
- **FR-018**: When a Dual user toggles views, the sidebar stats MUST update to reflect the active view (Riser stats or Lifter stats).

**Home Dashboard — Tier-Aware Behaviour**

- **FR-019**: All Home Dashboard cards for features gated to a higher plan tier MUST display an upgrade nudge CTA in place of content (e.g., "Upgrade to Rise to unlock Weekly Mentor Recommendations"). Tier is read from `users.plan`. Gating rules align with Sprint 6 tier definitions; in Sprint 3, all seeded users are Discover tier by default unless explicitly overridden.

**Rise Page — Riser View**

- **FR-020**: The Rise page for Risers MUST display a visual career trajectory timeline from current role to goal role.
- **FR-021**: The timeline MUST contain 4–6 milestone cards. Each card MUST show: milestone name, description, completion percentage, and locked/unlocked state.
- **FR-022**: The Rise page MUST show a progress summary: "X of Y milestones completed" and estimated time to goal.
- **FR-023**: The Rise page MUST show an ROI display: "Projected value of reaching [goal role]: ₹X LPA uplift" (seeded data in Sprint 3).
- **FR-024**: The Rise page MUST show a skills gap analysis section with skills displayed as tags: "have" tags (skills from `profiles.current_skills`) and "need" tags (skills required for the goal role, stored in `career_trajectories`). All skill keys MUST resolve to display names via `libs/constants/skills.ts`; skill names MUST NOT be hardcoded inline in any component.

**Rise Page — Lifter View**

- **FR-025**: The Rise page for Lifters MUST display a Legacy Trajectory view showing: impact goal label (e.g., "Help 100 Risers"), current progress (e.g., "47 of 100 Risers helped"), and a visual progress indicator.
- **FR-026**: The Lifter Rise page MUST display legacy milestone cards with milestone name and completion state. Seeded milestones: "First 10 sessions", "First Riser promoted", "50 sessions".
- **FR-027**: The Lifter Rise page MUST display: total value created (all time) and value created this month.

**Rise Page — Dual View**

- **FR-028**: The Rise page for Dual users MUST display a "Career Trajectory / Legacy Trajectory" toggle. Career Trajectory is shown by default.
- **FR-029**: Toggle state on the Rise page MUST persist within the user's session (not required to persist across sessions in Sprint 3).

**Data & Seeding**

- **FR-030**: All trajectory, milestone, stats, recommended mentors, skill progress, and community feed data for Sprint 3 MUST be statically seeded via seed scripts or fixtures — no live AI computation. The data MUST be realistic and consistent with the schema.
- **FR-031**: Skills taxonomy used throughout the Rise page skills gap analysis and Skill Progress Snapshot MUST reference the named export from `libs/constants/skills.ts` — not hardcoded arrays or objects in components.

### Key Entities

- **UserProfile**: User's first name, user type (riser/lifter/dual), current role, goal role, current XP, current level, streak count, longest streak, last active date, current_skills (JSON array of skill keys from `libs/constants/skills.ts`), `plan` (users.plan FK — for tier gating).
- **XPLevel**: Level name, XP threshold for the level, XP threshold for the next level.
- **CareerTrajectory**: User ID, current role, goal role, estimated time to goal, projected LPA uplift, list of milestones.
- **TrajectoryMilestone**: Milestone ID, name, description, completion percentage (0–100), locked/unlocked boolean, order index, career value in INR.
- **SkillsGap**: User ID, skills the user has (sourced from `profiles.current_skills` JSON array), skills needed for goal role (array stored in `career_trajectories`). All skill values are keys from `libs/constants/skills.ts`.
- **SkillProgressItem** (NEW): Skill key, progress level enum (`beginner | intermediate | advanced`), visual level indicator. Seeded per user; Skill key resolves via `SKILLS[key].label`.
- **TrajectorySummary** (NEW): Current trajectory stage name, next milestone title, overall completion % — derived from `career_trajectories` + `trajectory_milestones` at serve time.
- **RecommendedMentor** (NEW): Lifter user ID, name, avatar URL, top 3 expertise area keys (resolved via skills constants), match score % (seeded in Sprint 3; algorithm-driven in Sprint 4).
- **CommunityFeedItem** (NEW): ID (UUID), actor user ID, actor name, actor avatar URL, event type (`session_completed` | `badge_earned` | `milestone_reached`), description (human-readable string), timestamp. Platform-wide (not user-scoped). Stored in `activity_feed` table.
- **WeeklyActionCard** (NEW): ID, action title, action description, CTA label, CTA route. Seeded as 3 rows per user in Sprint 3; AI-generated in Sprint 6.
- **LegacyTrajectory**: User ID, impact goal label, impact goal target (number), current impact count, list of legacy milestones, total value created, value created this month.
- **LegacyMilestone**: Milestone ID, name, completed boolean, completion date (nullable).
- **SessionStats**: User ID, total sessions, sessions this month, match quality average %.
- **UpcomingSession**: Session ID, expert name, expert avatar URL, topic, scheduled time.
- **SkillInDemand** (NEW): Skill key, demand level indicator. Derived from platform demand signals; seeded for Sprint 3. Scoped to Lifter's expertise areas.
- **ValueCreatedOverview** (NEW): Total value created (all time, INR), value created this month (INR). Computed from sessions completed by the Lifter.
- **PendingSessionRequest** (NEW): Request ID, Riser name, Riser avatar URL, requested topic, requested scheduled time. From `sessions` table with `status = 'pending'`; seeded in Sprint 3.
- **ProfileStrengthData** (NEW): Completeness score (0–100), tips array (2–3 actionable strings). Computed at serve time from profiles field completeness — no separate DB table.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All 6 user stories render without JS errors or blank screens for all three user types (Riser, Lifter, Dual) when seeded data is present.
- **SC-002**: Home Dashboard and Rise page achieve Lighthouse score ≥ 95 on Performance, Accessibility, and Best Practices on desktop viewport.
- **SC-003**: Home Dashboard LCP (Largest Contentful Paint) ≤ 2.5 seconds on a simulated 4G India connection.
- **SC-004**: Page weight (initial JS bundle) for Home Dashboard ≤ 500 KB per Constitution Principle IV.
- **SC-005**: All components pass WCAG 2.1 AA accessibility checks (contrast ratios, keyboard navigation, ARIA labels on interactive elements).
- **SC-006**: The "My Growth / My Impact" toggle and "Career Trajectory / Legacy Trajectory" toggle switch views without a full page reload (client-side state only).
- **SC-007**: Skill tags on the Rise page and Skill Progress Snapshot are rendered using only values from `libs/constants/skills.ts`; no inline hardcoded skill strings exist anywhere in the component tree (verifiable by static analysis / grep).
- **SC-008**: All visual tokens (colours, spacing, typography) on these pages use Tailwind CSS design tokens from `tailwind.config.ts` + `globals.css`; no hardcoded hex values or pixel sizes in component code (PR blocker if violated, per Constitution Principle VI).
- **SC-009**: Mobile layout for Home Dashboard renders correctly on 375px viewport: sidebar is hidden, quick stats section is rendered above the main content cards (always visible without interaction), no horizontal overflow.
- **SC-010**: Test coverage: ≥ 80% line coverage on backend data-fetching logic for `/home` and `/rise` endpoints; ≥ 70% line coverage on frontend non-UI logic (view-switching state, data transformation utilities).

---

## Assumptions

- Trajectory, milestone, skill gap, and stats data are delivered by a backend API endpoint (not computed client-side). The API returns seeded/static data in Sprint 3.
- The skills taxonomy at `libs/constants/skills.ts` is established and exported before this sprint begins. If not yet created, it must be created as a prerequisite task.
- The XP level system (level names, thresholds) is defined in `libs/constants` (or seeded in the DB) — specific level names and thresholds are not finalised in this spec and will be defined as part of the implementation plan.
- The "Join" button on the upcoming session card navigates to the session room URL but does not initiate video (100ms room creation is a separate sprint).
- The right sidebar is shown only on desktop (≥1024px breakpoint). On tablet (768–1023px) and mobile (<768px), the sidebar is hidden.
- Weekly Actions (3 suggestion cards) are statically seeded in Sprint 3 per user. The Pulse AI integration that generates personalised weekly suggestions is deferred to Sprint 6.
- No real-time updates are required in Sprint 3 — dashboard data is fetched once on page load (no polling, no WebSockets).
- All monetary values displayed on the platform follow the constitution language guide: "value unlocked", "value created", never "earnings" or "price".
- The Dual user toggle state is managed in client-side component state (not persisted to the database in Sprint 3).
- The Community Feed shows platform-wide activity (not personal-only events). In Sprint 3, community feed rows are seeded for all three test users. The `activity_feed` table continues to support both personal and community events; the Home Dashboard query fetches the most recent 5 rows across all users visible to the authenticated user.
- Recommended Mentors (3–5 Lifter cards) are seeded in Sprint 3 per Riser user. The matching algorithm that generates real recommendations is built in Sprint 4. The seeded mentor cards must use realistic profiles and expertise tags.
- Skill Progress Snapshot (2–3 skills with level indicators) is seeded per Riser user in Sprint 3. Actual skill progress tracking is part of Sprint 6 gamification.
- Value Unlocked card is cumulative and milestone-based (total career value from completed milestones), not a daily sessions × ₹1,500 calculation. The ₹1,500 session value constant (`SESSION_VALUE_INR`) is still used for the ROI display on the Rise page but not on the Home Dashboard.
- The Lifter Home Dashboard (Screen J) replaces the previous Lives Impacted / Legacy Score / return rate % framing on the Home page. Those impact metrics remain on the Lifter's Rise page (US5, FR-025 to FR-027).
- Pending Requests section on Lifter Home displays `sessions` rows with `status = 'pending'`; Accept/Decline actions are UI-stubbed in Sprint 3 and wired to the sessions API in Sprint 5.
- Profile Strength computation: score = (non-null profile fields / total assessed fields) × 100, capped to 100. Fields assessed: bio, linkedin_url, expertise_areas (non-empty), service_offerings (≥1 row), avatar_url. Tips are templated strings per missing field, not AI-generated.
- Skills in Demand for Lifter Home: derived from platform demand signals (aggregated `target_role` + `current_skills` data from Riser profiles). Seeded as a static list in Sprint 3; algorithm-driven in Sprint 4.
- Tier-aware upgrade nudges: Discover-tier users see nudge CTAs on locked feature cards. All seeded Sprint 3 test users default to Discover tier unless overridden in seed data. Actual tier enforcement is enforced via `users.plan` FK (Sprint 6 plans table).

---

## Clarifications

### Session 2026-04-23 (v2 reconciliation — Track D)

- Q: Is "Recommended Mentors" still a widget on the Riser Home Dashboard (v2 CSV row 24)? → A: Yes — v2 CSV row 24 (Riser Home Dashboard, Screen I) explicitly lists "Recommended Mentors section: 3–5 matched Lifter cards". Already covered by FR-012. No spec change required.
- Q: Is "Profile Strength" still a widget on the Lifter Home Dashboard (v2 CSV row 25)? → A: Yes — v2 CSV row 25 (Lifter Home Dashboard, Screen J) explicitly lists "Profile Strength indicator: a visual score with 2–3 actionable tips". Already covered by FR-016. No spec change required.
- Q: Where is the `BecomeLifterPrompt` component wired into the Riser Home Dashboard? → A: The component is built in spec 002 (T107). Wiring into the Riser Home Dashboard is owned by this spec (spec 003). The BecomeLifterPrompt renders conditionally for Risers who have `onboardingComplete = true` and `user_type = 'riser'`. It is placed below the Recommended Mentors section on Screen I. See spec 002 FR-022 and tasks.md T107 for the component implementation.

### Session 2026-04-20 (Alignment fixes — source of truth: docs/user-stories-phase-1-revised.csv)

- Q: Does the Riser Home Dashboard match Screen I in the CSV? → A: Yes. Screen I adds Trajectory Summary Widget, Skill Progress Snapshot, Recommended Mentors, and Community Feed (platform-wide). "Priority Actions" is renamed to "Weekly Actions". "Value unlocked today" (daily sessions × ₹1,500) is replaced by "Value Unlocked" (cumulative milestone-based). All 9 acceptance scenarios above reflect Screen I.
- Q: Does the Lifter Home Dashboard match Screen J in the CSV? → A: Yes. Screen J completely replaces the original Lifter Home. Lives Impacted, Legacy Score, and return rate % are removed from the Home Dashboard (they remain on the Rise page). Screen J adds: Skills in Demand, Value Created Overview, Pending Requests with Accept/Decline (seeded in Sprint 3; API in Sprint 5), Profile Strength indicator.
- Q: Are Lives Impacted and Legacy Score removed entirely? → A: No — they move to the Rise page (US5, FR-025 to FR-027). They are removed from the Home Dashboard only.
- Q: Should the "earnings" language in the CSV Lifter Home description be used? → A: No. Per the constitution language guide (Assumption: "never earnings or price"), the Lifter Home displays "Value Created Overview" not "Earnings Overview".

### Session 2026-04-17

- Q: When a user views the Home Dashboard on mobile and the sidebar is hidden, how are the quick stats (total sessions, match quality %, upcoming session) surfaced? → A: Stats section rendered above the main content cards on mobile (always visible, no tap required)
- Q: Where are a Riser's current skills stored, and how are they populated in Sprint 3? → A: Stored as a JSON array column (`current_skills`) in the existing `profiles` table — seeded directly
- Q: How is the activity feed populated — dedicated write-time table or derived at read time from existing tables? → A: Dedicated `activity_feed` table; backend writes one row per event at event time — seeded with rows in Sprint 3
