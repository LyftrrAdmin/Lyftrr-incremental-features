import { eq } from 'drizzle-orm';
import type { DrizzleDB } from '../db';
import { getDb } from '../db';
import { users, userSettings } from '../db/schema';
import type {
  ChannelPrefs,
  NotificationCategory,
  NotificationPrefs,
  PatchUserSettingsRequest,
  PrivacySettings,
  UserSettingsResponse,
} from '../contracts/user-settings';
import { NOTIFICATION_CATEGORIES } from '../contracts/user-settings';

export const ANONYMOUS_DISPLAY_NAME = 'Lyftrr Member';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  sessionReminders:  { push: true, inApp: true, email: true },
  trajectoryUpdates: { push: true, inApp: true, email: false },
  communityActivity: { push: false, inApp: true, email: false },
  systemAlerts:      { push: true, inApp: true, email: true },
};

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  profileVisibility: 'members',
  searchableByEmail: true,
  showRealName: true,
};

type UserSettingsRow = typeof userSettings.$inferSelect;

function mergeChannelPrefs(
  current: ChannelPrefs,
  patch: Partial<ChannelPrefs> | undefined,
): ChannelPrefs {
  if (!patch) return current;
  return {
    push:  patch.push  ?? current.push,
    inApp: patch.inApp ?? current.inApp,
    email: patch.email ?? current.email,
  };
}

function mergeNotificationPrefs(
  current: NotificationPrefs,
  patch: PatchUserSettingsRequest['notificationPrefs'],
): NotificationPrefs {
  if (!patch) return current;
  const merged = { ...current };
  for (const category of NOTIFICATION_CATEGORIES) {
    if (patch[category] !== undefined) {
      merged[category] = mergeChannelPrefs(current[category], patch[category]);
    }
  }
  return merged;
}

function mergePrivacySettings(
  current: PrivacySettings,
  patch: PatchUserSettingsRequest['privacySettings'],
): PrivacySettings {
  if (!patch) return current;
  return {
    profileVisibility: patch.profileVisibility ?? current.profileVisibility,
    searchableByEmail: patch.searchableByEmail ?? current.searchableByEmail,
    showRealName:        patch.showRealName        ?? current.showRealName,
  };
}

// Backfills the `email` channel (added after notification_prefs JSONB was first
// written) for any row saved before it existed — without this, an old stored
// row missing the key would fail userSettingsResponseSchema validation on read.
export function withEmailChannelBackfilled(stored: NotificationPrefs | null): NotificationPrefs {
  if (!stored) return DEFAULT_NOTIFICATION_PREFS;
  const result = { ...stored };
  for (const category of NOTIFICATION_CATEGORIES) {
    if (typeof result[category]?.email !== 'boolean') {
      result[category] = { ...result[category], email: DEFAULT_NOTIFICATION_PREFS[category].email };
    }
  }
  return result;
}

function mapRowToResponse(row: UserSettingsRow | null): UserSettingsResponse {
  return {
    notificationPrefs: withEmailChannelBackfilled(row?.notification_prefs ?? null),
    privacySettings: {
      profileVisibility:
        row?.profile_visibility ?? DEFAULT_PRIVACY_SETTINGS.profileVisibility,
      searchableByEmail:
        row?.searchable_by_email ?? DEFAULT_PRIVACY_SETTINGS.searchableByEmail,
      showRealName:
        row?.show_real_name ?? DEFAULT_PRIVACY_SETTINGS.showRealName,
    },
  };
}

export type PrivacyRowInput = {
  profile_visibility?: PrivacySettings['profileVisibility'] | null;
  profileVisibility?: PrivacySettings['profileVisibility'] | null;
  searchable_by_email?: boolean | null;
  searchableByEmail?: boolean | null;
  show_real_name?: boolean | null;
  showRealName?: boolean | null;
} | null;

export function privacyFromRow(row: PrivacyRowInput): PrivacySettings {
  if (!row) return DEFAULT_PRIVACY_SETTINGS;
  return {
    profileVisibility:
      row.profile_visibility ??
      row.profileVisibility ??
      DEFAULT_PRIVACY_SETTINGS.profileVisibility,
    searchableByEmail:
      row.searchable_by_email ??
      row.searchableByEmail ??
      DEFAULT_PRIVACY_SETTINGS.searchableByEmail,
    showRealName:
      row.show_real_name ??
      row.showRealName ??
      DEFAULT_PRIVACY_SETTINGS.showRealName,
  };
}

/** Public/list surfaces; session UIs may pass `showRealName: true` explicitly. */
export function resolvePublicDisplayName(
  realName: string,
  showRealName: boolean,
): string {
  return showRealName ? realName : ANONYMOUS_DISPLAY_NAME;
}

