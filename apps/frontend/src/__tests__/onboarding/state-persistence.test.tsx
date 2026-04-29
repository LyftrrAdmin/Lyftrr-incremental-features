import { describe, it, expect, beforeEach } from 'vitest';
import { createOnboardingStore } from '../../stores/onboarding.store';

describe('Onboarding state persistence (US7)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('Zustand persist stores and retrieves step and riserData from localStorage', () => {
    const store = createOnboardingStore('user-1');
    store.getState().advanceStep();
    store.getState().advanceStep();
    store.getState().advanceStep();
    store.getState().updateRiserData({ current_role: 'Engineer', current_company: 'Acme' });

    // Simulate page reload by creating a new store instance (same userId → same storage key)
    const store2 = createOnboardingStore('user-1');
    store2.persist.rehydrate();

    const state = store2.getState();
    expect(state.step).toBe(3);
    expect(state.riserData?.current_role).toBe('Engineer');
    expect(state.riserData?.current_company).toBe('Acme');
  });

  it('retreatStep from step 4 returns to step 3; all data intact', () => {
    const store = createOnboardingStore('user-2');
    store.getState().advanceStep();
    store.getState().advanceStep();
    store.getState().advanceStep();
    store.getState().advanceStep();
    store.getState().updateRiserData({ career_ambition: 'Lead a team' });

    store.getState().retreatStep();
    const state = store.getState();
    expect(state.step).toBe(3);
    expect(state.riserData?.career_ambition).toBe('Lead a team');
  });

  it('advance back to step 4 retains step 3 edits', () => {
    const store = createOnboardingStore('user-3');
    store.getState().advanceStep();
    store.getState().advanceStep();
    store.getState().advanceStep();
    store.getState().updateRiserData({ industry: 'Technology' });
    store.getState().advanceStep();
    store.getState().retreatStep();
    store.getState().advanceStep();

    expect(store.getState().step).toBe(4);
    expect(store.getState().riserData?.industry).toBe('Technology');
  });
});
