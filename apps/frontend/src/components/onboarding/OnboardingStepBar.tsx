// 5-segment progress bar matching the Figma Lifter onboarding flow: Get Started
// (/auth/register, always segment 1 — see that page's own static bar) → Background
// → Define Expertise → Add Offering → Verification. Fill is cumulative: every
// segment up to and including `currentStep` is filled, matching every Figma
// screen (e.g. "Verification in Progress" shows all 5 segments filled).
const TOTAL_STEPS = 5;

export function OnboardingStepBar({ currentStep }: { currentStep: 2 | 3 | 4 | 5 }) {
  return (
    <div className="flex gap-2 mt-4 mb-4 2xl:mt-6 2xl:mb-7" aria-label={`Step ${currentStep} of ${TOTAL_STEPS}`}>
      {Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1).map((step) => (
        <div
          key={step}
          className={`flex-1 h-1 rounded-[100px] ${step <= currentStep ? 'brand-gradient-bg' : 'bg-auth-progress-off'}`}
        />
      ))}
    </div>
  );
}
