import { z } from 'zod';
import { REDIRECT_PATHS } from '@lyftrr/constants';

export const OAuthProviderSchema = z.enum(['google', 'linkedin', 'apple']);
export type OAuthProvider = z.infer<typeof OAuthProviderSchema>;

export const PlanTierSchema = z.enum(['discover', 'rise', 'accelerate']);
export type PlanTier = z.infer<typeof PlanTierSchema>;

export const UserTypeAuthSchema = z.enum(['riser', 'lifter', 'both']);
export type UserTypeAuth = z.infer<typeof UserTypeAuthSchema>;

export const AuthFailureReasonSchema = z.enum([
  'provider_error',
  'state_mismatch',
  'rate_limited',
  'network_error',
  'user_cancelled',
]);
export type AuthFailureReason = z.infer<typeof AuthFailureReasonSchema>;

export const AuthCallbackQuerySchema = z.object({
  code:     z.string().min(1),
  state:    z.string().min(1),
  provider: OAuthProviderSchema,
});
export type AuthCallbackQuery = z.infer<typeof AuthCallbackQuerySchema>;

export const AuthCallbackOutcomeSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome:    z.literal('new_user'),
    redirectTo: z.literal('/onboarding'),
    planTier:   PlanTierSchema.optional(),
  }),
  z.object({
    outcome:    z.literal('returning_user'),
    redirectTo: z.union([z.literal(REDIRECT_PATHS.RISER_HOME), z.literal(REDIRECT_PATHS.LIFTER_HOME)]),
    userType:   UserTypeAuthSchema,
  }),
  z.object({
    outcome:    z.literal('resume_onboarding'),
    redirectTo: z.string(),
  }),
  z.object({
    outcome:         z.literal('dedup_collision'),
    redirectTo:      z.literal('/auth/link-account'),
    pendingProvider: OAuthProviderSchema,
  }),
  z.object({
    outcome:    z.literal('upgrade_required'),
    redirectTo: z.literal('/upgrade'),
    planTier:   PlanTierSchema,
  }),
  z.object({
    outcome:    z.literal('error'),
    redirectTo: z.literal('/auth/error'),
    reason:     AuthFailureReasonSchema,
  }),
]);
export type AuthCallbackOutcome = z.infer<typeof AuthCallbackOutcomeSchema>;

export const LinkAccountConfirmRequestSchema = z.object({
  state: z.string().min(1),
});
export type LinkAccountConfirmRequest = z.infer<typeof LinkAccountConfirmRequestSchema>;

export const LinkAccountConfirmResponseSchema = z.object({
  success:        z.literal(true),
  linkedProvider: OAuthProviderSchema,
  redirectTo:     z.union([z.literal(REDIRECT_PATHS.RISER_HOME), z.literal(REDIRECT_PATHS.LIFTER_HOME)]),
});
export type LinkAccountConfirmResponse = z.infer<typeof LinkAccountConfirmResponseSchema>;

export const AuthStatusResponseSchema = z.object({
  authenticated:      z.boolean(),
  userType:           UserTypeAuthSchema.optional(),
  onboardingComplete: z.boolean().optional(),
  planTier:           PlanTierSchema.optional(),
});
export type AuthStatusResponse = z.infer<typeof AuthStatusResponseSchema>;

export const AuthErrorResponseSchema = z.object({
  success: z.literal(false),
  error:   z.string(),
  code:    z.enum([
    'RATE_LIMITED',
    'STATE_MISMATCH',
    'PROVIDER_ERROR',
    'DUPLICATE_LINK',
    'INTERNAL_ERROR',
  ]),
  retryAfterSeconds: z.number().optional(),
});
export type AuthErrorResponse = z.infer<typeof AuthErrorResponseSchema>;
