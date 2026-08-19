import { describe, expect, it } from 'vitest';
import {
  buildRoleResolutionInput,
  computeRoleResolutionInputHash,
  shouldReusePersistedRoleResolution,
} from '../../services/role-resolution.utils';

describe('role-resolution.service', () => {
  it('builds lifter input from expertise_areas', () => {
    const input = buildRoleResolutionInput(
      {
        user_id: 'u1',
        current_role: 'Staff Engineer',
        target_role: null,
        years_experience: '6-10',
        skills: [],
        expertise_areas: ['system_design', 'team_leadership'],
        industry: 'Technology',
        professional_function: 'Engineering',
      } as never,
      'lifter',
    );
    expect(input.skillKeys).toEqual(['system_design', 'team_leadership']);
    expect(input.resolveTarget).toBe(false);
  });

  it('produces stable input hash', () => {
    const input = {
      currentRole: 'Senior Engineer',
      targetRole: 'Staff Engineer',
      skillKeys: ['python', 'system_design'],
      skillProficiency: {},
      yearsExperience: 6,
      resolveTarget: true,
      industry: 'Technology',
      professionalFunction: 'Engineering',
    };
    const a = computeRoleResolutionInputHash(input);
    const b = computeRoleResolutionInputHash(input);
    expect(a).toBe(b);
    expect(a).toHaveLength(16);
  });

  it('reuses persisted resolution when both legs match the input hash', () => {
    expect(
      shouldReusePersistedRoleResolution(
        'abc123def4567890',
        {
          current: { inputHash: 'abc123def4567890' },
          target: { inputHash: 'abc123def4567890' },
        } as never,
        true,
      ),
    ).toBe(true);
  });

  it('does not reuse persisted resolution when the hash changed', () => {
    expect(
      shouldReusePersistedRoleResolution(
        'newhash00000000',
        {
          current: { inputHash: 'abc123def4567890' },
          target: { inputHash: 'abc123def4567890' },
        } as never,
        true,
      ),
    ).toBe(false);
  });
});
