import { describe, expect, it, vi, beforeEach } from 'vitest';

const USER_UUID = '550e8400-e29b-41d4-a716-446655440000';

const mockUser = {
  id: USER_UUID,
  clerk_id: 'clerk_1',
  email: 'priya@example.com',
  name: 'Priya Kapoor',
  avatar_url: null,
  user_type: 'riser' as const,
  plan: 'rise',
  is_admin: false,
  org_id: null,
  enterprise_tier: null,
  created_at: new Date(),
  updated_at: new Date(),
};

const mockProfile = {
  user_id: USER_UUID,
  bio: 'Bio text',
  linkedin_url: null,
  current_role: 'Product Manager',
  current_company: 'Swiggy',
  years_experience: '3-5' as const,
  skills: ['product_strategy', 'user_research', 'agile_scrum'],
  goals: [],
  target_role: 'Senior Product Manager',
  target_timeline: null,
  career_ambition: 'Lead a team of PMs',
  industry: 'Technology',
  professional_function: 'Product Management',
  resume_parsed: false,
  expertise_areas: [],
  key_achievements: 'Led migration of 3 legacy systems',
  who_do_you_help: [],
  mentoring_years_experience: null,
  certifications: [{ name: 'PMP', issuer: 'PMI', year: 2020 }],
  riser_draft: null,
  riser_draft_step: null,
  lifter_draft: null,
  lifter_draft_step: null,
  draft_last_updated: null,
};

const { mockGetDb, mockValidateProfileSkillKeys } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
  mockValidateProfileSkillKeys: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));

vi.mock('../skills-validation.service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../skills-validation.service')>();
  return {
    ...actual,
    validateProfileSkillKeys: mockValidateProfileSkillKeys,
  };
});

// getUserProfile now also computes totalSessions (a db.select({n: count()})
// call) and roiPublicInr (via getRoi) — neither existed when this file's
// mocks were originally written. Stub getRoi directly (null = no ROI data,
// matching every existing test's implicit expectation) rather than mocking
// its own DB calls; the session-count query is covered by countChain below.
vi.mock('../roi.service', () => ({ getRoi: vi.fn().mockResolvedValue(null) }));

import {
  findForbiddenPatchKeys,
  getAllowedPatchKeys,
  getUserProfile,
  patchUserProfile,
  RoleFieldForbiddenError,
  UserProfileNotFoundError,
} from '../user-profile.service';

function selectChain(rows: unknown[]) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue(rows),
      }),
    }),
  };
}

// getUserProfile's session-count query (db.select({n: count()}).from(sessions)
// .where(...)) has no .limit() step — resolves directly off .where().
function countChain(rows: unknown[]) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(rows),
    }),
  };
}

describe('getUserProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when the user does not exist', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([])),
    });

    const result = await getUserProfile(USER_UUID);
    expect(result).toBeNull();
  });

  it('maps user and profile fields to the response shape', async () => {
    mockGetDb.mockReturnValue({
      select: vi
        .fn()
        .mockReturnValueOnce(selectChain([mockUser]))
        .mockReturnValueOnce(selectChain([mockProfile]))
        .mockReturnValueOnce(countChain([{ n: 2 }])),
    });

    const result = await getUserProfile(USER_UUID);
    expect(result).toEqual({
      userId: USER_UUID,
      userType: 'riser',
      name: 'Priya Kapoor',
      photoUrl: null,
      bio: 'Bio text',
      currentRole: 'Product Manager',
      currentCompany: 'Swiggy',
      yearsExperience: '3-5',
      skills: ['product_strategy', 'user_research', 'agile_scrum'],
      expertiseAreas: [],
      keyAchievements: 'Led migration of 3 legacy systems',
      whoDoYouHelp: [],
      mentoringYearsExperience: null,
      industry: 'Technology',
      function: 'Product Management',
      targetRole: 'Senior Product Manager',
      targetTimeline: null,
      careerAmbition: 'Lead a team of PMs',
      phone: null,
      dateOfBirth: null,
      gender: null,
      linkedinUrl: null,
      certifications: [{ name: 'PMP', issuer: 'PMI', year: 2020 }],
      languages: [],
      resolvedCurrentLevelId: null,
      resolvedTargetLevelId: null,
      totalSessions: 2,
      roiPublicInr: null,
      roleResolution: undefined,
      isDeleteEnabled: true,
      isResetEnabled: false,
    });
  });

  it('returns empty defaults when no profile row exists', async () => {
    mockGetDb.mockReturnValue({
      select: vi
        .fn()
        .mockReturnValueOnce(selectChain([mockUser]))
        .mockReturnValueOnce(selectChain([]))
        .mockReturnValueOnce(countChain([])),
    });

    const result = await getUserProfile(USER_UUID);
    expect(result).toMatchObject({
      userId: USER_UUID,
      name: 'Priya Kapoor',
      bio: null,
      yearsExperience: null,
      skills: [],
      expertiseAreas: [],
      keyAchievements: null,
      certifications: [],
    });
  });
});

