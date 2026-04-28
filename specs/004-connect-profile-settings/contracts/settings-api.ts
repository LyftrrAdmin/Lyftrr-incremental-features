/**
 * Settings Page API Contracts
 *
 * GET  /api/settings                          — load all settings for the authenticated user
 * PUT  /api/settings/account                  — update account fields (name, username, avatar)
 * PUT  /api/settings/career                   — update career fields (Riser/Dual only)
 * PUT  /api/settings/expertise                — update expertise fields (Lifter/Dual only)
 * PUT  /api/settings/notifications            — update notification preferences
 * PUT  /api/settings/privacy                  — update privacy settings
 * GET  /api/settings/username/check           — check username availability (debounced, 300ms)
 * GET  /api/settings/plan                     — current plan + usage stats
 * GET  /api/data/export                       — download all user data as JSON
 * DELETE /api/data/account                    — hard-delete account + all PII
 * POST /api/data/consent/withdraw             — withdraw onboarding consent
 *
 * All endpoints require a valid Clerk session cookie. Return 401 if unauthenticated.
 * PUT /api/settings/career → 403 if user_type = 'lifter'.
 * PUT /api/settings/expertise → 403 if user_type = 'riser'.
 * Rate limits: username check 20 req/min; data export/delete 5 req/hour per user.
 *
 * All types MUST be added to libs/types/src/index.ts as Zod schemas.
 */

import type { SkillKey } from '../../../libs/constants/skills';
import type { AvailabilitySlot } from './profile-api';

// ─── Settings Load ────────────────────────────────────────────────────────────

/**
 * Response from GET /api/settings
 * Full settings snapshot for the page. Sections are conditionally populated.
 */
export interface SettingsResponse {
  account: AccountSettings;
  career: CareerSettings | null;         // null for pure Lifter
  expertise: ExpertiseSettings | null;   // null for pure Riser
  notifications: NotificationSettings;
  privacy: PrivacySettings;
  plan: PlanInfo;
}

// ─── Account Section ──────────────────────────────────────────────────────────

export interface AccountSettings {
  firstName: string;
  lastName: string;
  email: string;         // read-only; sourced from Clerk
  username: string;
  avatarUrl: string | null;
}

/** Request body for PUT /api/settings/account */
export interface UpdateAccountRequest {
  firstName?: string;
  lastName?: string;
  username?: string;     // server re-checks uniqueness before committing
  avatarUrl?: string;    // set only after successful GCS upload
}

export interface UpdateAccountResponse {
  success: true;
  account: AccountSettings;
}

// ─── Username Check ───────────────────────────────────────────────────────────

/** Response from GET /api/settings/username/check?username=<value> */
export interface UsernameCheckResponse {
  username: string;
  available: boolean;
}

// ─── Career Section (Riser / Dual) ───────────────────────────────────────────

export interface CareerSettings {
  currentRole: string;
  goalRole: string;
  currentSkills: SkillKey[];
  skillsToDevelop: SkillKey[];
}

/** Request body for PUT /api/settings/career */
export interface UpdateCareerRequest {
  currentRole?: string;
  goalRole?: string;
  currentSkills?: SkillKey[];
  skillsToDevelop?: SkillKey[];
}

export interface UpdateCareerResponse {
  success: true;
  career: CareerSettings;
}

// ─── Expertise Section (Lifter / Dual) ───────────────────────────────────────

export interface ExpertiseSettings {
  expertiseAreas: SkillKey[];
  bio: string | null;            // max 500 chars
  availability: AvailabilitySlot[];
}

/** Request body for PUT /api/settings/expertise */
export interface UpdateExpertiseRequest {
  expertiseAreas?: SkillKey[];
  bio?: string;
  availability?: AvailabilitySlot[];
}

export interface UpdateExpertiseResponse {
  success: true;
  expertise: ExpertiseSettings;
}

// ─── Notifications Section ────────────────────────────────────────────────────

