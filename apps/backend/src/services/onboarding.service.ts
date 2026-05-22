import { eq } from 'drizzle-orm';
import type { DrizzleDB } from '../db';
import {
  profiles,
  learningPreferences,
  availabilityPreferences,
  serviceOfferings,
  verificationStatus,
  users,
} from '../db/schema';
import { requireConsent, ConsentRequiredError } from './consent.service';
import {
  PROFILE_SKILLS_MIN,
  validateProfileSkillKeys,
} from './skills-validation.service';
import type { RiserStepData, LifterStepData, ServiceOfferingInput, ExperienceBand } from '@lyftrr/types';
import type { AuthAdapter } from '@lyftrr/auth';

export { ConsentRequiredError };
export { requireConsent };

type RiserPersistenceInput = RiserStepData & {
  years_experience?: ExperienceBand;
  resume_parsed?: boolean;
  skills?: string[];
  current_skills?: string[];
};

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string =>
      typeof item === 'string' && item.trim().length > 0,
  );
}

function getRiserSkillsRaw(data: RiserPersistenceInput): string[] {
  const currentSkills = normalizeStringArray(data.current_skills);
  if (currentSkills.length > 0) return currentSkills;
  return normalizeStringArray(data.skills);
}

async function getValidatedRiserSkills(
  db: DrizzleDB,
  data: RiserPersistenceInput,
): Promise<string[]> {
  return validateProfileSkillKeys(db, getRiserSkillsRaw(data), {
    minCount: PROFILE_SKILLS_MIN,
  });
}

async function getValidatedExpertiseAreas(
  db: DrizzleDB,
  areas: unknown,
): Promise<string[]> {
  if (!Array.isArray(areas) || areas.length === 0) return [];
  return validateProfileSkillKeys(
    db,
    areas.filter((a): a is string => typeof a === 'string'),
    { minCount: 0 },
  );
}

function getResumeParsedFlag(data: RiserPersistenceInput): boolean {
  return data.resume_parsed ?? Boolean(data.resume_url);
}

// ─── Riser onboarding ────────────────────────────────────────────────────────

export async function completeRiserOnboarding(
  db: DrizzleDB,
  userId: string,
  data: RiserPersistenceInput,
  adapter: AuthAdapter,
): Promise<void> {
  await requireConsent(db, userId, 'onboarding');
  const riserSkills = await getValidatedRiserSkills(db, data);
  const resumeParsed = getResumeParsedFlag(data);

  await db.transaction(async (tx) => {
    await tx
      .insert(profiles)
      .values({
        user_id: userId,
        current_role: data.current_role ?? null,
        current_company: data.current_company ?? null,
        years_experience: data.years_experience ?? null,
        target_role: data.target_role ?? null,
        target_timeline: data.target_timeline ?? null,
        career_ambition: data.career_ambition ?? null,
        industry: data.industry ?? null,
        professional_function: data.professional_function ?? null,
        resume_parsed: resumeParsed,
        skills: riserSkills,
        // skills_to_develop: NOT set here — AI-populated by Sprint 6 only
      })
      .onConflictDoUpdate({
        target: profiles.user_id,
        set: {
          current_role: data.current_role ?? null,
          current_company: data.current_company ?? null,
          years_experience: data.years_experience ?? null,
          target_role: data.target_role ?? null,
          target_timeline: data.target_timeline ?? null,
          career_ambition: data.career_ambition ?? null,
          industry: data.industry ?? null,
          professional_function: data.professional_function ?? null,
          resume_parsed: resumeParsed,
          skills: riserSkills,
          // Draft snapshot (riser_draft / riser_draft_step / draft_last_updated)
          // is intentionally retained on completion for future reference.
        },
      });

    if (data.session_style && data.frequency) {
      await tx
        .insert(learningPreferences)
        .values({
          user_id: userId,
          session_style: data.session_style,
          frequency_preference: data.frequency,
        })
        .onConflictDoUpdate({
          target: learningPreferences.user_id,
          set: {
            session_style: data.session_style,
            frequency_preference: data.frequency,
          },
        });
    }
  });

  await adapter.setOnboardingComplete(userId);
}

// ─── Both-Riser phase ────────────────────────────────────────────────────────

