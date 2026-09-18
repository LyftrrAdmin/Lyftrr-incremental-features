import { and, count, eq, or } from 'drizzle-orm';
import { getDb } from '../db';
import { profiles, sessions, users } from '../db/schema';
import type {
  PatchUserProfileRequest,
  UserProfileResponse,
} from '../contracts/user-profile';
import type { MentoringExperienceBand, WhoDoYouHelp } from '@lyftrr/types';
import {
  PROFILE_SKILLS_MIN,
  ProfileSkillValidationError,
  validateProfileSkillKeys,
} from './skills-validation.service';
import { scheduleRoleResolution } from '../workers/role-resolution.queue';
import type { RoleResolutionMeta } from '../db/schema/profiles';
import { getRoi } from './roi.service';
import { isAtLeastAge } from '../lib/age';
import { config } from '../config';

// Mirrors MIN_SIGNUP_AGE in user-provisioning.service.ts's signup age-gate.
const MIN_PROFILE_AGE = 18;

type ProfileRow = typeof profiles.$inferSelect;
type UserRow = typeof users.$inferSelect;
type UserType = UserRow['user_type'];

/** Editable by every role. */
const SHARED_PATCH_KEYS = [
  'name',
  'photoUrl',
  'bio',
  'currentRole',
  'currentCompany',
  'yearsExperience',
  'industry',
  'phone',
  'dateOfBirth',
  'gender',
  'linkedinUrl',
  'languages',
] as const satisfies readonly (keyof PatchUserProfileRequest)[];

/** Riser and both only. */
const RISER_PATCH_KEYS = [
  'skills',
  'function',
  'targetRole',
  'targetTimeline',
  'careerAmbition',
] as const satisfies readonly (keyof PatchUserProfileRequest)[];

/** Lifter and both only. */
const LIFTER_PATCH_KEYS = [
  'keyAchievements',
  'certifications',
  'expertiseAreas',
  'whoDoYouHelp',
  'mentoringYearsExperience',
] as const satisfies readonly (keyof PatchUserProfileRequest)[];

export function getAllowedPatchKeys(
  userType: UserType,
): Set<keyof PatchUserProfileRequest> {
  const allowed = new Set<keyof PatchUserProfileRequest>(SHARED_PATCH_KEYS);
  if (userType === 'riser' || userType === 'both') {
    for (const key of RISER_PATCH_KEYS) allowed.add(key);
  }
  if (userType === 'lifter' || userType === 'both') {
    for (const key of LIFTER_PATCH_KEYS) allowed.add(key);
  }
  return allowed;
}

export function findForbiddenPatchKeys(
  userType: UserType,
  patch: PatchUserProfileRequest,
): (keyof PatchUserProfileRequest)[] {
  const allowed = getAllowedPatchKeys(userType);
  return (Object.keys(patch) as (keyof PatchUserProfileRequest)[]).filter(
    (key) => !allowed.has(key),
  );
}

function mapRoleResolution(meta: RoleResolutionMeta | null | undefined) {
  if (!meta) return undefined;
  const mapLeg = (leg: NonNullable<RoleResolutionMeta['current']>) => ({
    levelId: leg.levelId,
    confidence: leg.confidence,
    method: leg.method,
    score: leg.score,
    resolvedAt: leg.resolvedAt,
  });
  return {
    current: meta.current ? mapLeg(meta.current) : undefined,
    target: meta.target ? mapLeg(meta.target) : undefined,
  };
}

