import { createStore } from 'zustand/vanilla';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { OnboardingPath, RiserStepData, LifterStepData } from '@lyftrr/types';

interface OnboardingStoreState {
  userId: string;
  step: number;
  path: OnboardingPath | undefined;
  consentGiven: boolean;
  riserData: Partial<RiserStepData>;
  lifterData: Partial<LifterStepData>;
}

interface OnboardingStoreActions {
  advanceStep: () => void;
  retreatStep: () => void;
  setPath: (path: OnboardingPath) => void;
  setConsentGiven: (value: boolean) => void;
  updateRiserData: (data: Partial<RiserStepData>) => void;
  updateLifterData: (data: Partial<LifterStepData>) => void;
  transitionToBothLifterPhase: () => void;
  clearStorage: () => void;
}

type OnboardingStore = OnboardingStoreState & OnboardingStoreActions;

export function createOnboardingStore(userId: string) {
  const storageKey = `onboarding_${userId}`;

  const store = createStore<OnboardingStore>()(
    persist(
      (set, get) => ({
        userId,
        step: 0,
        path: undefined,
        consentGiven: false,
        riserData: {},
        lifterData: {},

        advanceStep: () => set((s) => ({ step: s.step + 1 })),
        retreatStep: () => set((s) => ({ step: Math.max(0, s.step - 1) })),
        setPath: (path) => set({ path }),
        setConsentGiven: (value) => set({ consentGiven: value }),
        updateRiserData: (data) =>
          set((s) => ({ riserData: { ...s.riserData, ...data } })),
        updateLifterData: (data) =>
          set((s) => ({ lifterData: { ...s.lifterData, ...data } })),
        transitionToBothLifterPhase: () =>
          set((s) => ({
            path: 'both_lifter_phase',
            step: 1,
            lifterData: {
              ...s.lifterData,
              current_role: s.riserData?.current_role,
              current_company: s.riserData?.current_company,
            },
          })),
        clearStorage: () => {
          // Reset in-memory state (persist will re-write to storage)
          set({ step: 0, path: undefined, consentGiven: false, riserData: {}, lifterData: {} });
          // Remove from storage AFTER persist has had a chance to write,
          // ensuring no stale onboarding data survives session completion
          if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(storageKey);
          }
        },
      }),
      {
        name: storageKey,
        storage: createJSONStorage(() => localStorage),
        skipHydration: true,
      }
    )
  );

  // Expose convenient top-level action proxies
  return {
    getState: store.getState,
    setState: store.setState,
    subscribe: store.subscribe,
    persist: store.persist,
    advanceStep: () => store.getState().advanceStep(),
    retreatStep: () => store.getState().retreatStep(),
    setPath: (p: OnboardingPath) => store.getState().setPath(p),
    setConsentGiven: (v: boolean) => store.getState().setConsentGiven(v),
    updateRiserData: (d: Partial<RiserStepData>) => store.getState().updateRiserData(d),
    updateLifterData: (d: Partial<LifterStepData>) => store.getState().updateLifterData(d),
    transitionToBothLifterPhase: () => store.getState().transitionToBothLifterPhase(),
    clearStorage: () => store.getState().clearStorage(),
  };
}

export type OnboardingStoreInstance = ReturnType<typeof createOnboardingStore>;
