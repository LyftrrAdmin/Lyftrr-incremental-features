import type { ReactNode } from 'react';
import { TwoPanelShell } from '@/components/auth/TwoPanelShell';

// Same two-panel shell as /auth (see TwoPanelShell) — the Lifter onboarding
// wizard picks up visually right where /auth/register left off (Figma: one
// continuous 5-step flow, same brand panel, same card style).
export default function LifterOnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <TwoPanelShell rightCardOverflow="auto">
      {children}
    </TwoPanelShell>
  );
}
