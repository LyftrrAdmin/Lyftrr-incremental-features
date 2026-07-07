'use client';

import type { ReactNode } from 'react';
import { useSyncExternalStore, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ProgressBar } from '@/components/onboarding/ProgressBar';
import { StepTransition } from '@/components/onboarding/StepTransition';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { AppTopBar } from '@/components/ui/AppTopBar';
import type { OnboardingPath } from '@lyftrr/types';

const EMPTY_SNAPSHOT = { step: 0, path: undefined as OnboardingPath | undefined };
const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_SNAPSHOT_FN = () => EMPTY_SNAPSHOT;

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  const { store } = useHydrateOnboardingStore();
  const pathname = usePathname();

  const snapshot = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_SNAPSHOT_FN,
    EMPTY_SNAPSHOT_FN,
  );

  const [prevStep, setPrevStep] = useState<number>(snapshot.step);
  const [navDirection, setNavDirection] = useState<1 | -1>(1);

  if (snapshot.step !== prevStep) {
    setNavDirection(snapshot.step > prevStep ? 1 : -1);
    setPrevStep(snapshot.step);
  }

  // The Lifter onboarding wizard (/onboarding/lifter/*) has its own full-bleed
  // two-panel shell (see onboarding/lifter/layout.tsx) matching the Figma design
  // exactly — no shared topbar/progress-bar chrome. Everything else under
  // /onboarding (role selection, Riser wizard, verification-pending) keeps this
  // shell unchanged.
  if (pathname?.startsWith('/onboarding/lifter')) {
    return <>{children}</>;
  }

  const showProgress = snapshot.step > 0 && !!snapshot.path;

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <AppTopBar hideNav />
      {showProgress && (
        <div className="w-full px-6 pt-4">
          <ProgressBar step={snapshot.step} path={snapshot.path} />
        </div>
      )}
      <main className="flex-1 flex flex-col min-h-0">
        <StepTransition direction={navDirection}>
          {children}
        </StepTransition>
      </main>
    </div>
  );
}
