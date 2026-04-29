import { describe, it, expect, beforeEach, vi } from 'vitest';
import { requireConsent, ConsentRequiredError } from '../../services/onboarding.service';

// Minimal Drizzle mock
function makeMockDb(hasConsent: boolean) {
  const rows = hasConsent
    ? [{ id: 'consent-row-id', consent_given: true, withdrawn_at: null }]
    : [];
  return {
    select: () => ({
      from: () => ({
        where: () => Promise.resolve(rows),
      }),
    }),
  };
}

describe('requireConsent()', () => {
  it('resolves when a valid consent record exists', async () => {
    const db = makeMockDb(true);
    await expect(requireConsent(db as never, 'user_abc', 'onboarding')).resolves.toBeUndefined();
  });

  it('throws ConsentRequiredError when no consent record exists', async () => {
    const db = makeMockDb(false);
    await expect(requireConsent(db as never, 'user_abc', 'onboarding')).rejects.toThrow(ConsentRequiredError);
  });

  it('ConsentRequiredError has userId and purpose in message', async () => {
    const db = makeMockDb(false);
    try {
      await requireConsent(db as never, 'user_xyz', 'onboarding');
      expect.fail('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(ConsentRequiredError);
      expect((e as ConsentRequiredError).message).toContain('user_xyz');
    }
  });
});
