// The platform-wide min/max number of skills a profile may list. Shared so
// Riser onboarding (step-1 UI gate), post-onboarding profile editing, and the
// backend's skills-validation.service enforce the identical range.
export const PROFILE_SKILLS_MIN = 3;
export const PROFILE_SKILLS_MAX = 15;