function toIsoDate(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const yyyy = value.getUTCFullYear();
    const mm = String(value.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(value.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

function mapToResponse(
  user: UserRow,
  profile: ProfileRow | null,
  totalSessions: number,
  roiPublicInr: number | null,
): UserProfileResponse {
  const meta = profile?.role_resolution_meta as
    | RoleResolutionMeta
    | null
    | undefined;
  return {
    userId: user.id,
    userType: user.user_type,
    name: user.name,
    photoUrl: user.avatar_url ?? null,
    bio: profile?.bio ?? null,
    currentRole: profile?.current_role ?? null,
    currentCompany: profile?.current_company ?? null,
    yearsExperience: profile?.years_experience ?? null,
    skills: (profile?.skills as string[] | null) ?? [],
    expertiseAreas: (profile?.expertise_areas as string[] | null) ?? [],
    keyAchievements: profile?.key_achievements ?? null,
    whoDoYouHelp: (profile?.who_do_you_help as WhoDoYouHelp[] | null) ?? [],
    mentoringYearsExperience:
      (profile?.mentoring_years_experience as MentoringExperienceBand | null) ?? null,
    industry: profile?.industry ?? null,
    function: profile?.professional_function ?? null,
    targetRole: profile?.target_role ?? null,
    targetTimeline: profile?.target_timeline ?? null,
    careerAmbition: profile?.career_ambition ?? null,
    phone: profile?.phone ?? null,
    dateOfBirth: toIsoDate(profile?.date_of_birth),
    gender: profile?.gender ?? null,
    linkedinUrl: profile?.linkedin_url ?? null,
    certifications: profile?.certifications ?? [],
    languages: (profile?.languages as string[] | null) ?? [],
    resolvedCurrentLevelId: profile?.resolved_current_level_id ?? null,
    resolvedTargetLevelId: profile?.resolved_target_level_id ?? null,
    totalSessions,
    roiPublicInr,
    isDeleteEnabled: config.DELETE_ACCOUNT_ENABLED,
    isResetEnabled: config.SELF_ACCOUNT_RESET_ENABLED,
    roleResolution: mapRoleResolution(meta),
  };
}

export async function getUserProfile(
  userId: string,
): Promise<UserProfileResponse | null> {
  const db = getDb();

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) return null;

  const isRiserOrBoth = user.user_type === 'riser' || user.user_type === 'both';

  const [profile, sessionCountRow, roi] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.user_id, userId)).limit(1),
    db
      .select({ n: count() })
      .from(sessions)
      .where(
        and(
          or(eq(sessions.riser_id, userId), eq(sessions.lifter_id, userId)),
          eq(sessions.status, 'COMPLETED'),
        ),
      ),
    isRiserOrBoth ? getRoi(userId, user.plan) : Promise.resolve(null),
  ]);

  const totalSessions = sessionCountRow[0]?.n ?? 0;
  const roiPublicInr = roi?.totalValueInr ?? null;

  return mapToResponse(user, profile[0] ?? null, totalSessions, roiPublicInr);
}

