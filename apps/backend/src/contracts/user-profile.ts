import { z } from 'zod';
import { EXPERIENCE_BANDS } from './connect';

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
  industry: z.string().nullable(),
  function: z.string().nullable(),
  targetRole: z.string().nullable(),
  targetTimeline: z.string().nullable(),
  careerAmbition: z.string().nullable(),
  certifications: z.array(certificationEntrySchema),
  resolvedCurrentLevelId: z.string().nullable().optional(),
  resolvedTargetLevelId: z.string().nullable().optional(),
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
    industry: z.string().max(100).nullable().optional(),
    function: z.string().max(100).nullable().optional(),
    targetRole: z.string().max(200).nullable().optional(),
    targetTimeline: z.string().max(100).nullable().optional(),
    careerAmbition: z.string().max(500).nullable().optional(),
    certifications: z.array(certificationEntrySchema).optional(),
  })
  .strict();

export type UserProfileResponse = z.infer<typeof userProfileResponseSchema>;
export type PatchUserProfileRequest = z.infer<
  typeof patchUserProfileRequestSchema
>;
