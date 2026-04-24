'use client';

import { useSyncExternalStore, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ConsentStep } from '@/components/onboarding/steps/ConsentStep';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';

const EMPTY_STATE = { consentGiven: false, path: undefined as undefined };
const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE_FN = () => EMPTY_STATE;

export default function OnboardingPage() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();

  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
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
