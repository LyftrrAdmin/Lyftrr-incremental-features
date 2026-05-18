import { describe, it, expect } from 'vitest';
import {
  ProfileSkillValidationError,
  validateProfileSkillKeysAgainstSet,
  filterToActiveSkillKeys,
  PROFILE_SKILLS_MAX,
} from '../skills-validation.service';

const ACTIVE = new Set(['react', 'typescript', 'python', 'sql']);

describe('validateProfileSkillKeysAgainstSet', () => {
  it('accepts valid catalog keys (normalized to lowercase)', () => {
    const result = validateProfileSkillKeysAgainstSet(
      ['React', 'typescript', 'PYTHON'],
      ACTIVE,
      { minCount: 3 },
    );
    expect(result).toEqual(['react', 'typescript', 'python']);
  });

  it('rejects unknown keys', () => {
    expect(() =>
      validateProfileSkillKeysAgainstSet(['react', 'fake_skill'], ACTIVE, { minCount: 0 }),
    ).toThrow(ProfileSkillValidationError);
  });

  it('rejects malformed keys', () => {
    expect(() =>
      validateProfileSkillKeysAgainstSet(['<script>'], ACTIVE, { minCount: 0 }),
    ).toThrow(ProfileSkillValidationError);
  });

  it('enforces max count', () => {
    const many = Array.from({ length: PROFILE_SKILLS_MAX + 1 }, (_, i) => `key${i}`);
    const bigSet = new Set(many.map((k) => k));
    expect(() =>
      validateProfileSkillKeysAgainstSet(many, bigSet, { minCount: 0 }),
    ).toThrow(ProfileSkillValidationError);
  });

  it('enforces min count on complete', () => {
    expect(() =>
      validateProfileSkillKeysAgainstSet(['react'], ACTIVE, { minCount: 3 }),
    ).toThrow(ProfileSkillValidationError);
  });
});

describe('filterToActiveSkillKeys', () => {
  it('drops invalid keys without throwing', () => {
    const result = filterToActiveSkillKeys(
      ['react', 'NotARealSkill', 'typescript'],
      ACTIVE,
    );
    expect(result).toEqual(['react', 'typescript']);
  });
});
