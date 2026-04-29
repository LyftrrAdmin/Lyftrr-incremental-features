'use client';

import type { ReactNode } from 'react';
import { useSyncExternalStore, useState } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useUser } from '@clerk/nextjs';
import { ProgressBar } from '@/components/onboarding/ProgressBar';
import { StepTransition } from '@/components/onboarding/StepTransition';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { Avatar } from '@/components/ui/Avatar';
import type { OnboardingPath } from '@lyftrr/types';

const EMPTY_SNAPSHOT = { step: 0, path: undefined as OnboardingPath | undefined };
const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_SNAPSHOT_FN = () => EMPTY_SNAPSHOT;

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  const { store } = useHydrateOnboardingStore();
  const { user } = useUser();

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
  const displayName = user?.firstName || user?.username || user?.emailAddresses?.[0]?.emailAddress || '';

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="w-full px-6 py-4 flex items-center justify-between border-b border-white/8">
        <span className="text-lg font-extrabold tracking-tight text-white">
          LYFTRR<sup className="text-[10px] align-super font-semibold">™</sup>
        </span>
        {user && (
          <div className="flex items-center gap-2.5">
            <Avatar
              name={displayName || 'User'}
              src={user.imageUrl}
              size="sm"
            />
            {displayName && (
              <span className="text-sm text-text-secondary hidden sm:block">{displayName}</span>
            )}
          </div>
        )}
      </header>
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
