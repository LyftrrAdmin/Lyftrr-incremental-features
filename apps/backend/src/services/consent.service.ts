import { eq, and, isNull } from 'drizzle-orm';
import type { DrizzleDB } from '../db';
import { consentRecords } from '../db/schema';
import type { ConsentPurpose } from '@lyftrr/types';

export class ConsentRequiredError extends Error {
  constructor(userId: string, purpose: string) {
    super(`User ${userId} has not given consent for purpose: ${purpose}`);
    this.name = 'ConsentRequiredError';
  }
}

export async function requireConsent(
  db: DrizzleDB,
  userId: string,
  purpose: ConsentPurpose
): Promise<void> {
  const records = await db
    .select()
    .from(consentRecords)
    .where(
      and(
        eq(consentRecords.user_id, userId),
        eq(consentRecords.purpose, purpose),
        eq(consentRecords.consent_given, true),
        isNull(consentRecords.withdrawn_at)
      )
    );

  const active = records.filter((r) => r.withdrawn_at === null || r.withdrawn_at === undefined);
  if (active.length === 0) {
    throw new ConsentRequiredError(userId, purpose);
  }
}
