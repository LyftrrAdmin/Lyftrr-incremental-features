import { z } from 'zod';

export const NOTIFICATION_CATEGORIES = [
  'sessionReminders',
  'trajectoryUpdates',
  'communityActivity',
  'systemAlerts',
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const channelPrefsSchema = z.object({
  push:  z.boolean(),
  inApp: z.boolean(),
  email: z.boolean(),
});

export const notificationPrefsSchema = z.object({
  sessionReminders:  channelPrefsSchema,
  trajectoryUpdates: channelPrefsSchema,
  communityActivity: channelPrefsSchema,
  systemAlerts:      channelPrefsSchema,
});

export const profileVisibilitySchema = z.enum(['public', 'members', 'hidden']);

export const privacySettingsSchema = z.object({
  profileVisibility: profileVisibilitySchema,
  searchableByEmail: z.boolean(),
  showRealName:        z.boolean(),
});

export const userSettingsResponseSchema = z.object({
  notificationPrefs: notificationPrefsSchema,
  privacySettings:   privacySettingsSchema,
});

const patchChannelPrefsSchema = z
  .object({
    push:  z.boolean().optional(),
    inApp: z.boolean().optional(),
    email: z.boolean().optional(),
  })
  .strict();

const patchNotificationPrefsSchema = z
  .object({
    sessionReminders:  patchChannelPrefsSchema.optional(),
    trajectoryUpdates: patchChannelPrefsSchema.optional(),
    communityActivity: patchChannelPrefsSchema.optional(),
    systemAlerts:      patchChannelPrefsSchema.optional(),
  })
  .strict();

const patchPrivacySettingsSchema = z
  .object({
    profileVisibility: profileVisibilitySchema.optional(),
    searchableByEmail: z.boolean().optional(),
    showRealName:        z.boolean().optional(),
  })
  .strict();

export const patchUserSettingsRequestSchema = z
  .object({
    notificationPrefs: patchNotificationPrefsSchema.optional(),
    privacySettings:   patchPrivacySettingsSchema.optional(),
  })
  .strict()
  .refine(
    (body) =>
      body.notificationPrefs !== undefined || body.privacySettings !== undefined,
    { message: 'at_least_one_field_required' },
  );

export type ChannelPrefs = z.infer<typeof channelPrefsSchema>;
export type NotificationPrefs = z.infer<typeof notificationPrefsSchema>;
export type PrivacySettings = z.infer<typeof privacySettingsSchema>;
export type UserSettingsResponse = z.infer<typeof userSettingsResponseSchema>;
export type PatchUserSettingsRequest = z.infer<typeof patchUserSettingsRequestSchema>;
