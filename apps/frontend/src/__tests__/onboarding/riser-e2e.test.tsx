/**
 * E2E integration test (RTL): Full Riser onboarding flow
 * consent → type(riser) → role → goal → skills → prefs → summary → confirm
 * Verifies store state at each step and clears on completion.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createOnboardingStore } from '../../stores/onboarding.store';
import { ConsentStep } from '../../components/onboarding/steps/ConsentStep';
import { TypeSelectionStep } from '../../components/onboarding/steps/TypeSelectionStep';
import { RoleCompanyStep } from '../../components/onboarding/steps/RoleCompanyStep';
import { CareerGoalStep } from '../../components/onboarding/steps/CareerGoalStep';
import { SummaryStep } from '../../components/onboarding/steps/SummaryStep';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/onboarding',
}));

vi.mock('@/lib/clerk-react', () => ({
  useAuth: () => ({ userId: 'user-e2e-test' }),
  useUser: () => ({
    isLoaded: true,
    isSignedIn: true,
    user: { firstName: 'E2E', imageUrl: '', emailAddresses: [], username: null },
  }),
}));

// authedFetch() resolves a Clerk bearer token via clerkBearer(), which polls
// window.Clerk for ~2s when unmocked — well past waitFor's default 1s timeout.
vi.mock('@/lib/clerk-token', () => ({
  clerkBearer: () => Promise.resolve('test-token'),
}));

beforeEach(() => {
  localStorage.clear();
  mockPush.mockReset();
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok: true,
    headers: new Headers(),
    json: async () => ({ success: true, redirectTo: '/your-trajectory-matches' }),
  });
});

describe('Full Riser E2E flow (US3)', () => {
  it('consent step records consent in store', async () => {
    const store = createOnboardingStore('user-e2e-test');
    expect(store.getState().consentGiven).toBe(false);

    render(
      <ConsentStep
        userId="user-e2e-test"
        onComplete={() => store.getState().setConsentGiven(true)}
      />
    );

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    await waitFor(() => expect(store.getState().consentGiven).toBe(true));
  });

  it('type selection step sets path to riser', async () => {
    const store = createOnboardingStore('user-e2e-test');

    const { container } = render(
      <TypeSelectionStep
        userId="user-e2e-test"
        onComplete={(data) => {
          store.getState().setPath(data.path);
          store.getState().advanceStep();
        }}
      />
    );

    fireEvent.click(screen.getByRole('checkbox'));
    const riserRadio = container.querySelector('input[type="radio"][value="riser"]');
    expect(riserRadio).toBeTruthy();
    fireEvent.click(riserRadio!);
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    await waitFor(() => {
      expect(store.getState().path).toBe('riser');
      expect(store.getState().step).toBe(1);
    });
  });

  it('role company step updates riserData', async () => {
    const store = createOnboardingStore('user-e2e-test');

    render(
      <RoleCompanyStep
        defaultValues={{}}
        onComplete={(data) => {
          store.getState().updateRiserData(data);
          store.getState().advanceStep();
        }}
        onBack={() => {}}
      />
    );

    fireEvent.change(screen.getByLabelText(/current role/i), { target: { value: 'Software Engineer' } });
    fireEvent.change(screen.getByLabelText(/current company/i), { target: { value: 'Acme Corp' } });
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    await waitFor(() => {
      expect(store.getState().riserData.current_role).toBe('Software Engineer');
      expect(store.getState().riserData.current_company).toBe('Acme Corp');
      expect(store.getState().step).toBe(1);
    });
  });

  it('career goal step updates riserData', async () => {
    const store = createOnboardingStore('user-e2e-test');
    store.getState().advanceStep();

    render(
      <CareerGoalStep
        defaultValues={{}}
        onComplete={(data) => {
          store.getState().updateRiserData(data);
          store.getState().advanceStep();
        }}
        onBack={() => {}}
      />
    );

    // CareerGoalStep allows advancing without filling optional fields
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));

    await waitFor(() => expect(store.getState().step).toBe(2));
  });

  it('summary step clears store and indicates redirect after confirm', async () => {
    const store = createOnboardingStore('user-e2e-test');
    store.getState().setPath('riser');
    store.getState().updateRiserData({
      current_role: 'Engineer',
      current_company: 'Acme',
      target_role: 'Manager',
    });

    const clearSpy = vi.spyOn(store.getState(), 'clearStorage');

    let redirectTo = '';
    render(
      <SummaryStep
        path="riser"
        riserData={store.getState().riserData}
        lifterData={{}}
        onBack={() => {}}
        onConfirm={async () => {
          const res = await fetch('/api/onboarding/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: 'riser', userId: 'user-e2e-test' }),
          });
          const json = await res.json();
          store.getState().clearStorage();
          redirectTo = json.redirectTo;
        }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /confirm/i }));

    await waitFor(() => {
      expect(clearSpy).toHaveBeenCalled();
      expect(redirectTo).toBe('/your-trajectory-matches');
    });
  });

  it('full store flow: all riser steps advance correctly and clear on complete', async () => {
    const store = createOnboardingStore('user-e2e-riser-full');

    // Simulate full Riser flow through the store
    store.getState().setConsentGiven(true);
    store.getState().setPath('riser');
    store.getState().advanceStep(); // step 1

    store.getState().updateRiserData({ current_role: 'Engineer', current_company: 'Acme' });
    store.getState().advanceStep(); // step 2

    store.getState().updateRiserData({ target_role: 'Manager', target_timeline: '12 months' });
    store.getState().advanceStep(); // step 3

    store.getState().updateRiserData({ current_skills: ['TypeScript', 'React'], industry: 'Technology' });
    store.getState().advanceStep(); // step 4

    store.getState().updateRiserData({ session_style: 'structured', frequency: 'once_a_week' });
    store.getState().advanceStep(); // step 5

    expect(store.getState().step).toBe(5);
    expect(store.getState().riserData.current_role).toBe('Engineer');
    expect(store.getState().riserData.industry).toBe('Technology');

    // Simulate confirm (completion)
    store.getState().clearStorage();

    expect(store.getState().step).toBe(0);
    expect(store.getState().path).toBeUndefined();
    expect(store.getState().riserData).toEqual({});
  });
});