export async function completeBothRiserPhase(
  db: DrizzleDB,
  userId: string,
  data: RiserPersistenceInput,
): Promise<void> {
  await requireConsent(db, userId, 'onboarding');
  const riserSkills = await getValidatedRiserSkills(db, data);
  const resumeParsed = getResumeParsedFlag(data);

  await db.transaction(async (tx) => {
    await tx
      .insert(profiles)
      .values({
        user_id: userId,
        current_role: data.current_role ?? null,
        current_company: data.current_company ?? null,
        years_experience: data.years_experience ?? null,
        target_role: data.target_role ?? null,
        target_timeline: data.target_timeline ?? null,
        career_ambition: data.career_ambition ?? null,
        industry: data.industry ?? null,
        professional_function: data.professional_function ?? null,
        resume_parsed: resumeParsed,
        skills: riserSkills,
      })
      .onConflictDoUpdate({
        target: profiles.user_id,
        set: {
          current_role: data.current_role ?? null,
          current_company: data.current_company ?? null,
          years_experience: data.years_experience ?? null,
          target_role: data.target_role ?? null,
          target_timeline: data.target_timeline ?? null,
          career_ambition: data.career_ambition ?? null,
          industry: data.industry ?? null,
          professional_function: data.professional_function ?? null,
          resume_parsed: resumeParsed,
          skills: riserSkills,
          // Draft snapshot (riser_draft / riser_draft_step / draft_last_updated)
          // is intentionally retained on completion for future reference.
        },
      });

    if (data.session_style && data.frequency) {
      await tx
        .insert(learningPreferences)
        .values({
          user_id: userId,
          session_style: data.session_style,
          frequency_preference: data.frequency,
        })
        .onConflictDoUpdate({
          target: learningPreferences.user_id,
          set: {
            session_style: data.session_style,
            frequency_preference: data.frequency,
          },
        });
    }

    // Set onboarding_phase for sequential Both flow
    await tx
      .update(users)
      .set({ updated_at: new Date() })
      .where(eq(users.id, userId));
    // Note: onboarding_phase is stored in Clerk publicMetadata, not users table
  });
}

// ─── Get Both pre-filled data ─────────────────────────────────────────────────

export async function getBothPrefilledData(
  db: DrizzleDB,
  userId: string,
): Promise<{ current_role: string | null; current_company: string | null }> {
  const rows = await db
    .select({
      current_role: profiles.current_role,
      current_company: profiles.current_company,
    })
    .from(profiles)
    .where(eq(profiles.user_id, userId));

  if (rows.length === 0) return { current_role: null, current_company: null };
  return {
    current_role: rows[0].current_role ?? null,
    current_company: rows[0].current_company ?? null,
  };
}

// ─── Lifter onboarding ────────────────────────────────────────────────────────

export async function completeLifterOnboarding(
  db: DrizzleDB,
  userId: string,
  data: LifterStepData & { service_offerings: ServiceOfferingInput[] },
  adapter: AuthAdapter,
): Promise<void> {
  await requireConsent(db, userId, 'onboarding');

  if (!data.service_offerings || data.service_offerings.length === 0) {
    throw new Error('At least one service offering is required');
  }

  const expertiseAreas = await getValidatedExpertiseAreas(db, data.expertise_areas);

  await db.transaction(async (tx) => {
    await tx
      .insert(profiles)
      .values({
        user_id: userId,
        current_role: data.current_role ?? null,
        current_company: data.current_company ?? null,
        years_experience: data.years_experience ?? null,
        bio: data.bio ?? null,
        linkedin_url: data.linkedin_url ?? null,
        expertise_areas: expertiseAreas,
        key_achievements: data.key_achievements ?? null,
        certifications: data.certifications ?? [],
      })
      .onConflictDoUpdate({
        target: profiles.user_id,
        set: {
          current_role: data.current_role ?? null,
          current_company: data.current_company ?? null,
          years_experience: data.years_experience ?? null,
          bio: data.bio ?? null,
          linkedin_url: data.linkedin_url ?? null,
          expertise_areas: expertiseAreas,
          key_achievements: data.key_achievements ?? null,
          certifications: data.certifications ?? [],
          // Draft snapshot (lifter_draft / lifter_draft_step / draft_last_updated)
          // is intentionally retained on completion for future reference.
        },
      });

    if (data.days_of_week && data.timezone && data.max_sessions_per_week) {
      await tx
        .insert(availabilityPreferences)
        .values({
          user_id: userId,
          days_of_week: data.days_of_week as never,
          timezone: data.timezone,
          max_sessions_per_week: data.max_sessions_per_week,
        })
        .onConflictDoUpdate({
          target: availabilityPreferences.user_id,
          set: {
            days_of_week: data.days_of_week as never,
            timezone: data.timezone,
            max_sessions_per_week: data.max_sessions_per_week,
          },
        });
    }

    // Insert all service offerings (multiple rows per Lifter)
    await tx.insert(serviceOfferings).values(
      data.service_offerings.map((offering) => ({
        lifter_id: userId,
        title: offering.title,
        category: offering.category,
        duration_minutes: offering.duration_minutes,
        price_inr: offering.price_inr,
        description: offering.description,
        delivery_format: offering.delivery_format,
      })),
    );

    // Create verification record
    await tx
      .insert(verificationStatus)
      .values({ user_id: userId, status: 'pending' })
      .onConflictDoNothing();
  });

  await adapter.setOnboardingComplete(userId);
}