export async function patchUserProfile(
  userId: string,
  patch: PatchUserProfileRequest,
): Promise<UserProfileResponse> {
  const db = getDb();

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) {
    throw new UserProfileNotFoundError();
  }

  const forbidden = findForbiddenPatchKeys(user.user_type, patch);
  if (forbidden.length > 0) {
    throw new RoleFieldForbiddenError(forbidden);
  }

  let validatedSkills: string[] | undefined;
  if (patch.skills !== undefined) {
    validatedSkills = await validateProfileSkillKeys(db, patch.skills, {
      minCount: PROFILE_SKILLS_MIN,
    });
  }

  let validatedExpertiseAreas: string[] | undefined;
  if (patch.expertiseAreas !== undefined) {
    validatedExpertiseAreas = await validateProfileSkillKeys(
      db,
      patch.expertiseAreas,
      {
        minCount: 0,
      },
    );
  }

  const userUpdates: Partial<typeof users.$inferInsert> = {};
  if (patch.name !== undefined) userUpdates.name = patch.name;
  if (patch.photoUrl !== undefined) userUpdates.avatar_url = patch.photoUrl;
  if (Object.keys(userUpdates).length > 0) {
    userUpdates.updated_at = new Date();
  }

  const profileUpdates: Partial<typeof profiles.$inferInsert> = {};
  if (patch.bio !== undefined) profileUpdates.bio = patch.bio;
  if (patch.currentRole !== undefined)
    profileUpdates.current_role = patch.currentRole;
  if (patch.currentCompany !== undefined) {
    profileUpdates.current_company = patch.currentCompany;
  }
  if (patch.yearsExperience !== undefined) {
    profileUpdates.years_experience = patch.yearsExperience;
  }
  if (validatedSkills !== undefined) profileUpdates.skills = validatedSkills;
  if (validatedExpertiseAreas !== undefined) {
    profileUpdates.expertise_areas = validatedExpertiseAreas;
  }
  if (patch.keyAchievements !== undefined) {
    profileUpdates.key_achievements = patch.keyAchievements;
  }
  if (patch.industry !== undefined) profileUpdates.industry = patch.industry;
  if (patch.function !== undefined)
    profileUpdates.professional_function = patch.function;
  if (patch.targetRole !== undefined)
    profileUpdates.target_role = patch.targetRole;
  if (patch.targetTimeline !== undefined)
    profileUpdates.target_timeline = patch.targetTimeline;
  if (patch.careerAmbition !== undefined) {
    profileUpdates.career_ambition = patch.careerAmbition;
  }
  if (patch.certifications !== undefined) {
    profileUpdates.certifications = patch.certifications;
  }
  if (patch.whoDoYouHelp !== undefined) {
    profileUpdates.who_do_you_help = patch.whoDoYouHelp;
  }
  if (patch.mentoringYearsExperience !== undefined) {
    profileUpdates.mentoring_years_experience = patch.mentoringYearsExperience;
  }
  if (patch.phone !== undefined) profileUpdates.phone = patch.phone;
  if (patch.dateOfBirth !== undefined) {
    // The profile-edit screen already blocks an under-18 DOB client-side —
    // reaching here with one means that gate was bypassed (e.g. a direct API
    // call). Mirrors extractRegistrationProfile's drop-not-reject convention
    // for the same case at signup (user-provisioning.service.ts): the field
    // is silently dropped rather than failing the whole PATCH, and the rest
    // of the edit still saves.
    if (patch.dateOfBirth === null || isAtLeastAge(patch.dateOfBirth, MIN_PROFILE_AGE)) {
      profileUpdates.date_of_birth = patch.dateOfBirth;
    } else {
      console.warn('[user-profile] dropped underage date_of_birth on profile edit', { userId });
    }
  }
  if (patch.gender !== undefined) profileUpdates.gender = patch.gender;
  if (patch.linkedinUrl !== undefined) {
    profileUpdates.linkedin_url = patch.linkedinUrl;
  }
  if (patch.languages !== undefined) {
    profileUpdates.languages = patch.languages;
  }

  const resolutionFieldsChanged =
    patch.currentRole !== undefined ||
    patch.targetRole !== undefined ||
    patch.yearsExperience !== undefined ||
    patch.skills !== undefined ||
    patch.expertiseAreas !== undefined ||
    patch.industry !== undefined ||
    patch.function !== undefined;

  await db.transaction(async (tx) => {
    if (Object.keys(userUpdates).length > 0) {
      await tx.update(users).set(userUpdates).where(eq(users.id, userId));
    }

    if (Object.keys(profileUpdates).length === 0) return;

    const [existing] = await tx
      .select({ userId: profiles.user_id })
      .from(profiles)
      .where(eq(profiles.user_id, userId))
      .limit(1);

    if (existing) {
      await tx
        .update(profiles)
        .set(profileUpdates)
        .where(eq(profiles.user_id, userId));
    } else {
      await tx.insert(profiles).values({
        user_id: userId,
        ...profileUpdates,
      });
    }
  });

  if (resolutionFieldsChanged) {
    // Retryable BullMQ job, not a fire-and-forget call — a transient AI-service
    // failure used to be silently swallowed forever (no retry, ever); now it
    // retries with backoff instead of leaving the user stuck with null resolved
    // roles for a recoverable reason.
    void scheduleRoleResolution(userId).catch((err) => {
      console.error('[user-profile] failed to enqueue role resolution', err);
    });
  }

  const updated = await getUserProfile(userId);
  if (!updated) {
    throw new UserProfileNotFoundError();
  }
  return updated;
}

export class UserProfileNotFoundError extends Error {
  constructor() {
    super('user_not_found');
    this.name = 'UserProfileNotFoundError';
  }
}

export class RoleFieldForbiddenError extends Error {
  readonly fields: (keyof PatchUserProfileRequest)[];

  constructor(fields: (keyof PatchUserProfileRequest)[]) {
    super('forbidden_fields');
    this.name = 'RoleFieldForbiddenError';
    this.fields = fields;
  }
}

export { ProfileSkillValidationError };
