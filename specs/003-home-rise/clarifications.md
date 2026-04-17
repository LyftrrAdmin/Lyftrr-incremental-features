# Clarifications — Home Dashboard and Rise (Trajectory) Page

**Feature**: `specs/003-home-rise`  
**Session**: 2026-04-17  
**Sprint**: 3

## Q&A Log

### Q1 — Mobile sidebar alternative layout

**Question**: When a user views the Home Dashboard on mobile and the sidebar is hidden, how are the quick stats (total sessions, match quality %, upcoming session) surfaced?

**Options presented**:
- A: Stats section rendered above the main content cards on mobile (always visible, no tap required) ✅ **Selected**
- B: Collapsible accordion section at the top — tapped to expand/collapse
- C: Stats accessible only via a separate "Stats" tab in a mobile bottom navigation tab
- D: Mini stats strip (3 key numbers inline) pinned below the greeting card

**Answer**: A — Stats section rendered above the main content cards on mobile (always visible, no tap required)

**Spec sections updated**: FR-006, SC-009, Edge Cases

---

### Q2 — User's current skills storage

**Question**: Where are a Riser's current skills stored, and how are they populated in Sprint 3?

**Options presented**:
- A: Stored as a JSON array column (`current_skills`) in the existing `profiles` table — seeded directly ✅ **Selected**
- B: Dedicated `user_skills` join table (user_id, skill_key) — normalized, seeded with rows
- C: Embedded inside `career_trajectories` table alongside the trajectory — no separate storage

**Answer**: A — `profiles.current_skills` JSON array column, seeded directly

**Spec sections updated**: Key Entities (UserProfile, SkillsGap), FR-018

---

### Q3 — Activity feed write mechanism

**Question**: How is the activity feed populated — dedicated write-time table or derived at read time from existing tables?

**Options presented**:
- A: Dedicated `activity_feed` table; backend writes one row per event at event time — seeded with rows in Sprint 3 ✅ **Selected**
- B: Derived on read: a UNION query across `sessions`, `badges`, `milestones` tables — no new table required
- C: Reuse the existing `audit_logs` table, filtering by relevant action types

**Answer**: A — Dedicated `activity_feed` table (id, user_id, event_type, description, created_at); one row per event written at event time; Sprint 3 uses seed data

**Spec sections updated**: FR-004, Key Entities (ActivityFeedItem), Assumptions

---

## Impact Summary

| Decision | Impacts |
|----------|---------|
| Mobile stats above content (Q1) | Component layout, FR-006 acceptance test, SC-009 verification |
| `profiles.current_skills` JSON array (Q2) | DB schema (`profiles` table migration), seed script, FR-018 test |
| Dedicated `activity_feed` table (Q3) | New DB table required (foundational task), seed script, FR-004 test |
