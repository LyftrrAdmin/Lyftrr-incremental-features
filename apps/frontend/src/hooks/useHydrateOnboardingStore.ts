'use client';

import { useEffect, useRef } from 'react';
// eslint-disable-next-line no-restricted-imports
import { useAuth } from '@clerk/nextjs';
import { createOnboardingStore } from '@/stores/onboarding.store';
import type { OnboardingStoreInstance } from '@/stores/onboarding.store';

const storeCache = new Map<string, OnboardingStoreInstance>();

export function getOnboardingStore(userId: string): OnboardingStoreInstance {
  if (!storeCache.has(userId)) {
    storeCache.set(userId, createOnboardingStore(userId));
  }
  return storeCache.get(userId)!;
}

interface HydratedOnboarding {
  store: OnboardingStoreInstance | null;
  userId: string | null | undefined;
}

export function useHydrateOnboardingStore(): HydratedOnboarding {
  const { userId } = useAuth();
  const hydratedRef = useRef<string | null>(null);

  const store = userId ? getOnboardingStore(userId) : null;

  useEffect(() => {
    if (store && userId && hydratedRef.current !== userId) {
      hydratedRef.current = userId;
      store.persist.rehydrate();
    }
  }, [store, userId]);

  return { store, userId };
}
