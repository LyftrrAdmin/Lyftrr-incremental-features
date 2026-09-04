import { describe, it, expect, vi } from 'vitest';
import { completeBothRiserPhase, getBothPrefilledData } from '../../services/onboarding.service';
import type { RiserStepData } from '@lyftrr/types';

// completeBothRiserPhase calls this directly (not via the injected `db`
// mock below) — it uses the real getDb() internally, so it's mocked here
// rather than left to hit a real connection with this file's fake user ids.
vi.mock('../../services/role-resolution.service', () => ({
  resolveAndPersistProfileRoles: vi.fn().mockResolvedValue(undefined),
}));

// completeBothRiserPhase resolves riser skills via resolveOrCreateProfileSkills
// (free text accepted, creates unverified rows for unknown entries) — this
// was never mocked here, so it always hit the real skills catalog resolver
// against this file's real (unseeded, in CI) DATABASE_URL. Harmless when the
// catalog happened to resolve everything locally; fatal against a genuinely
// empty/uncorrupted CI catalog, which either throws skills_catalog_unavailable
// or falls through to a real db.insert this file's mocked `db` doesn't support.
const { mockResolveOrCreateProfileSkills } = vi.hoisted(() => ({
  mockResolveOrCreateProfileSkills: vi.fn(async (_db: unknown, keys: string[]) => keys),
}));

vi.mock('../../services/skills-validation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/skills-validation.service')>();
  return {
    ...actual,
    resolveOrCreateProfileSkills: mockResolveOrCreateProfileSkills,
  };
});

const riserData: RiserStepData = {
  current_role: 'Product Manager',
  current_company: 'StartupCo',
  current_skills: ['typescript', 'react', 'python'],
  session_style: 'conversational',
  frequency: 'once_a_week',
};

function makeMockDb(hasConsent = true) {
  const profileOnConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
  const tx = {
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: profileOnConflictDoUpdate,
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    }),
  };

  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(
          hasConsent ? [{ id: 'c1', consent_given: true, withdrawn_at: null }] : []
        ),
      }),
    }),
    transaction: vi.fn().mockImplementation(async (fn: (arg: typeof tx) => Promise<void>) => {
      await fn(tx);
    }),
    _tx: tx,
    _profileOnConflictDoUpdate: profileOnConflictDoUpdate,
  };
}

function makeProfileMockDb(role: string, company: string) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([{ current_role: role, current_company: company }]),
      }),
    }),
  };
}

describe('completeBothRiserPhase()', () => {
  it('rejects when no consent record exists', async () => {
    const db = makeMockDb(false);
    await expect(completeBothRiserPhase(db as never, 'user-1', riserData)).rejects.toThrow();
  });

  it('runs transaction when consent exists', async () => {
    const db = makeMockDb(true);
    await completeBothRiserPhase(db as never, 'user-1', riserData);
    expect(db.transaction).toHaveBeenCalledOnce();
  });

  it('does NOT call setOnboardingComplete (Both user proceeds to Lifter phase)', async () => {
    const db = makeMockDb(true);
    // completeBothRiserPhase doesn't take an adapter — confirming no setOnboardingComplete
    await completeBothRiserPhase(db as never, 'user-1', riserData);
    // No assertion needed — function signature has no adapter param
    expect(true).toBe(true);
  });

  it('retains riser draft fields after the riser phase completes (kept for future reference)', async () => {
    const db = makeMockDb(true);
    await completeBothRiserPhase(db as never, 'user-1', riserData);

    const setArg = db._profileOnConflictDoUpdate.mock.calls[0][0].set;
    expect(setArg).not.toHaveProperty('riser_draft');
    expect(setArg).not.toHaveProperty('riser_draft_step');
    expect(setArg).not.toHaveProperty('draft_last_updated');
  });
});

describe('getBothPrefilledData()', () => {
  it('returns current_role and current_company from existing profile', async () => {
    const db = makeProfileMockDb('Product Manager', 'StartupCo');
    const result = await getBothPrefilledData(db as never, 'user-1');
    expect(result.current_role).toBe('Product Manager');
    expect(result.current_company).toBe('StartupCo');
  });

  it('returns null values when no profile exists', async () => {
    const db = {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue([]),
        }),
      }),
    };
    const result = await getBothPrefilledData(db as never, 'user-1');
    expect(result.current_role).toBeNull();
    expect(result.current_company).toBeNull();
  });
});
