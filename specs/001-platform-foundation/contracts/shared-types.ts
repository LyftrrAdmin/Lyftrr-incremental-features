/**
 * Shared API types contract — libs/types/src/index.ts
 *
 * ALL request/response types used by both frontend and backend live here.
 * The backend validates incoming requests against Zod schemas derived from these types.
 * The frontend consumes the same types — no duplicated interface definitions (FR-012).
 *
 * Constitution Principle X: type drift between frontend and backend is a class of
 * silent bug this platform cannot afford.
 */

import { z } from 'zod';

// ─── Enums (shared constants live in libs/constants — these are type-level only) ───

export const UserTypeSchema = z.enum(['riser', 'lifter', 'both']);
export type UserType = z.infer<typeof UserTypeSchema>;

export const SessionStatusSchema = z.enum([
  'PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS',
  'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW',
]);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const ConsentPurposeSchema = z.enum(['onboarding', 'marketing', 'analytics']);
export type ConsentPurpose = z.infer<typeof ConsentPurposeSchema>;

export const VerificationStatusSchema = z.enum(['pending', 'approved', 'rejected']);
export type VerificationStatusState = z.infer<typeof VerificationStatusSchema>;

// ─── User ───────────────────────────────────────────────────────────────────────

export const UserSchema = z.object({
  id:             z.string().uuid(),
  clerkId:        z.string(),
  email:          z.string().email(),
  name:           z.string().min(1),
  avatarUrl:      z.string().url().nullable(),
  userType:       UserTypeSchema,
  orgId:          z.string().uuid().nullable(),
  enterpriseTier: z.string().nullable(),
  createdAt:      z.string().datetime(),
  updatedAt:      z.string().datetime(),
});
export type User = z.infer<typeof UserSchema>;

// ─── Profile ─────────────────────────────────────────────────────────────────────

export const ProfileSchema = z.object({
  userId:          z.string().uuid(),
  bio:             z.string().nullable(),
  linkedinUrl:     z.string().url().nullable(),
  currentRole:     z.string().nullable(),
  currentCompany:  z.string().nullable(),
  yearsExperience: z.number().int().nonnegative().nullable(),
  industry:        z.string().nullable(),
  skills:          z.array(z.string()).default([]),
  goals:           z.array(z.string()).default([]),
});
export type Profile = z.infer<typeof ProfileSchema>;

// ─── Session ─────────────────────────────────────────────────────────────────────

export const SessionSchema = z.object({
  id:          z.string().uuid(),
  riserId:     z.string().uuid(),
  lifterId:    z.string().uuid(),
  status:      SessionStatusSchema,
  topic:       z.string().min(1),
  scheduledAt: z.string().datetime().nullable(),
  videoRoomId: z.string().nullable(),
  createdAt:   z.string().datetime(),
});
export type SessionRecord = z.infer<typeof SessionSchema>;

// ─── Consent ─────────────────────────────────────────────────────────────────────

export const ConsentRecordSchema = z.object({
  id:                   z.string().uuid(),
  userId:               z.string().uuid(),
  purpose:              ConsentPurposeSchema,
  consentGiven:         z.boolean(),
  privacyNoticeVersion: z.string(),
  timestamp:            z.string().datetime(),
  withdrawnAt:          z.string().datetime().nullable(),
});
export type ConsentRecord = z.infer<typeof ConsentRecordSchema>;

// ─── Verification ────────────────────────────────────────────────────────────────

export const VerificationStatusRecordSchema = z.object({
  userId:     z.string().uuid(),
  status:     VerificationStatusSchema,
  score:      z.number().nullable(),
  reviewedAt: z.string().datetime().nullable(),
});
export type VerificationStatusRecord = z.infer<typeof VerificationStatusRecordSchema>;

// ─── API Response Wrapper ────────────────────────────────────────────────────────

export const ApiSuccessSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    success: z.literal(true),
    data: dataSchema,
  });

export const ApiErrorSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code:    z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export type ApiSuccess<T> = { success: true; data: T };
export type ApiError = z.infer<typeof ApiErrorSchema>;
export type ApiResponse<T> = ApiSuccess<T> | ApiError;
