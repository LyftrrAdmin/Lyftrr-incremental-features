/**
 * Admin API Contract — Sprint 5
 * Admin verification queue — protected by is_admin flag.
 * All admin actions are audit-logged server-side.
 */

import type { LifterVerification, VerificationScoreBreakdown } from './verification-api';

// ─── Admin Queue Item ─────────────────────────────────────────────────────────

export interface AdminVerificationItem {
  verification: LifterVerification;
  lifter: AdminLifterProfile;
}

export interface AdminLifterProfile {
  userId: string;
  name: string;
  email: string; // visible to admin only — never in public-facing responses
  avatarUrl: string | null;
  bio: string | null;
  linkedinUrl: string | null;
  expertiseAreas: string[];
  yearsExperience: number | null;
  scoreBreakdown: VerificationScoreBreakdown;
}

// ─── Queue Response ───────────────────────────────────────────────────────────

// GET /api/admin/verification
export interface AdminVerificationQueueResponse {
  items: AdminVerificationItem[];
  total: number;
  pendingCount: number;
}

// ─── Admin Decision ───────────────────────────────────────────────────────────

export type AdminVerificationAction =
  | 'approve'
  | 'reject'
  | 'request_info';

// POST /api/admin/verification/:verificationId/decision
export interface AdminDecisionRequest {
  action: AdminVerificationAction;
  note?: string; // optional admin note; stored in audit_log metadata
}

export interface AdminDecisionResponse {
  verificationId: string;
  action: AdminVerificationAction;
  newStatus: 'approved' | 'rejected' | 'info_requested';
  auditLogId: string; // confirms the audit trail entry was written
}
