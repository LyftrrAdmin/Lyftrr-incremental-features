/**
 * Onboarding State — Zustand store contract
 *
 * The Zustand `persist` store is keyed by `onboarding_${userId}` in localStorage.
 * `skipHydration: true` is required to prevent SSR/client hydration mismatch in Next.js.
 *
 * Source of truth for types: libs/types/src/index.ts
 * This file documents the contract; the canonical implementation lives in libs/types.
 */

import { z } from 'zod';

// ─── Path Enum ──────────────────────────────────────────────────────────────

export const OnboardingPath = z.enum(['riser', 'lifter', 'dual']);
export type OnboardingPath = z.infer<typeof OnboardingPath>;

// ─── Per-step payload types ───────────────────────────────────────────────

/** Populated after step 1 (type selection) */
export interface TypeSelectionData {
  path: OnboardingPath;
}

/** Populated after step 2 (role + company) — shared across all three paths */
export interface RoleCompanyData {
  current_role: string;
  current_company: string;
}

/** Populated after step 3 (career goal) — Riser + Dual only */
export interface CareerGoalData {
  target_role: string;
  target_timeline: string;
}

/** Populated after step 4 (skills) — Riser + Dual only */
export interface SkillsData {
  current_skills: string[];      // from SKILLS_TAXONOMY constant
  skills_to_develop: string[];   // from SKILLS_TAXONOMY constant
}

/** Populated after step 5 (learning preferences) — Riser + Dual only */
export interface LearningPrefsData {
  session_style: 'structured' | 'conversational' | 'hands_on';
  frequency: 'once_a_week' | 'twice_a_week' | 'once_a_fortnight' | 'once_a_month';
}

/** Populated after Lifter step 3 / Dual step 6 (expertise areas) */
export interface ExpertiseData {
  expertise_areas: string[];  // industries + functions + mentoring skills
}

/** Populated after Lifter step 4 / Dual step 7 (experience + LinkedIn) */
export interface ExperienceData {
  years_experience: number;
  linkedin_url: string;  // validated: must match https://linkedin.com/in/*
}

/** Populated after Lifter step 5 / Dual step 8 (bio) */
export interface BioData {
  bio: string;  // 100–500 chars
}

/** Populated after Lifter step 6 (availability) — Lifter only; not collected for Dual */
export interface AvailabilityData {
  days_of_week: Array<'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'>;
  timezone: string;           // IANA format e.g. 'Asia/Kolkata'
  max_sessions_per_week: number;  // min 1, max 20
}

// ─── Full accumulated step data by path ──────────────────────────────────

export type RiserAccumulatedData =
  Partial<TypeSelectionData> &
  Partial<RoleCompanyData> &
  Partial<CareerGoalData> &
  Partial<SkillsData> &
  Partial<LearningPrefsData>;

export type LifterAccumulatedData =
  Partial<TypeSelectionData> &
  Partial<RoleCompanyData> &
  Partial<ExpertiseData> &
  Partial<ExperienceData> &
  Partial<BioData> &
  Partial<AvailabilityData>;

export type DualAccumulatedData =
  Partial<TypeSelectionData> &
  Partial<RoleCompanyData> &     // collected once (step 2)
  Partial<CareerGoalData> &      // Riser portion (step 3)
  Partial<SkillsData> &          // Riser portion (step 4)
  Partial<LearningPrefsData> &   // Riser portion (step 5)
  Partial<ExpertiseData> &       // Lifter portion (step 6)
  Partial<ExperienceData> &      // Lifter portion (step 7)
  Partial<BioData>;              // Lifter portion (step 8); no AvailabilityData for Dual

// ─── Zustand Store Interface ──────────────────────────────────────────────

export interface OnboardingStore {
  // State
  userId: string | null;
  step: number;                    // 0 = consent; 1 = type selection; 2+ = path steps
  path: OnboardingPath | null;
  consentGiven: boolean;
  data: RiserAccumulatedData | LifterAccumulatedData | DualAccumulatedData;

  // Derived
  totalSteps: () => number;  // 7 for Riser, 8 for Lifter, 9 for Dual (excludes consent step 0)

  // Actions
  initStore: (userId: string) => void;   // called after hydration; sets userId, triggers rehydration
  setPath: (path: OnboardingPath) => void;
  setConsentGiven: (value: boolean) => void;
  advanceStep: () => void;
  retreatStep: () => void;
  updateStepData: (data: Partial<RiserAccumulatedData | LifterAccumulatedData | DualAccumulatedData>) => void;
  clearStorage: () => void;             // called on onboarding completion; removes localStorage key
}

// ─── Step Component Props Contract ───────────────────────────────────────

/** Base props all step components receive */
export interface StepProps {
  /** Called when the step's RHF form is valid and the user clicks "Next"/"Continue" */
  onNext: (data: Record<string, unknown>) => void;
  /** Called when the user activates the "Back" button */
  onBack: () => void;
  /** Current step index (0-based) */
  step: number;
  /** Total steps for the current path (excluding consent step 0) */
  totalSteps: number;
}

/** Props for the consent step (step 0) — no back to a previous onboarding step */
export interface ConsentStepProps extends Omit<StepProps, 'onBack'> {
  /** Navigate to sign-in/sign-up (exits onboarding pre-consent) */
  onDecline: () => void;
}

/** Props for SummaryStep — receives the full accumulated data for display */
export interface SummaryStepProps extends StepProps {
  accumulatedData: RiserAccumulatedData | LifterAccumulatedData | DualAccumulatedData;
  path: OnboardingPath;
  onSubmit: () => Promise<void>;
  isSubmitting: boolean;
}

// ─── StepTransition Component Props ─────────────────────────────────────

export interface StepTransitionProps {
  children: React.ReactNode;
  /**
   * 1 = forward (new step slides in from right)
   * -1 = backward (new step slides in from left)
   */
  direction: 1 | -1;
}
