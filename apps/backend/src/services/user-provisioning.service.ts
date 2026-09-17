import { eq } from 'drizzle-orm';
import pino from 'pino';
import { getDb, type DrizzleDB } from '../db';
import * as schema from '../db/schema';
import { generateUniqueReferralCode, attributeReferralSignup } from './referral.service';
import { insertDefaultUserSettings } from './user-settings.service';

const provisioningLog = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'user-provisioning' },
});

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

export interface ClerkUserLike {
  id: string;
  email_addresses: { id: string; email_address: string }[];
  primary_email_address_id: string;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
  unsafe_metadata?: Record<string, unknown>;
  phone_numbers?: { id: string; phone_number: string; verification?: { status: string } | null }[];
  primary_phone_number_id?: string | null;
}

/**
 * A verified Clerk phone identity, if any. Preferred over the unsafe_metadata
 * phone string (client-writable, never verified) by extractRegistrationProfile
 * below once phone-based login has actually verified one via OTP.
 */
export function getVerifiedPhone(data: ClerkUserLike): string | null {
  const phones = data.phone_numbers ?? [];
  const primary = phones.find((p) => p.id === data.primary_phone_number_id) ?? phones[0];
  return primary?.verification?.status === 'verified' ? primary.phone_number : null;
}

export function getPrimaryEmail(data: ClerkUserLike): string {
  const emailAddresses = data.email_addresses ?? [];
  const primary = emailAddresses.find(
    (e) => e.id === data.primary_email_address_id,
  );
  return primary?.email_address ?? emailAddresses[0]?.email_address ?? '';
}

const NAME_PART_PATTERN = /^[A-Za-z][A-Za-z '-]*$/;

// first_name/last_name arrive from Clerk's signUp.create() call, which is
// client-driven (no backend proxy in front of it) — re-validate here rather
// than trusting them blind, same principle extractRegistrationProfile already
// applies to every unsafe_metadata field below.
function sanitizeNamePart(part: string | null): string | null {
  if (!part) return null;
  const trimmed = part.trim();
  return NAME_PART_PATTERN.test(trimmed) ? trimmed : null;
}

export function getFullName(data: ClerkUserLike): string {
  return (
    [sanitizeNamePart(data.first_name), sanitizeNamePart(data.last_name)]
      .filter(Boolean)
      .join(' ') || 'New User'
  );
}

const MIN_SIGNUP_AGE = 18;

function computeAge(dobStr: string): number {
  const dobDate = new Date(dobStr);
  const today = new Date();
  let age = today.getFullYear() - dobDate.getFullYear();
  const monthDiff = today.getMonth() - dobDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dobDate.getDate())) age--;
  return age;
}

/**
 * The register screen already blocks signup client-side for an under-18 DOB
 * (RegisterPanel.tsx) — this only matters if that client-side gate was
 * bypassed (e.g. a direct API call). Callers use this to decide whether to
 * log an audit flag; it does not itself reject anything (unsafe_metadata
 * arrives after Clerk has already created the account — there is no
 * "reject the signup" step left to hook into by the time this runs).
 */
export function isRegistrationDobUnderage(meta: Record<string, unknown> | undefined): boolean {
  const dob = meta?.['date_of_birth'];
  if (typeof dob !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(Date.parse(dob))) {
    return false;
  }
  return computeAge(dob) < MIN_SIGNUP_AGE;
}

/**
 * Registration profile fields the register screen stashes in Clerk unsafeMetadata.
 * unsafe_metadata is client-writable, so every field is re-validated here before
 * it touches the DB; anything malformed is dropped, never rejected (the sign-up
 * itself already succeeded — profile data is best-effort).
 */
