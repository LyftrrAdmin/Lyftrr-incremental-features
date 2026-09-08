import { describe, expect, it } from 'vitest';
import {
  baselineRoleMapDraftCopy,
  baselineUnavailableCopy,
} from '../baseline-questionnaire';

describe('baselineUnavailableCopy', () => {
  it('names the real problem when the role could not be resolved', () => {
    const copy = baselineUnavailableCopy('unresolved_role');
    expect(copy.message).toContain("couldn't recognise your current role");
    expect(copy.fixHref).toBe('/dashboardprofile');
    expect(copy.fixLabel).toBeTruthy();
  });

  it.each(['no_expected_skills', 'ai_unavailable', 'empty_plan', 'anchor_timeout'])(
    'keeps the generic message for %s',
    (reason) => {
      const copy = baselineUnavailableCopy(reason);
      expect(copy.message).toContain("couldn't generate a skill check");
      expect(copy.fixHref).toBeNull();
    },
  );

  it('degrades to the generic message for an unknown or missing reason', () => {
    // The backend union is additive: a newer backend must not break this page.
    for (const reason of [undefined, null, 'a_reason_that_does_not_exist_yet']) {
      const copy = baselineUnavailableCopy(reason);
      expect(copy.message).toContain("couldn't generate a skill check");
      expect(copy.fixHref).toBeNull();
    }
  });
});

describe('baselineRoleMapDraftCopy', () => {
  it('names the role when the backend flagged the map as a draft', () => {
    const copy = baselineRoleMapDraftCopy(true, 'Junior Legal Associate');
    expect(copy).toContain('Junior Legal Associate');
    expect(copy).toContain('drafted one');
    // Not the unresolved_role failure copy — this questionnaire works.
    expect(copy).not.toContain("couldn't");
  });

  it('falls back to a generic subject when there is no role title', () => {
    expect(baselineRoleMapDraftCopy(true, null)).toContain('this role');
    expect(baselineRoleMapDraftCopy(true, '   ')).toContain('this role');
  });

  it('says nothing for a curated role, or for a backend that omits the flag', () => {
    // The notice appears if and only if the flag is true.
    for (const flag of [false, undefined]) {
      expect(baselineRoleMapDraftCopy(flag, 'Software Engineer II')).toBeNull();
    }
  });
});
