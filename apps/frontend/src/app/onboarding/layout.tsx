'use client';

import type { ReactNode } from 'react';
import { useRef, useEffect, useSyncExternalStore } from 'react';
import { ProgressBar } from '@/components/onboarding/ProgressBar';
import { StepTransition } from '@/components/onboarding/StepTransition';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  const { store } = useHydrateOnboardingStore();

  const snapshot = useSyncExternalStore(
    store ? store.subscribe : () => () => {},
    store ? () => store.getState() : () => ({ step: 0, path: undefined }),
    () => ({ step: 0, path: undefined }),
  );

  const prevStepRef = useRef<number>(snapshot.step);
  const navDirectionRef = useRef<1 | -1>(1);

  useEffect(() => {
    if (snapshot.step !== prevStepRef.current) {
      navDirectionRef.current = snapshot.step > prevStepRef.current ? 1 : -1;
      prevStepRef.current = snapshot.step;
    }
  });

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="w-full px-6 pt-6">
        <ProgressBar step={snapshot.step} path={snapshot.path} />
      </header>
      <main className="flex-1 flex items-center justify-center px-6 py-8">
        <StepTransition direction={navDirectionRef.current}>
          {children}
        </StepTransition>
      </main>
    </div>
  );
}
