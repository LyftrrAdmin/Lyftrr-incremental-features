/**
 * Profile Pages API Contracts
 *
 * GET  /api/profile              — authenticated user's own profile (editable view)
 * PUT  /api/profile              — update own profile fields
 * POST /api/profile/avatar/upload-url — request a pre-signed GCS PUT URL for avatar upload
 * GET  /api/profile/:username    — public profile for any authenticated user (read-only)
 *
 * All endpoints require a valid Clerk session cookie. Return 401 if unauthenticated.
 * GET /api/profile/:username returns 404 if the username does not exist.
 * GET /api/profile/:username respects the owner's privacy settings (FR-022).
 *
 * All types MUST be added to libs/types/src/index.ts as Zod schemas.
 */

import type { SkillKey } from '../../../libs/constants/skills';

// ─── Availability ─────────────────────────────────────────────────────────────

export type Weekday =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

/** One availability slot in a Lifter's weekly schedule */
export interface AvailabilitySlot {
  day: Weekday;
  startTime: string; // HH:MM (24-hour)
  endTime: string;   // HH:MM (24-hour)
}

// ─── My Profile (editable) ────────────────────────────────────────────────────

/**
 * Response from GET /api/profile
 * Full profile of the authenticated user including edit-only fields.
 */
export interface MyProfileResponse {
  userId: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string;          // read-only, sourced from Clerk
  role: string;
  company: string;
  userType: 'riser' | 'lifter' | 'dual';
  avatarUrl: string | null;
  bio: string | null;     // max 500 chars
  currentSkills: SkillKey[];
  skillsToDevelop: SkillKey[];
  // Lifter / Dual only — null for pure Riser
  expertiseAreas: SkillKey[] | null;
  availability: AvailabilitySlot[] | null;
  verificationStatus: 'approved' | 'pending' | 'rejected' | 'not_submitted' | null;
  totalSessions: number | null;   // completed sessions (Lifter/Dual) or null
  livesImpacted: number | null;   // distinct Risers helped (Lifter/Dual) or null
  // Gamification fields
  currentXp: number;
  currentLevel: number;
  streakDays: number;
}

/** Request body for PUT /api/profile */
export interface UpdateProfileRequest {
  firstName?: string;
  lastName?: string;
  role?: string;
  company?: string;
  bio?: string;                       // max 500 chars
  currentSkills?: SkillKey[];
  skillsToDevelop?: SkillKey[];
  // Lifter / Dual only
  expertiseAreas?: SkillKey[];
  availability?: AvailabilitySlot[];
  avatarUrl?: string;                 // set ONLY after successful GCS upload
}

/** Response from PUT /api/profile — updated fields echoed back */
export interface UpdateProfileResponse {
  success: true;
  profile: MyProfileResponse;
}

// ─── Avatar Upload ────────────────────────────────────────────────────────────

/** Request body for POST /api/profile/avatar/upload-url */
export interface AvatarUploadUrlRequest {
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSizeBytes: number; // max 5 MB (5_242_880 bytes) — backend validates
}

/**
 * Response from POST /api/profile/avatar/upload-url
 * Frontend must PUT the file to signedUrl with the matching Content-Type header.
 * After upload success, call PUT /api/profile with { avatarUrl: publicUrl }.
 */
export interface AvatarUploadUrlResponse {
  signedUrl: string;   // pre-signed GCS PUT URL, expires in 5 minutes
  publicUrl: string;   // the stable public URL to persist in profiles.avatar_url
}

// ─── Activity Feed ────────────────────────────────────────────────────────────

/** One entry in the My Profile activity feed */
export interface ActivityFeedItem {
  id: string;
  type: 'session_completed' | 'milestone_reached' | 'level_up' | 'badge_earned';
  description: string; // human-readable; no PII
  xpDelta: number | null;
  createdAt: string; // ISO 8601
}

/** Embedded in MyProfileResponse for the activity feed section */
export interface ActivityFeedResponse {
  items: ActivityFeedItem[]; // last 20, ordered by createdAt DESC
}

// ─── Achievement Badges ───────────────────────────────────────────────────────

/** One badge on the achievement shelf */
export interface UserBadge {
  badgeId: string;
  name: string;
  iconIdentifier: string; // maps to a badge icon in the design system
  earnedAt: string;       // ISO 8601
}

// ─── Public Profile ───────────────────────────────────────────────────────────

/**
 * Response from GET /api/profile/:username
 * Read-only view, filtered by the owner's privacy settings.
 * Fields the owner has hidden are omitted or null.
 */
export interface PublicProfileResponse {
  userId: string;
  username: string;
  firstName: string;
  lastName: string;
  role: string;
  company: string;
  userType: 'riser' | 'lifter' | 'dual';
  avatarUrl: string | null;
  bio: string | null;
  currentSkills: SkillKey[];
  // Stats — omitted (null) if owner hides them via privacy settings
  currentXp: number | null;
  streakDays: number | null;
  totalSessions: number | null;      // Lifter/Dual only
  // Lifter / Dual only — null for Riser or if hidden
  expertiseAreas: SkillKey[] | null;
  availability: AvailabilitySlot[] | null;
  verificationStatus: 'approved' | 'pending' | 'rejected' | 'not_submitted' | null;
  livesImpacted: number | null;
  // Achievement badges (always public)
  badges: UserBadge[];
  // Indicates visitor relationship with the owner
  isConnected: boolean; // true if viewer and owner share ≥1 completed session
  isOwnProfile: boolean; // always false — own profile redirects to /profile
  // Privacy gate: if owner is 'connections_only' and viewer is not connected
  limitedView: boolean; // true → only basic fields above are populated
}

// ─── HTTP error response ──────────────────────────────────────────────────────
// { success: false; error: string; code: 'UNAUTHORIZED' | 'NOT_FOUND' | 'VALIDATION_ERROR' | 'INTERNAL_ERROR' }
