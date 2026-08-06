import { describe, expect, it, vi, beforeEach } from 'vitest';

const USER_UUID = '550e8400-e29b-41d4-a716-446655440000';

const { mockGetDb } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));

import {
  ANONYMOUS_DISPLAY_NAME,
  canViewProfile,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_PRIVACY_SETTINGS,
  getUserSettings,
  patchUserSettings,
  resetUserSettingsToDefaults,
  resolvePublicDisplayName,
  UserSettingsNotFoundError,
} from '../user-settings.service';

function makeSelectChain(result: unknown[]) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue(result),
      }),
    }),
  };
}

describe('user-settings helpers', () => {
  it('resolves public display name when showRealName is false', () => {
    expect(resolvePublicDisplayName('Priya Kapoor', false)).toBe(ANONYMOUS_DISPLAY_NAME);
    expect(resolvePublicDisplayName('Priya Kapoor', true)).toBe('Priya Kapoor');
  });

  it('allows owner to view hidden profiles', () => {
    const privacy = { ...DEFAULT_PRIVACY_SETTINGS, profileVisibility: 'hidden' as const };
    expect(
      canViewProfile(privacy, { userId: USER_UUID, isAuthenticated: true }, USER_UUID),
    ).toBe(true);
  });

  it('blocks non-owner viewers for hidden profiles', () => {
    const privacy = { ...DEFAULT_PRIVACY_SETTINGS, profileVisibility: 'hidden' as const };
    expect(
      canViewProfile(
        privacy,
        { userId: 'other-user', isAuthenticated: true },
        USER_UUID,
      ),
    ).toBe(false);
  });

  it('requires authentication for members visibility', () => {
    const privacy = { ...DEFAULT_PRIVACY_SETTINGS, profileVisibility: 'members' as const };
    expect(
      canViewProfile(privacy, { userId: null, isAuthenticated: false }, USER_UUID),
    ).toBe(false);
    expect(
      canViewProfile(
        privacy,
        { userId: 'viewer', isAuthenticated: true },
        USER_UUID,
      ),
    ).toBe(true);
  });

  it('allows anonymous viewers for public visibility', () => {
    const privacy = { ...DEFAULT_PRIVACY_SETTINGS, profileVisibility: 'public' as const };
    expect(
      canViewProfile(privacy, { userId: null, isAuthenticated: false }, USER_UUID),
    ).toBe(true);
  });
});

describe('getUserSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns defaults when no settings row exists', async () => {
    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([{ id: USER_UUID }]))
      .mockReturnValueOnce(makeSelectChain([]));
    mockGetDb.mockReturnValue({ select });

    const result = await getUserSettings(USER_UUID);
    expect(result).toEqual({
      notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
      privacySettings: DEFAULT_PRIVACY_SETTINGS,
    });
  });

  it('returns null when the user does not exist', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(makeSelectChain([])),
    });
    const result = await getUserSettings(USER_UUID);
    expect(result).toBeNull();
  });
});

describe('patchUserSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('merges partial channel updates without wiping sibling fields', async () => {
    const existingRow = {
      user_id: USER_UUID,
      notification_prefs: DEFAULT_NOTIFICATION_PREFS,
      profile_visibility: 'members' as const,
      searchable_by_email: true,
      show_real_name: true,
      created_at: new Date(),
      updated_at: new Date(),
    };

    const update = vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    });
    const insert = vi.fn();

    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([{ id: USER_UUID }]))
      .mockReturnValueOnce(makeSelectChain([existingRow]));

    mockGetDb.mockReturnValue({ select, update, insert });

    const result = await patchUserSettings(USER_UUID, {
      notificationPrefs: { sessionReminders: { push: false } },
    });

    expect(result.notificationPrefs.sessionReminders).toEqual({
      push: false,
      inApp: true,
      email: true,
    });
    expect(result.notificationPrefs.systemAlerts).toEqual({
      push: true,
      inApp: true,
      email: true,
    });
    expect(update).toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('inserts a row when patching a user without settings', async () => {
    const insert = vi.fn().mockReturnValue({
      values: vi.fn().mockResolvedValue(undefined),
    });
    const update = vi.fn();

    const select = vi
      .fn()
      .mockReturnValueOnce(makeSelectChain([{ id: USER_UUID }]))
      .mockReturnValueOnce(makeSelectChain([]));

    mockGetDb.mockReturnValue({ select, update, insert });

    const result = await patchUserSettings(USER_UUID, {
      privacySettings: { profileVisibility: 'hidden' },
    });

    expect(result.privacySettings.profileVisibility).toBe('hidden');
    expect(insert).toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('throws when the user does not exist', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue(makeSelectChain([])),
    });

    await expect(
      patchUserSettings(USER_UUID, { privacySettings: { showRealName: false } }),
    ).rejects.toBeInstanceOf(UserSettingsNotFoundError);
  });
});

describe('resetUserSettingsToDefaults', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('updates an existing settings row to defaults', async () => {
    const returning = vi.fn().mockResolvedValue([{ userId: USER_UUID }]);
    const where = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where });
    const update = vi.fn().mockReturnValue({ set });
    const insert = vi.fn();

    mockGetDb.mockReturnValue({ update, insert });

    await resetUserSettingsToDefaults(mockGetDb(), USER_UUID);

    expect(update).toHaveBeenCalled();
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        notification_prefs: DEFAULT_NOTIFICATION_PREFS,
        profile_visibility: DEFAULT_PRIVACY_SETTINGS.profileVisibility,
      }),
    );
    expect(insert).not.toHaveBeenCalled();
  });

  it('inserts defaults when no settings row exists', async () => {
    const returning = vi.fn().mockResolvedValue([]);
    const where = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where });
    const update = vi.fn().mockReturnValue({ set });
    const values = vi.fn().mockReturnValue({
      onConflictDoNothing: vi.fn().mockResolvedValue(undefined),
    });
    const insert = vi.fn().mockReturnValue({ values });

    mockGetDb.mockReturnValue({ update, insert });

    await resetUserSettingsToDefaults(mockGetDb(), USER_UUID);

    expect(update).toHaveBeenCalled();
    expect(insert).toHaveBeenCalled();
  });
});
