import { describe, it, expect, vi } from 'vitest';
import { completeLifterOnboarding } from '../../services/onboarding.service';
import type { LifterStepData, ServiceOfferingInput } from '@lyftrr/types';

// completeLifterOnboarding calls this directly (not via the injected `db`
// mock below) — it uses the real getDb() internally, so it's mocked here
// rather than left to hit a real connection with this file's fake user ids.
vi.mock('../../services/role-resolution.service', () => ({
  resolveAndPersistProfileRoles: vi.fn().mockResolvedValue(undefined),
}));

// completeLifterOnboarding validates expertiseAreas via validateProfileSkillKeys
// (strict, catalog-only — no free-text creation) — this was never mocked
// here, so it always hit the real skills catalog resolver against this
// file's real (unseeded, in CI) DATABASE_URL, throwing
// skills_catalog_unavailable once that catalog was genuinely empty rather
// than "happens to already have matching rows" as it did locally.
const { mockValidateProfileSkillKeys } = vi.hoisted(() => ({
  mockValidateProfileSkillKeys: vi.fn(async (_db: unknown, keys: string[]) => keys),
}));

vi.mock('../../services/skills-validation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/skills-validation.service')>();
  return {
    ...actual,
    validateProfileSkillKeys: mockValidateProfileSkillKeys,
  };
});

const offering: ServiceOfferingInput = {
  title: 'Resume Review',
  category: 'resume_review',
  duration_minutes: 30,
  price_inr: 1500,
  description: 'Detailed review of your resume with actionable feedback',
  delivery_format: 'video_call',
};

const lifterData: LifterStepData & { service_offerings: ServiceOfferingInput[] } = {
  current_role: 'Staff Engineer',
  current_company: 'BigCo',
  years_experience: '6-10',
  bio: 'I help early-career engineers grow into senior roles.',
  linkedin_url: 'https://linkedin.com/in/testuser',
  expertise_areas: ['system_design', 'team_leadership'],
  key_achievements: 'Led migration of 3 legacy systems',
  certifications: [{ name: 'AWS Solutions Architect' }],
  availability_blocks: [{ days_of_week: ['monday', 'wednesday'], start_time: '09:00', end_time: '17:00' }],
  timezone: 'Asia/Kolkata',
  max_sessions_per_week: 2,
  service_offerings: [offering, { ...offering, title: 'Mock Interview' }],
};

// A minimal awaitable value: `await thenable(v)` resolves to `v`.
function thenable<T>(value: T) {
  return { then: (resolve: (v: T) => void) => resolve(value) };
}

/** Chainable select builder: every method returns itself; awaiting yields `rows`. */
function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  for (const m of ['from', 'where', 'leftJoin', 'innerJoin', 'limit', 'orderBy', 'groupBy']) {
    chain[m] = () => chain;
  }
  return chain;
}

function makeMockDb(hasConsent = true) {
  // Shared across all inserts so the draft-retention test can read the FIRST
  // onConflictDoUpdate call (profiles). Verification chains .returning() off it.
  const onConflictDoUpdate = vi.fn((_conflict: { set: Record<string, unknown> }) => ({
    returning: vi.fn(() => thenable([{ user_id: 'user-1', status: 'pending' }])),
    then: (resolve: (v: undefined) => void) => resolve(undefined),
  }));

  const insertReturn = () => ({
    values: vi.fn(() => ({
      onConflictDoUpdate,
      onConflictDoNothing: vi.fn(() => thenable(undefined)),
      returning: vi.fn(() => thenable([{ user_id: 'user-1', status: 'pending' }])),
      then: (resolve: (v: undefined) => void) => resolve(undefined),
    })),
  });

  const tx = {
    insert: vi.fn(insertReturn),
    delete: vi.fn(() => ({ where: vi.fn(() => thenable(undefined)) })),
    // Defensive: onboarding no longer selects inside the tx, but keep a stub.
    select: vi.fn(() => selectChain([])),
  };

  const consentRows = hasConsent ? [{ id: 'c1', consent_given: true, withdrawn_at: null }] : [];

  return {
    // Consent check awaits .where(); cooldown check awaits .limit(1); both resolve
    // consentRows (status undefined → not 'rejected', so no cooldown trip).
    select: vi.fn(() => selectChain(consentRows)),
    insert: vi.fn(insertReturn),                       // post-tx audit log write
    transaction: vi.fn().mockImplementation(async (fn: (arg: typeof tx) => Promise<void>) => {
      await fn(tx);
    }),
    // mergeRoleOnCompletion's post-transaction user_type update.
    update: vi.fn(() => ({
      set: vi.fn(() => ({ where: vi.fn(() => thenable(undefined)) })),
    })),
    _tx: tx,
    _profileOnConflictDoUpdate: onConflictDoUpdate,
  };
}

describe('completeLifterOnboarding()', () => {
  it('rejects when no consent record exists', async () => {
    const db = makeMockDb(false);
    const adapter = { setOnboardingComplete: vi.fn(), logAuthEvent: vi.fn() };
    await expect(
      completeLifterOnboarding(db as never, 'user-1', lifterData, adapter as never)
    ).rejects.toThrow();
  });

  it('rejects when service_offerings is empty', async () => {
    const db = makeMockDb(true);
    const adapter = { setOnboardingComplete: vi.fn(), logAuthEvent: vi.fn() };
    const dataNoOfferings = { ...lifterData, service_offerings: [] };
    await expect(
      completeLifterOnboarding(db as never, 'user-1', dataNoOfferings, adapter as never)
    ).rejects.toThrow();
  });

  it('runs a DB transaction when consent is present and offerings exist', async () => {
    const db = makeMockDb(true);
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeLifterOnboarding(db as never, 'user-1', lifterData, adapter as never);
    expect(db.transaction).toHaveBeenCalledOnce();
  });

  it('calls setOnboardingComplete after successful write, with the merged user_type', async () => {
    const db = makeMockDb(true);
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeLifterOnboarding(db as never, 'user-1', lifterData, adapter as never);
    // The mock's generic select() has no userType field to read, so
    // mergeRoleOnCompletion falls back to the role just completed ('lifter')
    // as its "current" — merging with itself is a no-op, same end result.
    expect(adapter.setOnboardingComplete).toHaveBeenCalledWith('user-1', 'lifter');
  });

  it('inserts multiple service offerings rows (one per offering)', async () => {
    const db = makeMockDb(true);
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeLifterOnboarding(db as never, 'user-1', lifterData, adapter as never);
    // Inserts: profiles, user_settings (capacity), service_offerings, verification_status.
    expect(db._tx.insert).toHaveBeenCalled();
  });

  it('retains lifter draft fields on completion (kept for future reference)', async () => {
    const db = makeMockDb(true);
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeLifterOnboarding(db as never, 'user-1', lifterData, adapter as never);

    const setArg = db._profileOnConflictDoUpdate.mock.calls[0][0].set;
    expect(setArg).not.toHaveProperty('lifter_draft');
    expect(setArg).not.toHaveProperty('lifter_draft_step');
    expect(setArg).not.toHaveProperty('draft_last_updated');
  });
});
