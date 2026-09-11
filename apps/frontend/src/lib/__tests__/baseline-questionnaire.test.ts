import { describe, expect, it } from 'vitest';
import {
  BASELINE_SITTING_QUESTION_CAP,
  baselineCappedCopy,
  baselineCurrentFallbackCopy,
  baselineOriginCopy,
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

describe('baselineOriginCopy', () => {
  it('explains a goal-role skill in terms of the goal', () => {
    const copy = baselineOriginCopy('target', 'Engineering Manager');
    expect(copy).toContain('Engineering Manager');
    expect(copy).toContain('ready for');
  });

  it('credits what the Riser already does when the skill is shared', () => {
    // The point of tagging a collision `shared`: being asked about something you
    // do every day reads as the product not knowing you, unless it says why.
    const copy = baselineOriginCopy('shared', 'Engineering Manager');
    expect(copy).toContain('already do this');
    expect(copy).toContain('higher bar');
  });

  it('frames a current-role foundation as something the goal builds on', () => {
    const copy = baselineOriginCopy('current', 'Staff Engineer');
    expect(copy).toContain('foundation');
    expect(copy).toContain('Staff Engineer');
  });

  it('says nothing when the backend omits the origin', () => {
    // i.e. the feature is off, or the backend predates it. The page must render
    // exactly as it does today rather than showing a half-built sentence.
    expect(baselineOriginCopy(undefined, 'Engineering Manager')).toBeNull();
  });

  it('says nothing when there is no goal title to name', () => {
    for (const title of [null, undefined, '   ']) {
      expect(baselineOriginCopy('target', title)).toBeNull();
    }
  });
});

describe('baselineCurrentFallbackCopy', () => {
  it('says the check is about the current role, and why', () => {
    const copy = baselineCurrentFallbackCopy('current_fallback', 'General Counsel');
    expect(copy).toContain('General Counsel');
    expect(copy).toContain('current role');
  });

  it('still says which role the check is about when the goal title is missing', () => {
    const copy = baselineCurrentFallbackCopy('current_fallback', null);
    expect(copy).toBe('This check is about your current role.');
  });

  it('says nothing when the pool really came from the goal role', () => {
    expect(baselineCurrentFallbackCopy('target', 'General Counsel')).toBeNull();
    expect(baselineCurrentFallbackCopy(undefined, 'General Counsel')).toBeNull();
  });
});

describe('baselineCappedCopy', () => {
  it('counts what is left, and singularises', () => {
    expect(baselineCappedCopy(4)).toContain('4 more skills');
    expect(baselineCappedCopy(1)).toContain('1 more skill');
  });

  it('frames the pause as a score that already works, not unfinished business', () => {
    expect(baselineCappedCopy(4)).toContain('sharpen');
    expect(baselineCappedCopy(4)).not.toContain('incomplete');
  });

  it('has something to say even when the remainder is unknown', () => {
    // remainingCount is the planner's count beyond the first sitting, so it can
    // legitimately be 0 while the client has still paused.
    expect(baselineCappedCopy(0)).toBeTruthy();
    expect(baselineCappedCopy(0)).not.toContain('0 more');
  });

  it('caps a sitting at a number a person will actually finish', () => {
    expect(BASELINE_SITTING_QUESTION_CAP).toBe(8);
  });
});