export function extractRegistrationProfile(
  meta: Record<string, unknown> | undefined,
  verifiedPhone?: string | null,
): Partial<typeof schema.profiles.$inferInsert> {
  const profile: Partial<typeof schema.profiles.$inferInsert> = {};

  if (verifiedPhone) {
    profile.phone = verifiedPhone;
  } else if (typeof meta?.['phone'] === 'string' && /^\+?[0-9][0-9 -]{5,17}$/.test(meta['phone'].trim())) {
    profile.phone = meta['phone'].trim();
  }

  if (!meta) return profile;

  if (
    typeof meta['date_of_birth'] === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(meta['date_of_birth']) &&
    !Number.isNaN(Date.parse(meta['date_of_birth'])) &&
    !isRegistrationDobUnderage(meta)
  ) {
    profile.date_of_birth = meta['date_of_birth'];
  }
  if (typeof meta['gender'] === 'string' && meta['gender'].length > 0 && meta['gender'].length <= 40) {
    profile.gender = meta['gender'];
  }
  if (
    Array.isArray(meta['languages']) &&
    meta['languages'].every((l): l is string => typeof l === 'string' && l.length > 0 && l.length <= 40)
  ) {
    profile.languages = meta['languages'].slice(0, 20);
  }
  return profile;
}

/** The referral code the signup screen forwards via unsafeMetadata.ref (see RegisterPanel.tsx). */
export function extractReferralCode(meta: Record<string, unknown> | undefined): string | null {
  if (!meta) return null;
  const ref = meta['ref'];
  return typeof ref === 'string' && /^[A-Z0-9]{6,12}$/.test(ref) ? ref : null;
}

/** Attributes a signup to a referrer if it carried a valid referral code. Never
 * throws — attribution failing must never affect the (already-succeeded) signup. */