describe('patchUserProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws UserProfileNotFoundError when the user does not exist', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(selectChain([])),
    });

    await expect(
      patchUserProfile(USER_UUID, { bio: 'New bio' }),
    ).rejects.toBeInstanceOf(UserProfileNotFoundError);
  });

  it('updates only provided user and profile fields', async () => {
    const setCalls: unknown[] = [];
    const txUpdate = vi.fn().mockReturnValue({
      set: vi.fn((values: unknown) => {
        setCalls.push(values);
        return { where: vi.fn().mockResolvedValue(undefined) };
      }),
    });

    mockGetDb.mockReturnValue({
      select: vi
        .fn()
        .mockReturnValueOnce(selectChain([mockUser]))
        .mockReturnValueOnce(selectChain([mockUser]))
        .mockReturnValueOnce(selectChain([mockProfile]))
        .mockReturnValueOnce(countChain([])),
      transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) => {
        await fn({
          select: vi.fn().mockReturnValue(
            selectChain([{ userId: USER_UUID }]),
          ),
          update: txUpdate,
        });
      }),
    });

    const result = await patchUserProfile(USER_UUID, {
      name: 'Priya K.',
      bio: 'Updated bio',
    });

    expect(txUpdate).toHaveBeenCalledTimes(2);
    expect(setCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Priya K.' }),
        expect.objectContaining({ bio: 'Updated bio' }),
      ]),
    );
    expect(result).toMatchObject({
      userId: USER_UUID,
      name: 'Priya Kapoor',
      bio: 'Bio text',
    });
  });

  it('validates skills when the skills field is provided', async () => {
    mockValidateProfileSkillKeys.mockResolvedValueOnce([
      'product_strategy',
      'sql',
      'agile_scrum',
    ]);

    const profileUpdate = vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    });

    mockGetDb.mockReturnValue({
      select: vi
        .fn()
        .mockReturnValueOnce(selectChain([mockUser]))
        .mockReturnValueOnce(selectChain([mockUser]))
        .mockReturnValueOnce(selectChain([mockProfile]))
        .mockReturnValueOnce(countChain([])),
      transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) => {
        await fn({
          select: vi.fn().mockReturnValue(
            selectChain([{ userId: USER_UUID }]),
          ),
          update: vi.fn().mockReturnValue(profileUpdate()),
          insert: vi.fn(),
        });
      }),
    });

    await patchUserProfile(USER_UUID, {
      skills: ['product_strategy', 'sql', 'agile_scrum'],
    });

    expect(mockValidateProfileSkillKeys).toHaveBeenCalledWith(
      expect.anything(),
      ['product_strategy', 'sql', 'agile_scrum'],
      { minCount: 3 },
    );
  });

  it('rejects lifter-only fields for a riser', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValueOnce(selectChain([mockUser])),
    });

    await expect(
      patchUserProfile(USER_UUID, { expertiseAreas: ['data_pm'] }),
    ).rejects.toBeInstanceOf(RoleFieldForbiddenError);
    expect(mockValidateProfileSkillKeys).not.toHaveBeenCalled();
  });

  it('rejects riser-only fields for a lifter', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValueOnce(selectChain([{ ...mockUser, user_type: 'lifter' }])),
    });

    await expect(
      patchUserProfile(USER_UUID, { targetRole: 'Senior PM' }),
    ).rejects.toBeInstanceOf(RoleFieldForbiddenError);
  });

  it('allows both role fields for a both user', async () => {
    const lifterBothUser = { ...mockUser, user_type: 'both' as const };
    mockValidateProfileSkillKeys
      .mockResolvedValueOnce(['data_pm'])
      .mockResolvedValueOnce(['product_strategy', 'user_research', 'agile_scrum']);

    const txUpdate = vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    });

    mockGetDb.mockReturnValue({
      select: vi
        .fn()
        .mockReturnValueOnce(selectChain([lifterBothUser]))
        .mockReturnValueOnce(selectChain([lifterBothUser]))
        .mockReturnValueOnce(selectChain([mockProfile]))
        .mockReturnValueOnce(countChain([])),
      transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) => {
        await fn({
          select: vi.fn().mockReturnValue(
            selectChain([{ userId: USER_UUID }]),
          ),
          update: txUpdate,
        });
      }),
    });

    await patchUserProfile(USER_UUID, {
      expertiseAreas: ['data_pm'],
      skills: ['product_strategy', 'user_research', 'agile_scrum'],
    });

    expect(txUpdate).toHaveBeenCalled();
  });
});

describe('getAllowedPatchKeys', () => {
  it('scopes editable fields by role', () => {
    expect(getAllowedPatchKeys('riser')).toEqual(
      new Set([
        'name', 'photoUrl', 'bio', 'currentRole', 'currentCompany',
        'yearsExperience', 'industry', 'phone', 'dateOfBirth', 'gender', 'linkedinUrl',
        'languages',
        'skills', 'function', 'targetRole', 'targetTimeline', 'careerAmbition',
      ]),
    );
    expect(getAllowedPatchKeys('lifter')).toEqual(
      new Set([
        'name', 'photoUrl', 'bio', 'currentRole', 'currentCompany',
        'yearsExperience', 'industry', 'phone', 'dateOfBirth', 'gender', 'linkedinUrl',
        'languages',
        'keyAchievements', 'certifications', 'expertiseAreas',
        'whoDoYouHelp', 'mentoringYearsExperience',
      ]),
    );
    expect(findForbiddenPatchKeys('riser', { skills: ['sql'] })).toEqual([]);
    expect(findForbiddenPatchKeys('riser', { expertiseAreas: ['data_pm'] })).toEqual([
      'expertiseAreas',
    ]);
  });
});
