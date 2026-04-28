import { describe, it, expect } from 'vitest';
import { encodeLinkState, decodeLinkState } from '../auth/link-account.service';

// T037: Tests for link-account.service.ts

describe('encodeLinkState', () => {
  it('encodes nonce and pendingProviderId into state string', () => {
    expect(encodeLinkState('nonce123', 'pending_id')).toBe('nonce123:link:pending_id');
  });
});

describe('decodeLinkState', () => {
  it('decodes valid link state', () => {
    const result = decodeLinkState('nonce123:link:pending_provider_id');
    expect(result).not.toBeNull();
    expect(result?.nonce).toBe('nonce123');
    expect(result?.pendingProviderId).toBe('pending_provider_id');
  });

  it('returns null for non-link state', () => {
    expect(decodeLinkState('nonce123:rise')).toBeNull();
    expect(decodeLinkState('nonce123')).toBeNull();
  });
});