export async function tryAttributeReferral(
  code: string | null,
  newUserId: string,
  newUserEmail: string,
  correlationId: string | undefined,
): Promise<void> {
  if (!code) return;
  try {
    const result = await attributeReferralSignup({ code, referredUserId: newUserId, referredUserEmail: newUserEmail });
    provisioningLog.info({ event: 'user_provisioning.referral_attribution', correlationId, internalUserId: newUserId, result });
  } catch (err) {
    provisioningLog.error({
      event: 'user_provisioning.referral_attribution_failed',
      correlationId,
      internalUserId: newUserId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

/** A `users.email` unique-violation from `insertUserIfPossible` — distinct from
 * the "lost the race to a concurrent webhook insert" case, which returns
 * `null` instead of throwing (see that function's `onConflictDoNothing`
 * target). Surfaces e.g. when a previously-deleted account's local row was
 * never cleaned up (its Clerk account is gone, but its `users` row — and the
 * email on it — lingers) and someone re-registers with the same email. */
export class EmailAlreadyRegisteredError extends Error {
  constructor() {
    super('email_already_registered');
    this.name = 'EmailAlreadyRegisteredError';
  }
}

const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(err: unknown): boolean {
  const hasCode = (e: unknown): boolean =>
    typeof e === 'object' && e !== null && (e as { code?: string }).code === UNIQUE_VIOLATION;
  return hasCode(err) || hasCode((err as { cause?: unknown })?.cause);
}

export async function insertUserIfPossible(
  database: DrizzleDB,
  values: typeof schema.users.$inferInsert,
): Promise<typeof schema.users.$inferSelect | null> {
  const insertResult = database.insert(schema.users).values(values);
  if (
    insertResult &&
    typeof (insertResult as { onConflictDoNothing?: unknown })
      .onConflictDoNothing === 'function'
  ) {
    try {
      // Targeted at clerk_id only — that's the sole conflict this function is
      // meant to absorb (a concurrent webhook/lazy-create race on the same
      // Clerk account). Any other unique violation (email, referral_code) is
      // a real, distinct problem and must not be swallowed into a silent
      // no-op that looks identical to a successful no-op race.
      const [newUser] = await insertResult
        .onConflictDoNothing({ target: schema.users.clerk_id })
        .returning();
      return newUser ?? null;
    } catch (err) {
      if (isUniqueViolation(err)) throw new EmailAlreadyRegisteredError();
      throw err;
    }
  }
  await insertResult;
  return null;
}

export async function insertAudit(
  database: DrizzleDB,
  values: Omit<typeof schema.auditLogs.$inferInsert, 'entity_id'> & {
    entity_id?: string | null;
  },
): Promise<void> {
  await database.insert(schema.auditLogs).values({
    ...values,
    entity_id: values.entity_id ?? ZERO_UUID,
  });
}

/**
 * Returns the `users` row for a verified Clerk id, creating it on the spot if
 * the async `user.created`/`session.created` webhook hasn't landed yet. Onboarding's
 * role-selection screen calls this right after email verification — often within
 * the same second the account was created — well inside the window Clerk's webhook
 * delivery can take, so relying on the webhook alone intermittently 404s a brand
 * new signup on its very first authenticated write.
 */
export async function ensureUserFromClerk(
  clerkUserId: string,
  correlationId?: string,
): Promise<typeof schema.users.$inferSelect | null> {
  const database = getDb();
  const [existing] = await database
    .select()
    .from(schema.users)
    .where(eq(schema.users.clerk_id, clerkUserId))
    .limit(1);
  if (existing) return existing;

  const { createClerkClient } = await import('@clerk/backend');
  const clerk = createClerkClient({ secretKey: process.env['CLERK_SECRET_KEY'] });
  const clerkUser = await clerk.users.getUser(clerkUserId);

  const data: ClerkUserLike = {
    id: clerkUser.id,
    email_addresses: clerkUser.emailAddresses.map((e) => ({ id: e.id, email_address: e.emailAddress })),
    primary_email_address_id: clerkUser.primaryEmailAddressId ?? '',
    first_name: clerkUser.firstName,
    last_name: clerkUser.lastName,
    image_url: clerkUser.imageUrl,
    unsafe_metadata: clerkUser.unsafeMetadata as Record<string, unknown>,
    phone_numbers: clerkUser.phoneNumbers.map((p) => ({
      id: p.id,
      phone_number: p.phoneNumber,
      verification: p.verification ? { status: p.verification.status ?? '' } : null,
    })),
    primary_phone_number_id: clerkUser.primaryPhoneNumberId ?? null,
  };

  const email = getPrimaryEmail(data);
  const name = getFullName(data);
  const referralCode = await generateUniqueReferralCode(database);

  const newUser = await insertUserIfPossible(database, {
    clerk_id: clerkUserId,
    email,
    name,
    avatar_url: data.image_url,
    user_type: 'riser',
    referral_code: referralCode,
  });

  if (newUser) {
    provisioningLog.info({
      event: 'user_provisioning.lazy_created',
      correlationId,
      clerkUserId,
      internalUserId: newUser.id,
    });
    await insertDefaultUserSettings(newUser.id);

    const registrationProfile = extractRegistrationProfile(data.unsafe_metadata, getVerifiedPhone(data));
    if (Object.keys(registrationProfile).length > 0) {
      await database
        .insert(schema.profiles)
        .values({ user_id: newUser.id, ...registrationProfile })
        .onConflictDoNothing();
    }

    // The signup screen already blocks this client-side — reaching here means
    // that gate was bypassed. Flag it for review rather than letting it pass
    // through unnoticed (see isRegistrationDobUnderage's doc comment for why
    // this can only be detected, not rejected, at this point). audit_logs.action
    // is a closed DB enum with no matching value yet — a structured log entry
    // (this file's established pattern, e.g. the referral-attribution-failed
    // log below) covers the same "visible to whoever reviews this" need
    // without a schema migration for what is, today, an unenforceable edge case.
    if (isRegistrationDobUnderage(data.unsafe_metadata)) {
      provisioningLog.warn({
        event: 'user_provisioning.underage_signup_detected',
        correlationId,
        clerkUserId,
        internalUserId: newUser.id,
      });
    }

    await tryAttributeReferral(extractReferralCode(data.unsafe_metadata), newUser.id, email, correlationId);
    await insertAudit(database, {
      actor_user_id: newUser.id,
      action: 'USER_CREATED',
      entity_type: 'user',
      entity_id: newUser.id,
      metadata: { clerk_id: clerkUserId, email, source: 'lazy_provision' },
    });
    return newUser;
  }

  // Lost the race to a concurrent webhook insert — read back the row it created.
  const [created] = await database
    .select()
    .from(schema.users)
    .where(eq(schema.users.clerk_id, clerkUserId))
    .limit(1);
  return created ?? null;
}
