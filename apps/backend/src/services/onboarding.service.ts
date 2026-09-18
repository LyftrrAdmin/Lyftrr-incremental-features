import { eq, or, sql } from 'drizzle-orm';
import type { DrizzleDB } from '../db';
import {
  profiles,
  learningPreferences,
  serviceOfferings,
  availabilityWindows,
  verificationStatus,
  auditLogs,
  users,
} from '../db/schema';
import { upsertLifterCapacity } from './availability.service';
import { requireConsent, ConsentRequiredError } from './consent.service';
import { initialOfferingApprovalFields } from '../lib/offering-approval';
import { VerificationCooldownError } from '../lib/onboarding-errors';
import {
  PROFILE_SKILLS_MIN,
  resolveOrCreateProfileSkills,
  validateProfileSkillKeys,
} from './skills-validation.service';
import { VERIFICATION_REAPPLY_COOLDOWN_DAYS } from '@lyftrr/constants';
import type {
  RiserStepData,
  LifterStepData,
  ServiceOfferingInput,
  ExperienceBand,
  AvailabilityBlock,
} from '@lyftrr/types';
import type { AuthAdapter } from '@lyftrr/auth';
import { resolveAndPersistProfileRoles } from './role-resolution.service';
import { mergeRole } from '../lib/role-merge';

export { ConsentRequiredError };
export { requireConsent };

/**
 * The one place users.user_type is ever merged toward 'both' and actually
 * persisted to the DB — called at the end of a completion function, after
 * its transaction has committed real profile/verification/offering data.
 * Add-a-Role's /api/users/:id/role only records onboarding_phase (see its
 * own comment); it never touches user_type itself, so a Riser who starts but
 * abandons "Become a Lifter" stays exactly 'riser' — no premature
 * Riser/Lifter toggle, no early access to Lifter-only pages — until this
 * actually runs. Callers still separately push the result to Clerk via
 * adapter.setOnboardingComplete — that call only ever touches Clerk
 * metadata, never this DB column.
 */
async function mergeRoleOnCompletion(
  db: DrizzleDB,
  userId: string,
  justCompletedRole: 'riser' | 'lifter',
): Promise<'riser' | 'lifter' | 'both'> {
  const [row] = await db
    .select({ userType: users.user_type })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const merged = mergeRole(row?.userType ?? justCompletedRole, justCompletedRole);
  if (merged !== row?.userType) {
    await db.update(users).set({ user_type: merged, updated_at: new Date() }).where(eq(users.id, userId));
  }
  return merged;
}

type RiserPersistenceInput = RiserStepData & {
  years_experience?: ExperienceBand;
  resume_parsed?: boolean;
  skills?: string[];
  current_skills?: string[];
};

const DAY_OF_WEEK_VALUES = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
type DayOfWeek = (typeof DAY_OF_WEEK_VALUES)[number];
const VALID_DAYS = new Set<string>(DAY_OF_WEEK_VALUES);

/**
 * Replace the Lifter's weekly availability from the onboarding "Weekly Availability"
 * picker: each block is a set of days sharing one exact start/end time, and every
 * (day, block) pair becomes its own availability_windows row — so a Lifter can have
 * disjoint ranges on the same day (e.g. 07:00–09:00 and 18:00–21:00 on Monday) by
 * submitting two blocks that both include Monday. Availability is lifter-wide and
 * applies to every offering. The prior set is wiped first so a re-submit replaces,
 * not stacks.
 */
async function seedGeneralAvailability(
  tx: Pick<DrizzleDB, 'insert' | 'delete'>,
  userId: string,
  blocks: AvailabilityBlock[] | undefined,
): Promise<void> {
  await tx
    .delete(availabilityWindows)
    .where(eq(availabilityWindows.lifter_id, userId));

  const rows = (blocks ?? []).flatMap((block) => {
    if (
      !block.start_time ||
      !block.end_time ||
      block.start_time >= block.end_time
    )
      return [];
    const days = block.days_of_week.filter((d): d is DayOfWeek =>
      VALID_DAYS.has(d),
    );
    return days.map((day) => ({
      lifter_id: userId,
      day_of_week: day,
      start_time: block.start_time,
      end_time: block.end_time,
    }));
  });
  if (rows.length === 0) return;
  await tx.insert(availabilityWindows).values(rows);
}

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
  // Free text is accepted: unknown skills are created as verified=false rows
  // (excluded from search/recommendations) instead of failing the completion.
  return resolveOrCreateProfileSkills(db, getRiserSkillsRaw(data), {
    minCount: PROFILE_SKILLS_MIN,
  });
}

