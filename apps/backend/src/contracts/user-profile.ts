import { z } from 'zod';
import { EXPERIENCE_BANDS } from './connect';
import { MentoringExperienceBandSchema, WhoDoYouHelpSchema } from '@lyftrr/types';

export const certificationEntrySchema = z.object({
  name: z.string().min(1),
  issuer: z.string().optional(),
  year: z.number().int().optional(),
});

export const userTypeSchema = z.enum(['riser', 'lifter', 'both']);

export const userProfileResponseSchema = z.object({
  userId: z.string().uuid(),
  userType: userTypeSchema,
  name: z.string(),
  photoUrl: z.string().nullable(),
  bio: z.string().nullable(),
  currentRole: z.string().nullable(),
  currentCompany: z.string().nullable(),
  yearsExperience: z.enum(EXPERIENCE_BANDS).nullable(),
  skills: z.array(z.string()),
  expertiseAreas: z.array(z.string()),
  keyAchievements: z.string().nullable(),
  whoDoYouHelp: z.array(WhoDoYouHelpSchema),
  mentoringYearsExperience: MentoringExperienceBandSchema.nullable(),
  industry: z.string().nullable(),
  function: z.string().nullable(),
  targetRole: z.string().nullable(),
  targetTimeline: z.string().nullable(),
  careerAmbition: z.string().nullable(),
  phone: z.string().nullable(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  gender: z.string().nullable(),
  linkedinUrl: z.string().nullable(),
  languages: z.array(z.string()),
  certifications: z.array(certificationEntrySchema),
  resolvedCurrentLevelId: z.string().nullable().optional(),
  resolvedTargetLevelId: z.string().nullable().optional(),
  totalSessions: z.number().int().nonnegative(),
  // Career-value-unlocked total shown on the public profile card. Riser/both
  // only — null for a lifter-only user (ROI has no meaning on that side).
  roiPublicInr: z.number().int().nonnegative().nullable(),
  // Platform-wide kill switch (config.DELETE_ACCOUNT_ENABLED) for the
  // self-serve Delete Account control — clients must hide it entirely when false.
  isDeleteEnabled: z.boolean(),
  // Platform-wide kill switch (config.SELF_ACCOUNT_RESET_ENABLED) for the
  // self-serve Reset Account control — clients must hide it entirely when false.
  isResetEnabled: z.boolean(),
  roleResolution: z
    .object({
      current: z
        .object({
          levelId: z.string(),
          confidence: z.enum(['high', 'medium', 'low']),
          method: z.string(),
          score: z.number(),
          resolvedAt: z.string(),
        })
        .optional(),
      target: z
        .object({
          levelId: z.string(),
          confidence: z.enum(['high', 'medium', 'low']),
          method: z.string(),
          score: z.number(),
          resolvedAt: z.string(),
        })
        .optional(),
    })
    .optional(),
});

export const patchUserProfileRequestSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    photoUrl: z.string().nullable().optional(),
    bio: z.string().max(500).nullable().optional(),
    currentRole: z.string().max(200).nullable().optional(),
    currentCompany: z.string().max(200).nullable().optional(),
    yearsExperience: z.enum(EXPERIENCE_BANDS).nullable().optional(),
    skills: z.array(z.string()).optional(),
    expertiseAreas: z.array(z.string()).optional(),
    keyAchievements: z.string().max(1000).nullable().optional(),
    whoDoYouHelp: z.array(WhoDoYouHelpSchema).optional(),
    mentoringYearsExperience: MentoringExperienceBandSchema.nullable().optional(),
    industry: z.string().max(100).nullable().optional(),
    function: z.string().max(100).nullable().optional(),
    targetRole: z.string().max(200).nullable().optional(),
    targetTimeline: z.string().max(100).nullable().optional(),
    careerAmbition: z.string().max(500).nullable().optional(),
    certifications: z.array(certificationEntrySchema).optional(),
    phone: z
      .string()
      .trim()
      .max(20)
      .regex(/^\+?[0-9][0-9 -]{5,17}$/)
      .nullable()
      .optional(),
    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    gender: z.string().trim().max(40).nullable().optional(),
    linkedinUrl: z.string().trim().max(500).nullable().optional(),
    languages: z.array(z.string().max(40)).max(20).optional(),
  })
  .strict();

export type UserProfileResponse = z.infer<typeof userProfileResponseSchema>;
export type PatchUserProfileRequest = z.infer<
  typeof patchUserProfileRequestSchema
>;
