import type { ReactNode } from 'react';
import { TwoPanelShell } from '@/components/auth/TwoPanelShell';

// Same two-panel shell as /auth and Lifter onboarding (see TwoPanelShell) —
// previously duplicated inline, byte-for-byte, across step-1/step-2/review.
// Riser onboarding renders as a full-screen overlay, since it can be entered
// mid-app rather than only from a fresh page load.
export default function RiserOnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <TwoPanelShell variant="overlay" cardRowMinH0 rightCardOverflow="hidden">
      {children}
    </TwoPanelShell>
  );
}
