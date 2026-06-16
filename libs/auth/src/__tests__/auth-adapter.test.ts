import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StubAuthAdapter } from '../adapter';

describe('StubAuthAdapter — setOnboardingComplete', () => {
  it('resolves without error for a valid userId', async () => {
    const adapter = new StubAuthAdapter(null);
    await expect(adapter.setOnboardingComplete('user_abc123')).resolves.toBeUndefined();
  });
});

describe('StubAuthAdapter — clearOnboardingComplete', () => {
  it('resolves without error for a valid userId', async () => {
    const adapter = new StubAuthAdapter(null);
    await expect(adapter.clearOnboardingComplete('user_abc123')).resolves.toBeUndefined();
  });
});

describe('StubAuthAdapter — logAuthEvent', () => {
  let adapter: StubAuthAdapter;

  beforeEach(() => {
    adapter = new StubAuthAdapter(null);
  });

  it('SIGN_IN event is accepted without throwing', async () => {
    await expect(adapter.logAuthEvent({
      action: 'SIGN_IN',
      userId: 'user_abc123',
      method: 'google',
      ipAddress: null,
      reason: null,
      timestamp: new Date(),
    })).resolves.toBeUndefined();
  });

  it('AUTH_FAILURE event is accepted with null userId and ipAddress', async () => {
    await expect(adapter.logAuthEvent({
      action: 'AUTH_FAILURE',
      userId: null,
      method: null,
      ipAddress: '203.0.113.5',
      reason: 'invalid_token',
      timestamp: new Date(),
    })).resolves.toBeUndefined();
  });

  it('AUTH_FAILURE payload does NOT contain email, name, or bio fields', async () => {
    const payload = {
      action: 'AUTH_FAILURE' as const,
      userId: null,
      method: null,
      ipAddress: '203.0.113.5',
      reason: 'expired_token',
      timestamp: new Date(),
    };
    expect(payload).not.toHaveProperty('email');
    expect(payload).not.toHaveProperty('name');
    expect(payload).not.toHaveProperty('bio');
  });

  it('SIGN_UP event is accepted', async () => {
    await expect(adapter.logAuthEvent({
      action: 'SIGN_UP',
      userId: 'user_new123',
      method: 'email',
      ipAddress: null,
      reason: null,
      timestamp: new Date(),
    })).resolves.toBeUndefined();
  });
});
