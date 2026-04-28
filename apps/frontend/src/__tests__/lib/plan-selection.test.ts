import { describe, it, expect } from 'vitest';
import { encodePlanInState, decodePlanFromState } from '../../lib/plan-selection';

// T021: Tests for plan-selection.ts

describe('encodePlanInState', () => {
  it('encodes nonce + planTier into state string', () => {
    expect(encodePlanInState('nonce', 'rise')).toBe('nonce:rise');
  });

  it('encodes accelerate tier', () => {
    expect(encodePlanInState('abc123', 'accelerate')).toBe('abc123:accelerate');
  });
});

describe('decodePlanFromState', () => {
  it('decodes Path B state with planTier', () => {
    const result = decodePlanFromState('nonce:rise');
    expect(result.nonce).toBe('nonce');
    expect(result.planTier).toBe('rise');
  });

  it('decodes Path A state (nonce only) — planTier is undefined', () => {
    const result = decodePlanFromState('nonce');
    expect(result.nonce).toBe('nonce');
    expect(result.planTier).toBeUndefined();
  });

  it('does not decode link-flow states as a planTier', () => {
    const result = decodePlanFromState('nonce:link:pending_id');
    expect(result.nonce).toBe('nonce');
    expect(result.planTier).toBeUndefined();
  });
});