export interface NotificationSettings {
  sessionReminders: boolean;
  progressUpdates: boolean;
  matchSuggestions: boolean;
  platformAnnouncements: boolean;
  quietHoursStart: string | null;  // HH:MM (24-hour) or null
  quietHoursEnd: string | null;    // HH:MM (24-hour) or null
  digestPreference: 'immediate' | 'daily' | 'weekly';
}

/** Request body for PUT /api/settings/notifications */
export interface UpdateNotificationsRequest {
  sessionReminders?: boolean;
  progressUpdates?: boolean;
  matchSuggestions?: boolean;
  platformAnnouncements?: boolean;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
  digestPreference?: 'immediate' | 'daily' | 'weekly';
}

export interface UpdateNotificationsResponse {
  success: true;
  notifications: NotificationSettings;
}

// ─── Privacy Section ──────────────────────────────────────────────────────────

export interface PrivacySettings {
  profileVisibility: 'public' | 'connections_only';
  showXp: boolean;
  showStreak: boolean;
  showSessionsCount: boolean;
  showValueCreated: boolean;
}

/** Request body for PUT /api/settings/privacy */
export interface UpdatePrivacyRequest {
  profileVisibility?: 'public' | 'connections_only';
  showXp?: boolean;
  showStreak?: boolean;
  showSessionsCount?: boolean;
  showValueCreated?: boolean;
}

export interface UpdatePrivacyResponse {
  success: true;
  privacy: PrivacySettings;
}

// ─── Plan & Billing (Sprint 4 read-only stub) ─────────────────────────────────

export interface PlanInfo {
  tier: 'free' | 'pro' | 'pro_plus';
  sessionsThisMonth: number;  /** COUNT of completed sessions in the current calendar month */
  storageUsedBytes: number;
  upgradeCtaUrl: string | null; // null in Sprint 4 (Razorpay not yet integrated)
}

/** Response from GET /api/settings/plan */
export type PlanResponse = PlanInfo;

// ─── Data Export ──────────────────────────────────────────────────────────────

/**
 * Response from GET /api/data/export
 * Returns application/json with Content-Disposition: attachment; filename="lyftrr-data-export.json"
 * Synchronous in Sprint 4 (user waits on page).
 */
export interface DataExportPayload {
  exportedAt: string; // ISO 8601
  profile: {
    userId: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string;
    role: string;
    company: string;
    bio: string | null;
    currentSkills: SkillKey[];
    skillsToDevelop: SkillKey[];
    expertiseAreas: SkillKey[] | null;
    availability: AvailabilitySlot[] | null;
    avatarUrl: string | null;
    createdAt: string;
  };
  consentRecords: Array<{
    id: string;
    purpose: string;
    givenAt: string;
    withdrawnAt: string | null;
  }>;
  sessions: Array<{
    id: string;
    status: string;
    scheduledAt: string;
    completedAt: string | null;
    // counterparty fields anonymised if shared session
    counterpartyName: string; // "Deleted User" if counterparty deleted their account
    sessionValueInr: number;
    notes: string | null;
  }>;
  activityFeed: Array<{
    id: string;
    type: string;
    description: string;
    xpDelta: number | null;
    createdAt: string;
  }>;
}

// ─── Account Deletion ─────────────────────────────────────────────────────────

/**
 * Request body for DELETE /api/data/account
 * User must type their email address as the confirmation phrase.
 */
export interface DeleteAccountRequest {
  confirmationEmail: string; // must exactly match the authenticated user's email
}

export interface DeleteAccountResponse {
  success: true;
  message: string; // "Your account has been deleted. Goodbye."
}

// ─── Consent Withdrawal ───────────────────────────────────────────────────────

/** Response from POST /api/data/consent/withdraw */
export interface WithdrawConsentResponse {
  success: true;
  withdrawnAt: string; // ISO 8601
}

// ─── HTTP error response ──────────────────────────────────────────────────────
// { success: false; error: string; code: 'UNAUTHORIZED' | 'FORBIDDEN' | 'CONFLICT' | 'VALIDATION_ERROR' | 'BLOCKED' | 'INTERNAL_ERROR' }
// BLOCKED is returned when account deletion is attempted with active/pending sessions (FR-035).
