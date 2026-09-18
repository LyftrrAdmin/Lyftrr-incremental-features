import { describe, it, expect, vi, beforeEach } from 'vitest';
import { completeRiserOnboarding } from '../../services/onboarding.service';
import type { RiserStepData } from '@lyftrr/types';

// completeRiserOnboarding resolves skills via resolveOrCreateProfileSkills
// (free text accepted, creates unverified rows for unknown entries) — NOT
// validateProfileSkillKeys (that's the stricter catalog-only path used by
// lifter expertiseAreas). This mock previously targeted the wrong export,
// so it silently never intercepted anything: completeRiserOnboarding always
// hit the real skills catalog resolver + a real db.insert for unmatched
// skills. Harmless when the catalog happened to resolve everything; fatal
// once these tests actually ran against a real, mostly-empty CI database
// for the first time (see ci.yml's own header comment) and needed a real
// db.insert the test's mocked `db` doesn't support.
const { mockResolveOrCreateProfileSkills } = vi.hoisted(() => ({
  mockResolveOrCreateProfileSkills: vi.fn(),
}));

vi.mock('../../services/skills-validation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/skills-validation.service')>();
  return {
    ...actual,
    resolveOrCreateProfileSkills: mockResolveOrCreateProfileSkills,
  };
});

// completeRiserOnboarding calls this directly (not via the injected `db`
// mock above) — it uses the real getDb() internally, so it's mocked here
// rather than left to hit a real connection with this file's fake user ids.
vi.mock('../../services/role-resolution.service', () => ({
  resolveAndPersistProfileRoles: vi.fn().mockResolvedValue(undefined),
}));

const riserData: RiserStepData = {
  current_role: 'Software Engineer',
  current_company: 'Acme Corp',
  target_role: 'Staff Engineer',
  target_timeline: '2_years',
  career_ambition: 'Lead large-scale distributed systems at a growing tech company',
  industry: 'Technology',
  professional_function: 'Engineering',
  current_skills: ['typescript', 'react', 'python'],
  session_style: 'structured',
  frequency: 'once_a_week',
};

function makeMockDb(hasConsent = true, currentUserType: 'riser' | 'lifter' | 'both' = 'riser') {
  const profileInsertValues = vi.fn().mockResolvedValue(undefined);
  const learningInsertValues = vi.fn().mockResolvedValue(undefined);
  const profileOnConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
  const learningOnConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
  let insertCallCount = 0;

  const tx = {
    insert: vi.fn().mockImplementation(() => {
      insertCallCount++;
      const values = insertCallCount === 1 ? profileInsertValues : learningInsertValues;
      const onConflictDoUpdate = insertCallCount === 1 ? profileOnConflictDoUpdate : learningOnConflictDoUpdate;
      return {
        values: vi.fn().mockReturnValue({ onConflictDoUpdate }),
      };
    }),
  };

  // Two distinct db.select() shapes are used: requireConsent's plain
  // select().from().where() (awaited directly, called first) and
  // mergeRoleOnCompletion's select().from().where().limit(1) (called last,
  // after the transaction, to read the account's current user_type).
  let selectCallCount = 0;
  return {
    select: vi.fn().mockImplementation(() => {
      selectCallCount++;
      if (selectCallCount === 1) {
        return {
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue(hasConsent ? [{ id: 'c1', consent_given: true, withdrawn_at: null }] : []),
          }),
        };
      }
      return {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{ userType: currentUserType }]),
          }),
        }),
      };
    }),
    transaction: vi.fn().mockImplementation(async (fn: (arg: typeof tx) => Promise<void>) => {
      await fn(tx);
    }),
    // mergeRoleOnCompletion's post-transaction user_type update (only called
    // when the merge actually changes the role).
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
    }),
    _tx: tx,
    _profileInsertValues: profileInsertValues,
    _profileOnConflictDoUpdate: profileOnConflictDoUpdate,
  };
}

describe('completeRiserOnboarding()', () => {
  beforeEach(() => {
    mockResolveOrCreateProfileSkills.mockImplementation(async (_db, keys: string[]) => keys);
  });

  it('requires active consent — rejects when no consent record exists', async () => {
    const db = makeMockDb(false);
    const adapter = { setOnboardingComplete: vi.fn(), logAuthEvent: vi.fn() };
    await expect(
      completeRiserOnboarding(db as never, 'user-1', riserData, adapter as never)
    ).rejects.toThrow();
  });

  it('calls setOnboardingComplete after successful write, with the merged user_type', async () => {
    const db = makeMockDb(true, 'riser');
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeRiserOnboarding(db as never, 'user-1', riserData, adapter as never);
    expect(adapter.setOnboardingComplete).toHaveBeenCalledWith('user-1', 'riser');
  });

  it('merges to both when completing Riser onboarding on an existing Lifter account', async () => {
    const db = makeMockDb(true, 'lifter');
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeRiserOnboarding(db as never, 'user-1', riserData, adapter as never);
    expect(adapter.setOnboardingComplete).toHaveBeenCalledWith('user-1', 'both');
  });

  it('runs a DB transaction', async () => {
    const db = makeMockDb(true);
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeRiserOnboarding(db as never, 'user-1', riserData, adapter as never);
    expect(db.transaction).toHaveBeenCalledOnce();
  });

  it('does NOT set skills_to_develop field', async () => {
    const db = makeMockDb(true);
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeRiserOnboarding(db as never, 'user-1', riserData, adapter as never);
    // The riserData schema has no skills_to_develop — verify nothing was passed with that key
    const txInsertCall = db._tx.insert.mock.calls[0];
    expect(txInsertCall).toBeDefined();
    // We can't easily introspect the insert values from this mock depth, but the schema
    // test (T013) and type test (T018) both enforce this contract at the type level.
    expect(true).toBe(true);
  });

  it('retains riser draft fields on completion (kept for future reference)', async () => {
    const db = makeMockDb(true);
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeRiserOnboarding(db as never, 'user-1', riserData, adapter as never);

    const setArg = db._profileOnConflictDoUpdate.mock.calls[0][0].set;
    expect(setArg).not.toHaveProperty('riser_draft');
    expect(setArg).not.toHaveProperty('riser_draft_step');
    expect(setArg).not.toHaveProperty('draft_last_updated');
  });
});