export type ProfileViewer = {
  userId: string | null;
  isAuthenticated: boolean;
};

/**
 * - public: any viewer (authenticated or not)
 * - members: authenticated platform users only
 * - hidden: owner only; non-owner direct links → 404
 */
export function canViewProfile(
  ownerPrivacy: PrivacySettings,
  viewer: ProfileViewer,
  ownerId: string,
): boolean {
  if (viewer.userId === ownerId) return true;
  if (ownerPrivacy.profileVisibility === 'hidden') return false;
  if (ownerPrivacy.profileVisibility === 'members') {
    return viewer.isAuthenticated;
  }
  return true;
}

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_MAX_SESSIONS_PER_WEEK = 2;

function defaultUserSettingsValues(userId: string) {
  return {
    user_id: userId,
    notification_prefs: DEFAULT_NOTIFICATION_PREFS,
    profile_visibility: DEFAULT_PRIVACY_SETTINGS.profileVisibility,
    searchable_by_email: DEFAULT_PRIVACY_SETTINGS.searchableByEmail,
    show_real_name: DEFAULT_PRIVACY_SETTINGS.showRealName,
    timezone: DEFAULT_TIMEZONE,
    max_sessions_per_week: DEFAULT_MAX_SESSIONS_PER_WEEK,
  };
}

export async function insertDefaultUserSettings(userId: string): Promise<void> {
  const db = getDb();
  await db
    .insert(userSettings)
    .values(defaultUserSettingsValues(userId))
    .onConflictDoNothing();
}

type UserSettingsDb = Pick<DrizzleDB, 'insert' | 'update'>;

/** Resets an existing row to defaults, or inserts one if missing. */
export async function resetUserSettingsToDefaults(
  database: UserSettingsDb,
  userId: string,
): Promise<void> {
  const now = new Date();
  const [updated] = await database
    .update(userSettings)
    .set({
      notification_prefs: DEFAULT_NOTIFICATION_PREFS,
      profile_visibility: DEFAULT_PRIVACY_SETTINGS.profileVisibility,
      searchable_by_email: DEFAULT_PRIVACY_SETTINGS.searchableByEmail,
      show_real_name: DEFAULT_PRIVACY_SETTINGS.showRealName,
      timezone: DEFAULT_TIMEZONE,
      max_sessions_per_week: DEFAULT_MAX_SESSIONS_PER_WEEK,
      updated_at: now,
    })
    .where(eq(userSettings.user_id, userId))
    .returning({ userId: userSettings.user_id });

  if (!updated) {
    await database
      .insert(userSettings)
      .values(defaultUserSettingsValues(userId))
      .onConflictDoNothing();
  }
}

export async function getUserSettings(
  userId: string,
): Promise<UserSettingsResponse | null> {
  const db = getDb();

  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) return null;

  const [row] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.user_id, userId))
    .limit(1);

  return mapRowToResponse(row ?? null);
}

export async function patchUserSettings(
  userId: string,
  patch: PatchUserSettingsRequest,
): Promise<UserSettingsResponse> {
  const db = getDb();

  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) {
    throw new UserSettingsNotFoundError();
  }

  const [existing] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.user_id, userId))
    .limit(1);

  const current = mapRowToResponse(existing ?? null);
  const nextNotificationPrefs = mergeNotificationPrefs(
    current.notificationPrefs,
    patch.notificationPrefs,
  );
  const nextPrivacySettings = mergePrivacySettings(
    current.privacySettings,
    patch.privacySettings,
  );

  const now = new Date();

  if (existing) {
    await db
      .update(userSettings)
      .set({
        notification_prefs: nextNotificationPrefs,
        profile_visibility: nextPrivacySettings.profileVisibility,
        searchable_by_email: nextPrivacySettings.searchableByEmail,
        show_real_name: nextPrivacySettings.showRealName,
        updated_at: now,
      })
      .where(eq(userSettings.user_id, userId));
  } else {
    await db.insert(userSettings).values({
      user_id: userId,
      notification_prefs: nextNotificationPrefs,
      profile_visibility: nextPrivacySettings.profileVisibility,
      searchable_by_email: nextPrivacySettings.searchableByEmail,
      show_real_name: nextPrivacySettings.showRealName,
      updated_at: now,
    });
  }

  return {
    notificationPrefs: nextNotificationPrefs,
    privacySettings: nextPrivacySettings,
  };
}

export async function shouldDeliverNotification(
  userId: string,
  category: NotificationCategory,
  channel: keyof ChannelPrefs,
): Promise<boolean> {
  const settings = await getUserSettings(userId);
  if (!settings) return false;
  return settings.notificationPrefs[category][channel];
}

export class UserSettingsNotFoundError extends Error {
  constructor() {
    super('user_not_found');
    this.name = 'UserSettingsNotFoundError';
  }
}
