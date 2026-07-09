import { describe, it, expect } from 'vitest';
import { mapDedupOutcomeToCallbackResult, decodeStateParam } from '../auth/routing.service';

// T013: Tests for routing.service.ts

describe('decodeStateParam', () => {
  it('decodes Path A state (nonce only)', () => {
    const result = decodeStateParam('nonce123');
    expect(result.nonce).toBe('nonce123');
    expect(result.planTier).toBeUndefined();
    expect(result.linkPendingProviderId).toBeUndefined();
  });

  it('decodes Path B state (nonce:planTier)', () => {
    const result = decodeStateParam('nonce123:rise');
    expect(result.nonce).toBe('nonce123');
    expect(result.planTier).toBe('rise');
  });

  it('decodes link-account state (nonce:link:pendingId)', () => {
    const result = decodeStateParam('nonce123:link:pending_provider_id');
    expect(result.nonce).toBe('nonce123');
    expect(result.linkPendingProviderId).toBe('pending_provider_id');
    expect(result.planTier).toBeUndefined();
  });
});

describe('mapDedupOutcomeToCallbackResult', () => {
  it('maps new_user to onboarding redirect', () => {
    const result = mapDedupOutcomeToCallbackResult(
      { outcome: 'new_user' },
      { nonce: 'n', planTier: undefined, linkPendingProviderId: undefined },
    );
    expect(result.outcome).toBe('new_user');
    expect(result.redirectTo).toBe('/onboarding');
  });

  it('maps new_user with plan to onboarding redirect with planTier', () => {
    const result = mapDedupOutcomeToCallbackResult(
      { outcome: 'new_user' },
      { nonce: 'n', planTier: 'rise', linkPendingProviderId: undefined },
    );
    expect(result.outcome).toBe('new_user');
    if (result.outcome === 'new_user') expect(result.planTier).toBe('rise');
  });

  it('maps returning_user (riser) to /dashboardsubscriptionuser', () => {
    const result = mapDedupOutcomeToCallbackResult(
      { outcome: 'returning_user', userId: 'u1', userType: 'riser' },
      { nonce: 'n', planTier: undefined, linkPendingProviderId: undefined },
    );
    expect(result.outcome).toBe('returning_user');
    if (result.outcome === 'returning_user') expect(result.redirectTo).toBe('/dashboardsubscriptionuser');
  });

  it('maps returning_user (lifter) to /dashboardlifter', () => {
    const result = mapDedupOutcomeToCallbackResult(
      { outcome: 'returning_user', userId: 'u1', userType: 'lifter' },
      { nonce: 'n', planTier: undefined, linkPendingProviderId: undefined },
    );
    expect(result.outcome).toBe('returning_user');
    if (result.outcome === 'returning_user') expect(result.redirectTo).toBe('/dashboardlifter');
  });

  it('maps dedup_collision to link-account redirect', () => {
    const result = mapDedupOutcomeToCallbackResult(
      { outcome: 'dedup_collision', existingUserId: 'u1', existingProvider: 'google' },
      { nonce: 'n', planTier: undefined, linkPendingProviderId: undefined },
    );
    expect(result.outcome).toBe('dedup_collision');
    expect(result.redirectTo).toBe('/auth/link-account');
  });
});
