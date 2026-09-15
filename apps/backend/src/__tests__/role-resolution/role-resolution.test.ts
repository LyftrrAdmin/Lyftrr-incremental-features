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

describe('shouldReusePersistedRoleResolution — the questionnaire target leg', () => {
  const H = 'abc123def4567890';
  const bothLegs = {
    current: { inputHash: H },
    target: { inputHash: H },
  } as never;

  it('is unchanged when the feature is off (the default)', () => {
    // Every existing call site passes three arguments. None of them may change
    // behaviour, or phase 3 would start re-resolving profiles before anything
    // reads the new column.
    expect(shouldReusePersistedRoleResolution(H, bothLegs, true)).toBe(true);
    expect(shouldReusePersistedRoleResolution(H, bothLegs, true, false)).toBe(
      true,
    );
  });

  it('refuses to reuse a curated-target profile that has no questionnaire leg yet', () => {
    // THE BACKFILL. Without this the majority case -- a Riser whose target
    // resolves against the curated taxonomy -- keeps a fresh `target` leg,
    // reuses forever, never acquires a questionnaire target, and silently gets
    // current-role questions. The feature would look enabled and do nothing.
    expect(shouldReusePersistedRoleResolution(H, bothLegs, true, true)).toBe(
      false,
    );
  });

  it('reuses once the questionnaire leg is present and fresh', () => {
    expect(
      shouldReusePersistedRoleResolution(
        H,
        {
          current: { inputHash: H },
          target: { inputHash: H },
          questionnaireTarget: { inputHash: H },
        } as never,
        true,
        true,
      ),
    ).toBe(true);
  });

  it('refuses to reuse when only the questionnaire leg is stale', () => {
    // A Riser who edits just their target role: the current leg's hash is
    // recomputed from the whole input, so in practice all three move together.
    // Asserted separately anyway, because "all three move together" is a
    // property of computeRoleResolutionInputHash, not of this function.
    expect(
      shouldReusePersistedRoleResolution(
        H,
        {
          current: { inputHash: H },
          target: { inputHash: H },
          questionnaireTarget: { inputHash: 'stale000000000000' },
        } as never,
        true,
        true,
      ),
    ).toBe(false);
  });

  it('never demands the questionnaire leg for a lifter', () => {
    // resolveTarget=false short-circuits first: a lifter has no target role at
    // all, so demanding a questionnaire target would re-resolve every lifter on
    // every profile save for nothing.
    expect(
      shouldReusePersistedRoleResolution(
        H,
        { current: { inputHash: H } } as never,
        false,
        true,
      ),
    ).toBe(true);
  });

  it('still refuses when the current leg is stale, whatever the new flag says', () => {
    for (const flag of [false, true]) {
      expect(
        shouldReusePersistedRoleResolution(
          H,
          {
            current: { inputHash: 'stale000000000000' },
            target: { inputHash: H },
            questionnaireTarget: { inputHash: H },
          } as never,
          true,
          flag,
        ),
      ).toBe(false);
    }
  });
});
