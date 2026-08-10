import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type NotificationCategory =
  | 'sessionReminders'
  | 'trajectoryUpdates'
  | 'communityActivity'
  | 'systemAlerts';

export type ProfileVisibility = 'public' | 'members' | 'hidden';

export interface ChannelPrefs {
  push: boolean;
  inApp: boolean;
  email: boolean;
}

export const CHANNEL_LABELS: Record<keyof ChannelPrefs, string> = {
  push: 'Push',
  inApp: 'In-app',
  email: 'Email',
};

export interface NotificationPrefs {
  sessionReminders: ChannelPrefs;
  trajectoryUpdates: ChannelPrefs;
  communityActivity: ChannelPrefs;
  systemAlerts: ChannelPrefs;
}

export interface PrivacySettings {
  profileVisibility: ProfileVisibility;
  searchableByEmail: boolean;
  showRealName: boolean;
}

export interface UserSettings {
  notificationPrefs: NotificationPrefs;
  privacySettings: PrivacySettings;
}

export type PatchUserSettings = {
  notificationPrefs?: Partial<{
    [K in NotificationCategory]: Partial<ChannelPrefs>;
  }>;
  privacySettings?: Partial<PrivacySettings>;
};

export const NOTIFICATION_LABELS: Record<NotificationCategory, string> = {
  sessionReminders: 'Session reminders',
  trajectoryUpdates: 'Trajectory updates',
  communityActivity: 'Community activity',
  systemAlerts: 'System alerts',
};

export const VISIBILITY_LABELS: Record<ProfileVisibility, string> = {
  public: 'Public — visible to everyone',
  members: 'Members — visible to Lyftrr users',
  hidden: 'Hidden — only you',
};

export async function fetchUserSettings(signal?: AbortSignal): Promise<UserSettings> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/me/settings`, {
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 404) throw new Error('user_not_found');
  if (!res.ok) throw new Error(`settings_${res.status}`);
  return res.json() as Promise<UserSettings>;
}

export async function patchUserSettings(body: PatchUserSettings): Promise<UserSettings> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/me/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 404) throw new Error('user_not_found');
  if (res.status === 422) throw new Error('validation_error');
  if (!res.ok) throw new Error(`settings_${res.status}`);
  return res.json() as Promise<UserSettings>;
}
