import { redirect } from 'next/navigation';

// Consent is now inline on step 1 — redirect straight there.
export default function OnboardingPage() {
  redirect('/onboarding/1');
}
