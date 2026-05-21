import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock localStorage before importing the store
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, val: string) => { store[key] = val; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock });

// Dynamic import after mock setup
async function getStore() {
  vi.resetModules();
  const mod = await import('../onboarding.store');
  return mod;
}

describe('onboarding store', () => {
  beforeEach(() => {
    localStorageMock.clear();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it('advanceStep increments step', async () => {
    const { createOnboardingStore } = await getStore();
    const store = createOnboardingStore('user_test_1');
    const { advanceStep, getState } = store;
    expect(getState().step).toBe(0);
    advanceStep();
    expect(getState().step).toBe(1);
    advanceStep();
    expect(getState().step).toBe(2);
  });

  it('retreatStep decrements step, minimum 0', async () => {
    const { createOnboardingStore } = await getStore();
    const store = createOnboardingStore('user_test_2');
    const { advanceStep, retreatStep, getState } = store;
    advanceStep();
    advanceStep();
    expect(getState().step).toBe(2);
    retreatStep();
    expect(getState().step).toBe(1);
    retreatStep();
    retreatStep();
    expect(getState().step).toBe(0); // cannot go below 0
  });

  it('setPath sets path correctly', async () => {
    const { createOnboardingStore } = await getStore();
    const store = createOnboardingStore('user_test_3');
    store.setPath('riser');
    expect(store.getState().path).toBe('riser');
    store.setPath('lifter');
    expect(store.getState().path).toBe('lifter');
  });

  it('updateRiserData deep-merges riserData', async () => {
    const { createOnboardingStore } = await getStore();
    const store = createOnboardingStore('user_test_4');
    store.updateRiserData({ current_role: 'Engineer' });
    store.updateRiserData({ career_ambition: 'Lead a team' });
    const state = store.getState();
    expect(state.riserData?.current_role).toBe('Engineer');
    expect(state.riserData?.career_ambition).toBe('Lead a team');
  });

  it('updateLifterData merges lifterData', async () => {
    const { createOnboardingStore } = await getStore();
    const store = createOnboardingStore('user_test_5');
    store.updateLifterData({ bio: 'I am a mentor' });
    store.updateLifterData({ years_experience: '3-5' });
    const state = store.getState();
    expect(state.lifterData?.bio).toBe('I am a mentor');
    expect(state.lifterData?.years_experience).toBe('3-5');
  });

  it('clearStorage removes the onboarding_userId key from localStorage', async () => {
    const { createOnboardingStore } = await getStore();
    const store = createOnboardingStore('user_test_6');
    store.advanceStep();
    const key = 'onboarding_user_test_6';
    // Trigger persist write
    store.advanceStep();
    store.clearStorage();
    expect(localStorageMock.getItem(key)).toBeNull();
  });

  it('transitionToBothLifterPhase sets path to both_lifter_phase and copies current_role', async () => {
    const { createOnboardingStore } = await getStore();
    const store = createOnboardingStore('user_test_7');
    store.setPath('both_riser_phase');
    store.updateRiserData({ current_role: 'Product Manager', current_company: 'Acme' });
    store.transitionToBothLifterPhase();
    const state = store.getState();
    expect(state.path).toBe('both_lifter_phase');
    expect(state.lifterData?.current_role).toBe('Product Manager');
    expect(state.lifterData?.current_company).toBe('Acme');
  });
});
