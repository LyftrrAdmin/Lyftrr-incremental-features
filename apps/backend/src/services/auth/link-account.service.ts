// Link Account flow per research.md Decision 3.
// Full-page redirect to original provider with link intent in state parameter.
// State format: '{csrfNonce}:link:{pendingProviderId}'

import { eq, and } from 'drizzle-orm';
import type { DrizzleDB } from '../../db';
import { schema } from '../../db';
import type { OAuthProvider } from '@lyftrr/types';

export function encodeLinkState(nonce: string, pendingProviderId: string): string {
  return `${nonce}:link:${pendingProviderId}`;
}

export interface DecodedLinkState {
  nonce: string;
  pendingProviderId: string;
}

export function decodeLinkState(state: string): DecodedLinkState | null {
  const parts = state.split(':link:');
  if (parts.length !== 2) return null;
  return { nonce: parts[0], pendingProviderId: parts[1] };
}

export async function confirmLinkAccount(
  db: DrizzleDB,
  existingUserId: string,
  pendingProvider: OAuthProvider,
  pendingProviderId: string,
): Promise<void> {
  // Verify the existing account row exists (guard against stale link intents)
  const [user] = await (db as any)
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.id, existingUserId))
    .limit(1);

  if (!user) throw new Error('USER_NOT_FOUND');

  // Check for duplicate link (provider already linked to this account)
  const [existing] = await (db as any)
    .select({ id: schema.oauthProviders.id })
    .from(schema.oauthProviders)
    .where(
      and(
        eq(schema.oauthProviders.user_id, existingUserId),
        eq(schema.oauthProviders.provider, pendingProvider),
      ),
    )
    .limit(1);

  if (existing) throw new Error('DUPLICATE_LINK');

  // Add secondary provider row
  await (db as any).insert(schema.oauthProviders).values({
    user_id:     existingUserId,
    provider:    pendingProvider,
    provider_id: pendingProviderId,
    is_primary:  false,
  });

  // Audit log — account_linked
  await (db as any).insert(schema.auditLogs).values({
    actor_user_id: existingUserId,
    action:        'ACCOUNT_LINKED',
    entity_type:   'user',
    entity_id:     existingUserId,
    metadata:      { provider: pendingProvider, provider_id: pendingProviderId },
  });
}