async function getValidatedExpertiseAreas(
  db: DrizzleDB,
  areas: unknown,
): Promise<string[]> {
  // minCount: 2 mirrors the web UI's own Continue-button gate (step-2) — this
  // was previously minCount: 0 with an empty-array short-circuit above it, so
  // the server accepted 0 or 1 expertise areas regardless of what the client
  // enforced (QA TC_025 backend gap).
  const rawKeys = Array.isArray(areas)
    ? areas.filter((a): a is string => typeof a === 'string')
    : [];
  return validateProfileSkillKeys(db, rawKeys, { minCount: 2 });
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
        movement_type: data.movement_type ?? null,
        salary_dip_comfort: data.salary_dip_comfort ?? null,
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
          movement_type: data.movement_type ?? null,
          salary_dip_comfort: data.salary_dip_comfort ?? null,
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

  // Only user_type merges here — resolveAndPersistProfileRoles keeps its
  // existing 'riser' argument unchanged (out of scope for this fix; role
  // resolution's own handling of an already-'both' account is untouched).
  const mergedUserType = await mergeRoleOnCompletion(db, userId, 'riser');
  await adapter.setOnboardingComplete(userId, mergedUserType);
  await resolveAndPersistProfileRoles(userId, 'riser');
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
        movement_type: data.movement_type ?? null,
        salary_dip_comfort: data.salary_dip_comfort ?? null,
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
          movement_type: data.movement_type ?? null,
          salary_dip_comfort: data.salary_dip_comfort ?? null,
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

  await resolveAndPersistProfileRoles(userId, 'both');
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

  const expertiseAreas = await getValidatedExpertiseAreas(
    db,
    data.expertise_areas,
  );

  // Cooldown guard: rejected Lifters must wait VERIFICATION_REAPPLY_COOLDOWN_DAYS
  // before re-applying. We read the current status outside the transaction so we
  // can throw a typed error before doing any writes.
  const [existingVerification] = await db
    .select({
      status: verificationStatus.status,
      reviewed_at: verificationStatus.reviewed_at,
    })
    .from(verificationStatus)
    .where(eq(verificationStatus.user_id, userId))
    .limit(1);

  if (existingVerification?.status === 'rejected') {
    const cooldownMs = VERIFICATION_REAPPLY_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
    const elapsed = existingVerification.reviewed_at
      ? Date.now() - existingVerification.reviewed_at.getTime()
      : cooldownMs; // no reviewed_at → treat as past cooldown (defensive)

    if (elapsed < cooldownMs) {
      const daysRemaining = Math.ceil(
        (cooldownMs - elapsed) / (24 * 60 * 60 * 1000),
      );
      throw new VerificationCooldownError(daysRemaining);
    }
  }

  let isFirstSubmission = false;

  await db.transaction(async (tx) => {
    await tx
      .insert(profiles)
      .values({
        user_id: userId,
        current_role: data.current_role ?? null,
        current_company: data.current_company ?? null,
        industry: data.industry ?? null,
        years_experience: data.years_experience ?? null,
        bio: data.bio ?? null,
        linkedin_url: data.linkedin_url ?? null,
        expertise_areas: expertiseAreas,
        who_do_you_help: data.who_do_you_help ?? [],
        mentoring_years_experience: data.mentoring_years_experience ?? null,
        key_achievements: data.key_achievements ?? null,
        certifications: data.certifications ?? [],
      })
      .onConflictDoUpdate({
        target: profiles.user_id,
        set: {
          current_role: data.current_role ?? null,
          current_company: data.current_company ?? null,
          industry: data.industry ?? null,
          years_experience: data.years_experience ?? null,
          bio: data.bio ?? null,
          // linkedin_url is saved directly by the LinkedIn OAuth connect callback
          // (routes/auth/linkedin-connect.ts), not carried in this payload — never
          // overwrite an existing value with null just because this submission
          // doesn't know about it.
          linkedin_url: data.linkedin_url ?? sql`${profiles.linkedin_url}`,
          expertise_areas: expertiseAreas,
          who_do_you_help: data.who_do_you_help ?? [],
          mentoring_years_experience: data.mentoring_years_experience ?? null,
          key_achievements: data.key_achievements ?? null,
          certifications: data.certifications ?? [],
          // Draft snapshot (lifter_draft / lifter_draft_step / draft_last_updated)
          // is intentionally retained on completion for future reference.
        },
      });

    if (data.timezone && data.max_sessions_per_week) {
      // timezone + weekly cap live on user_settings. Recurring availability_windows
      // are NOT seeded here — the Lifter sets their real bookable hours via the
      // availability API (PUT /lifters/:id/availability) + its time-picker UI.
      // Until they do, they have no open slots and are not yet bookable.
      await upsertLifterCapacity(
        tx,
        userId,
        data.timezone,
        data.max_sessions_per_week,
      );
    }

    // Replace service offerings atomically: delete the old set then re-insert
    // the new one. A plain INSERT (no conflict strategy) would duplicate rows on
    // every re-submit (e.g. after changes_requested), so we wipe first.
    await tx
      .delete(serviceOfferings)
      .where(eq(serviceOfferings.lifter_id, userId));

    await tx.insert(serviceOfferings).values(
      data.service_offerings.map((offering) => ({
        lifter_id: userId,
        title: offering.title,
        category: offering.category,
        duration_minutes: offering.duration_minutes,
        price_inr: offering.price_inr,
        description: offering.description,
        delivery_format: offering.delivery_format,
        helping_with_tags: offering.helping_with_tags ?? [],
        ...initialOfferingApprovalFields(),
      })),
    );

    // "Weekly Availability" from the onboarding screen: each block's days × its
    // own exact start/end time expand into lifter-wide availability windows that
    // apply to every offering. Re-submits wipe the prior set first so they don't stack.
    await seedGeneralAvailability(tx, userId, data.availability_blocks);

    // Verification status state-machine rules for a submit / re-submit:
    //
    //  • No existing row          → INSERT pending            (first submission)
    //  • Existing changes_requested → UPDATE back to pending  (Lifter addressed feedback)
    //  • Existing pending / under_review → do nothing         (already in queue)
    //  • Existing approved / rejected    → do nothing         (final — protected)
    //
    // .returning() tells us whether a row was created or reset so we can emit
    // the VERIFICATION_SUBMITTED audit log only for genuine re-entries.
    const [verificationRow] = await tx
      .insert(verificationStatus)
      .values({ user_id: userId, status: 'pending' })
      .onConflictDoUpdate({
        target: verificationStatus.user_id,
        set: {
          status: 'pending',
          feedback: null,
          reviewed_by: null,
          reviewed_at: null,
        },
        // Fire the update when re-entering the queue:
        //   changes_requested → Lifter addressed the feedback
        //   rejected          → cooldown has passed (checked above before tx)
        // pending / under_review / approved → silently skip.
        setWhere: or(
          eq(verificationStatus.status, 'changes_requested'),
          eq(verificationStatus.status, 'rejected'),
        )!,
      })
      .returning({
        user_id: verificationStatus.user_id,
        status: verificationStatus.status,
      });

    // Stash the flag in a closure variable so we can use it after the tx.
    // The row is returned for a fresh insert OR a changes_requested → pending reset.
    isFirstSubmission = verificationRow != null;
  });

  // Write the audit trail entry only when the application genuinely enters (or
  // re-enters) the review queue. audit_logs is append-only (no unique constraint
  // beyond the PK), so we guard with the flag rather than onConflictDoNothing.
  if (isFirstSubmission) {
    await db.insert(auditLogs).values({
      actor_user_id: userId,
      action: 'VERIFICATION_SUBMITTED',
      entity_type: 'verification_status',
      entity_id: userId,
      metadata: { status: 'pending' },
    });
  }

  const mergedUserType = await mergeRoleOnCompletion(db, userId, 'lifter');
  await adapter.setOnboardingComplete(userId, mergedUserType);
  await resolveAndPersistProfileRoles(userId, 'lifter');
}
