import { eq, and, notLike } from 'drizzle-orm';
import type { DrizzleDB } from '../../db';
import { schema } from '../../db';

export type DedupOutcome =
  | { outcome: 'new_user' }
  | { outcome: 'returning_user'; userId: string }
  | { outcome: 'dedup_collision'; existingUserId: string; existingProvider: string };

interface DedupInput {
  provider: string;
  providerId: string;
  email: string;
}

// Two-phase lookup per research.md Decision 2:
// Phase 1 — provider_id match (canonical identity token, globally unique per provider)
// Phase 2 — email match (dedup fallback for cross-provider linking)
// Apple relay addresses are never used as an email dedup key.
export async function checkDuplicate(db: DrizzleDB, input: DedupInput): Promise<DedupOutcome> {
  const { provider, providerId, email } = input;

  // Phase 1: provider_id + provider type match
  const [providerMatch] = await (db as any)
    .select({ userId: schema.oauthProviders.user_id, provider: schema.oauthProviders.provider })
    .from(schema.oauthProviders)
    .where(
      and(
        eq(schema.oauthProviders.provider_id, providerId),
        eq(schema.oauthProviders.provider, provider),
      ),
    )
    .limit(1);

  if (providerMatch) {
    return { outcome: 'returning_user', userId: providerMatch.userId };
  }

  // Phase 2: email match — Apple relay addresses excluded (they are provider-specific tokens)
  if (email.endsWith('@privaterelay.appleid.com')) {
    return { outcome: 'new_user' };
  }

  const [emailMatch] = await (db as any)
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(
      and(
        eq(schema.users.email, email),
        notLike(schema.users.email, '%@privaterelay.appleid.com'),
      ),
    )
    .limit(1);

  if (emailMatch) {
    return { outcome: 'dedup_collision', existingUserId: emailMatch.id, existingProvider: provider };
  }

  return { outcome: 'new_user' };
}
