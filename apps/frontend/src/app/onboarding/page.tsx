'use client';

import { useSyncExternalStore, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ConsentStep } from '@/components/onboarding/steps/ConsentStep';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';

export default function OnboardingPage() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();

  const state = useSyncExternalStore(
    store ? store.subscribe : () => () => {},
    store ? () => store.getState() : () => ({ consentGiven: false, path: undefined }),
    () => ({ consentGiven: false, path: undefined }),
  );

  useEffect(() => {
    if (state.consentGiven && !state.path) {
      router.push('/onboarding/1');
    }
  }, [state.consentGiven, state.path, router]);

  if (!store || !userId) return null;

  if (!state.consentGiven) {
    return (
      <ConsentStep
        userId={userId}
        onComplete={() => {
          store.setConsentGiven(true);
        }}
      />
    );
  }

  return null;
}
