# Specification Quality Checklist: Onboarding Flows

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-04-17
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
      > Note: FR-018 references "the platform's centralised authentication layer" (not Clerk). FR-015 notes a planning decision on schema. No framework, library, or file path appears in any requirement.
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders where possible (compliance caveats noted)
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
      > Both markers resolved on 2026-04-17: (1) Consent withdrawal → Option A (immediate redirect to sign-in, no data retained); (2) FR-015 Dual path → 9 steps (1–9), consent is step 0, availability omitted.
- [x] Requirements are testable and unambiguous (modulo the 2 clarification items)
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined (3–4 scenarios per user story)
- [x] Edge cases are identified (7 edge cases including the 1 NEEDS CLARIFICATION)
- [x] Scope is clearly bounded (non-goals: admin verification UI, AI bio scoring, sign-in/sign-up UI, skills taxonomy changes)
- [x] Dependencies and assumptions identified (15 assumptions documented)

## Feature Readiness

- [x] All functional requirements (FR-001 to FR-021) have clear acceptance criteria
- [x] User scenarios cover all 8 user stories
- [x] Feature meets measurable outcomes defined in Success Criteria (SC-001 to SC-006)
- [x] No implementation details leak into specification

## Alignment with Source of Truth (2026-04-20)

- [x] Resume upload on Screen A (Riser current role step) — FR-013 updated
- [x] Career ambition free-text field (Riser aspiration step) — FR-013 updated
- [x] `skills_to_develop` removed from user onboarding input — AI-generated, not user-entered; FR-013 updated, Assumptions updated
- [x] Lifter Accomplishments step added (Screen D: key achievements, accomplishment tags, certifications) — FR-014 updated, US4 updated
- [x] Lifter Service Offerings multi-offering builder added — FR-014 updated, US4 updated, ServiceOffering entity added
- [x] "Both" role flow changed to sequential (Riser first → Lifter queued) — FR-015 rewritten, US5 rewritten

## Notes

- All original 2 clarifications (2026-04-17) resolved; 6 alignment fixes applied (2026-04-20)
- Auth event audit logging (US6/FR-017) is a cross-cutting compliance requirement rooted in SOC 2 — treated as P1
- ServiceOffering entity is NEW — requires new DB table; must support multiple rows per Lifter from day one
- `skills_to_develop` column on `profiles` must NOT be populated during onboarding; it is populated by the Sprint 6 AI trajectory engine
- "Both" sequential flow requires `onboarding_phase` tracking on User/OnboardingState to resume correctly
- All checklist items pass. Spec is ready for `/speckit-plan`.
