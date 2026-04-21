import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock Clerk backend before importing the adapter
vi.mock('@clerk/backend', () => ({
  createClerkClient: vi.fn().mockReturnValue({
    users: { getUser: vi.fn() },
  }),
  verifyToken: vi.fn(),
}));

describe('ClerkAuthAdapter AUTH_FAILURE logging', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('calls logAuthEvent with AUTH_FAILURE when verifyToken throws', async () => {
    const { verifyToken } = await import('@clerk/backend');
    (verifyToken as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('invalid token'));

    const { ClerkAuthAdapter } = await import('@lyftrr/auth');
    const adapter = new ClerkAuthAdapter();
    const logSpy = vi.spyOn(adapter, 'logAuthEvent');

    const result = await adapter.verifyToken('bad-token');
    expect(result).toBeNull();
    expect(logSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_FAILURE',
        userId: null,
      }),
    );
  });

  it('AUTH_FAILURE log includes failure_reason in metadata, no PII fields', async () => {
    const { verifyToken } = await import('@clerk/backend');
    (verifyToken as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('jwt expired'));

    const { ClerkAuthAdapter } = await import('@lyftrr/auth');
    const adapter = new ClerkAuthAdapter();
    const captured: Parameters<typeof adapter.logAuthEvent>[0][] = [];
    vi.spyOn(adapter, 'logAuthEvent').mockImplementation(async (ev) => { captured.push(ev); });

    await adapter.verifyToken('expired-token');

    expect(captured).toHaveLength(1);
    const ev = captured[0]!;
    expect(ev.action).toBe('AUTH_FAILURE');
    expect(ev.userId).toBeNull();
    expect(ev.reason).toContain('jwt expired');
    // No PII
    expect(ev).not.toHaveProperty('email');
    expect(ev).not.toHaveProperty('name');
    expect(ev).not.toHaveProperty('bio');
  });
});
