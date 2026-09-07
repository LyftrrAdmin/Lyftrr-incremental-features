import { config } from '../config';

/**
 * The approval fields to stamp on a brand-new or edited service offering —
 * shared by onboarding, POST /api/lifter/offerings, and PATCH
 * /api/lifter/offerings/:id so all three enforce the identical rule.
 * Real review (default): starts 'pending', invisible to Risers
 * (connect-lifters.service.ts gates on approval_status = 'approved') until an
 * admin approves it. REQUIRE_OFFERING_APPROVAL=false auto-approves instead.
 */
export function initialOfferingApprovalFields():
  | { approval_status: 'pending'; reviewed_at: null }
  | { approval_status: 'approved'; reviewed_at: Date } {
  return config.REQUIRE_OFFERING_APPROVAL
    ? { approval_status: 'pending', reviewed_at: null }
    : { approval_status: 'approved', reviewed_at: new Date() };
}
