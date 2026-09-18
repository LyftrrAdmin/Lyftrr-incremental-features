export type UserRoleType = 'riser' | 'lifter' | 'both';

/**
 * Merges a requested role onto a user's current one — additive only, never
 * drops an existing role (a Riser adding Lifter becomes 'both', not 'lifter').
 * Shared by the Add-a-Role route (recording the *request*) and onboarding's
 * completion functions (recording the *fact* the added role's application
 * actually finished) — see onboarding.service.ts's completeRiserOnboarding /
 * completeLifterOnboarding for why user_type itself is only ever persisted at
 * the latter, never the former.
 */
export function mergeRole(current: UserRoleType, requested: UserRoleType): UserRoleType {
  if (requested === 'both' || current === 'both' || current === requested) {
    return requested === 'both' ? 'both' : current;
  }
  return 'both';
}
