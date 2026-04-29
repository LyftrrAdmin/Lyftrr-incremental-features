'use client';

import type { ReactNode } from 'react';
import { useSyncExternalStore, useState } from 'react';
import { ProgressBar } from '@/components/onboarding/ProgressBar';
import { StepTransition } from '@/components/onboarding/StepTransition';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import type { OnboardingPath } from '@lyftrr/types';

const EMPTY_SNAPSHOT = { step: 0, path: undefined as OnboardingPath | undefined };
const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_SNAPSHOT_FN = () => EMPTY_SNAPSHOT;

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  const { store } = useHydrateOnboardingStore();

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

  const showProgress = snapshot.step > 0 && !!snapshot.path;

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {showProgress && (
        <header className="w-full px-6 pt-6">
          <ProgressBar step={snapshot.step} path={snapshot.path} />
        </header>
      )}
      <main className="flex-1 flex flex-col min-h-0">
        <StepTransition direction={navDirection}>
          {children}
        </StepTransition>
      </main>
    </div>
  );
}
