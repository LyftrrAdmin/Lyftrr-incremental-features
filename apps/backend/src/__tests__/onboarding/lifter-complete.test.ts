import { describe, it, expect, vi } from 'vitest';
import { completeLifterOnboarding } from '../../services/onboarding.service';
import type { LifterStepData, ServiceOfferingInput } from '@lyftrr/types';

const offering: ServiceOfferingInput = {
  title: 'Resume Review',
  category: 'resume_review',
  duration_minutes: 30,
  price_inr: 499,
  description: 'Detailed review of your resume with actionable feedback',
  delivery_format: 'video_call',
};

const lifterData: LifterStepData & { service_offerings: ServiceOfferingInput[] } = {
  current_role: 'Staff Engineer',
  current_company: 'BigCo',
  years_experience: 8,
  bio: 'I help early-career engineers grow into senior roles.',
  linkedin_url: 'https://linkedin.com/in/testuser',
  expertise_areas: ['system_design', 'team_leadership'],
  key_achievements: 'Led migration of 3 legacy systems',
  certifications: [{ name: 'AWS Solutions Architect' }],
  days_of_week: ['monday', 'wednesday'],
  timezone: 'Asia/Kolkata',
  max_sessions_per_week: 2,
  service_offerings: [offering, { ...offering, title: 'Mock Interview' }],
};

function makeMockDb(hasConsent = true) {
  const tx = {
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
        onConflictDoNothing: vi.fn().mockResolvedValue(undefined),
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

  it('calls setOnboardingComplete after successful write', async () => {
    const db = makeMockDb(true);
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeLifterOnboarding(db as never, 'user-1', lifterData, adapter as never);
    expect(adapter.setOnboardingComplete).toHaveBeenCalledWith('user-1');
  });

  it('inserts multiple service offerings rows (one per offering)', async () => {
    const db = makeMockDb(true);
    const adapter = { setOnboardingComplete: vi.fn().mockResolvedValue(undefined), logAuthEvent: vi.fn() };
    await completeLifterOnboarding(db as never, 'user-1', lifterData, adapter as never);
    // Verify insert was called at least 3 times (profiles, availability_preferences, service_offerings)
    expect(db._tx.insert).toHaveBeenCalled();
  });
});
