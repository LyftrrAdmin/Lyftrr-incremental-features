import { describe, it, expect, beforeEach, vi } from 'vitest';

// T080: consent write-gate test
// Tests that user-creation service path throws ConsentRequiredError
// when no active consent record exists for purpose 'onboarding'

describe('consent write-gate (requireConsent)', () => {
  it('throws ConsentRequiredError when no active consent record exists', async () => {
    const { requireConsent, ConsentRequiredError } = await import('../consent.service');

    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]), // no consent records found
        }),
      }),
    };

    await expect(
      requireConsent(mockDb as never, 'user-123', 'onboarding')
    ).rejects.toThrow(ConsentRequiredError);
  });

  it('resolves when active consent record exists', async () => {
    const { requireConsent } = await import('../consent.service');

    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([
            { id: 'consent-1', consent_given: true, withdrawn_at: null },
          ]),
        }),
      }),
    };

    await expect(
      requireConsent(mockDb as never, 'user-123', 'onboarding')
    ).resolves.toBeUndefined();
  });

  it('throws ConsentRequiredError when consent has been withdrawn', async () => {
    const { requireConsent, ConsentRequiredError } = await import('../consent.service');

    const mockDb = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([
            { id: 'consent-1', consent_given: true, withdrawn_at: new Date() },
          ]),
        }),
      }),
    };

    await expect(
      requireConsent(mockDb as never, 'user-123', 'onboarding')
    ).rejects.toThrow(ConsentRequiredError);
  });
});
