import { describe, it, expect } from 'vitest';
import { SESSION_VALUE_MIN_INR } from '@lyftrr/constants';
import {
  ServiceOfferingInputSchema,
  ServiceOfferingsPayloadSchema,
  RiserStepDataSchema,
  LifterStepDataSchema,
  OnboardingStateSchema,
  onboardingPathEnum,
} from '../index';

describe('onboardingPathEnum', () => {
  it('accepts all 4 valid values', () => {
    expect(onboardingPathEnum.parse('riser')).toBe('riser');
    expect(onboardingPathEnum.parse('lifter')).toBe('lifter');
    expect(onboardingPathEnum.parse('both_riser_phase')).toBe('both_riser_phase');
    expect(onboardingPathEnum.parse('both_lifter_phase')).toBe('both_lifter_phase');
  });

  it('rejects unknown path values', () => {
    expect(() => onboardingPathEnum.parse('dual')).toThrow();
    expect(() => onboardingPathEnum.parse('admin')).toThrow();
  });
});

describe('ServiceOfferingInputSchema', () => {
  const valid = {
    title: 'Resume Review',
    category: 'resume_review' as const,
    duration_minutes: 30,
    price_inr: 500,
    description: 'I will review your resume',
    delivery_format: 'video_call' as const,
  };

  it('accepts a valid service offering', () => {
    expect(() => ServiceOfferingInputSchema.parse(valid)).not.toThrow();
  });

  it('rejects empty title', () => {
    expect(() => ServiceOfferingInputSchema.parse({ ...valid, title: '' })).toThrow();
  });

  it('rejects title over 120 chars', () => {
    expect(() => ServiceOfferingInputSchema.parse({ ...valid, title: 'a'.repeat(121) })).toThrow();
  });

  it('rejects invalid duration_minutes', () => {
    expect(() => ServiceOfferingInputSchema.parse({ ...valid, duration_minutes: 25 })).toThrow();
  });

  it('rejects price_inr over 10000', () => {
    expect(() => ServiceOfferingInputSchema.parse({ ...valid, price_inr: 10001 })).toThrow();
  });

  it('rejects negative price_inr', () => {
    expect(() => ServiceOfferingInputSchema.parse({ ...valid, price_inr: -1 })).toThrow();
  });

  // BUG-ONB-LIFTER-01 AC-8: anything below the shared platform floor
  // (including 0, which used to pass) must be rejected server-side. Asserted
  // against SESSION_VALUE_MIN_INR itself so the test tracks the business
  // decision rather than hard-coding one historical floor value.
  it('rejects price_inr under the platform floor', () => {
    expect(() => ServiceOfferingInputSchema.parse({ ...valid, price_inr: SESSION_VALUE_MIN_INR - 1 })).toThrow();
    expect(() => ServiceOfferingInputSchema.parse({ ...valid, price_inr: 0 })).toThrow();
  });
});

describe('ServiceOfferingsPayloadSchema', () => {
  it('rejects empty array', () => {
    expect(() => ServiceOfferingsPayloadSchema.parse([])).toThrow();
  });

  it('accepts array with 1 valid offering', () => {
    const offering = {
      title: 'Mock Interview',
      category: 'mock_interview',
      duration_minutes: 60,
      price_inr: 1000,
      description: 'Mock interview session',
      delivery_format: 'video_call',
    };
    expect(() => ServiceOfferingsPayloadSchema.parse([offering])).not.toThrow();
  });
});

describe('RiserStepDataSchema', () => {
  it('accepts empty object (all fields optional)', () => {
    expect(() => RiserStepDataSchema.parse({})).not.toThrow();
  });

  it('does NOT have skills_to_develop key (strip test)', () => {
    const input = { current_skills: ['TypeScript'], skills_to_develop: ['Python'] };
    const parsed = RiserStepDataSchema.parse(input);
    expect(parsed).not.toHaveProperty('skills_to_develop');
    expect(parsed).toHaveProperty('current_skills');
  });

  it('accepts valid riser data', () => {
    const data = {
      current_role: 'Software Engineer',
      career_ambition: 'Lead a product team',
      industry: 'Technology',
      professional_function: 'Engineering',
      session_style: 'structured',
      frequency: 'once_a_week',
    };
    expect(() => RiserStepDataSchema.parse(data)).not.toThrow();
  });

  it('rejects career_ambition over 500 chars', () => {
    expect(() => RiserStepDataSchema.parse({ career_ambition: 'a'.repeat(501) })).toThrow();
  });

  it('accepts movement_type and salary_dip_comfort preferences', () => {
    const parsed = RiserStepDataSchema.parse({
      movement_type: 'grow_in_track',
      salary_dip_comfort: 'not_at_all',
    });
    expect(parsed.movement_type).toBe('grow_in_track');
    expect(parsed.salary_dip_comfort).toBe('not_at_all');
  });

  it('rejects unknown movement_type and salary_dip_comfort values', () => {
    expect(() => RiserStepDataSchema.parse({ movement_type: 'lateral' })).toThrow();
    expect(() => RiserStepDataSchema.parse({ salary_dip_comfort: 'maybe' })).toThrow();
  });
});

describe('LifterStepDataSchema', () => {
  it('accepts empty object (all fields optional)', () => {
    expect(() => LifterStepDataSchema.parse({})).not.toThrow();
  });

  it('rejects key_achievements over 1000 chars', () => {
    expect(() => LifterStepDataSchema.parse({ key_achievements: 'a'.repeat(1001) })).toThrow();
  });

  it('rejects max_sessions_per_week over 20', () => {
    expect(() => LifterStepDataSchema.parse({ max_sessions_per_week: 21 })).toThrow();
  });
});

describe('OnboardingStateSchema', () => {
  it('accepts valid riser state', () => {
    const state = {
      userId: 'user_abc123',
      step: 2,
      path: 'riser',
      consentGiven: true,
      riserData: { current_role: 'Engineer' },
    };
    expect(() => OnboardingStateSchema.parse(state)).not.toThrow();
  });

  it('rejects DualStepDataSchema key (backward-compat check)', () => {
    const state = {
      userId: 'user_abc123',
      step: 1,
      path: 'riser',
      consentGiven: true,
      dualData: { current_role: 'Engineer' },
    };
    // dualData is not in the schema — strip mode should drop it silently
    const parsed = OnboardingStateSchema.parse(state);
    expect(parsed).not.toHaveProperty('dualData');
  });

  it('step must be non-negative integer', () => {
    expect(() => OnboardingStateSchema.parse({ userId: 'u1', step: -1, consentGiven: false })).toThrow();
  });
});
