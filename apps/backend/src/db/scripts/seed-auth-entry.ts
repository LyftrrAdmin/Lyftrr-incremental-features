import path from 'path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { eq, and } from 'drizzle-orm';
import * as schema from '../schema';
import { oauthProviders } from '../schema/oauth-providers';
import { planSelections } from '../schema/plan-selections';

// Idempotent seed — INSERT ... ON CONFLICT DO NOTHING via upsert checks.
// Run after migrations to populate all 5 auth smoke-test users.

async function seed() {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) throw new Error('DATABASE_URL is required');

  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const db = drizzle(pool, { schema });

  try {
    // ── User 1: Returning Riser (Google, onboarding complete) ────────────────
    const [riser] = await db
      .insert(schema.users)
      .values({
        clerk_id:  'user_test_riser_001',
        email:     'riser@example.com',
        name:      'Priya Sharma',
        user_type: 'riser',
      })
      .onConflictDoNothing({ target: schema.users.clerk_id })
      .returning();

    if (riser) {
      await db.insert(oauthProviders).values({
        user_id:     riser.id,
        provider:    'google',
        provider_id: 'goog_001',
        email:       'riser@example.com',
        is_primary:  true,
      }).onConflictDoNothing();
    }

    // ── User 2: Returning Lifter (LinkedIn, onboarding complete, verified) ───
    const [lifter] = await db
      .insert(schema.users)
      .values({
        clerk_id:  'user_test_lifter_001',
        email:     'lifter@example.com',
        name:      'Arjun Mehta',
        user_type: 'lifter',
      })
      .onConflictDoNothing({ target: schema.users.clerk_id })
      .returning();

    if (lifter) {
      await db.insert(oauthProviders).values({
        user_id:     lifter.id,
        provider:    'linkedin',
        provider_id: 'li_001',
        email:       'lifter@example.com',
        is_primary:  true,
      }).onConflictDoNothing();
    }

    // ── User 3: Dedup test user (Google, shared@example.com) ────────────────
    const [dedup] = await db
      .insert(schema.users)
      .values({
        clerk_id:  'user_test_dedup_001',
        email:     'shared@example.com',
        name:      'Dedup Test User',
        user_type: 'riser',
      })
      .onConflictDoNothing({ target: schema.users.clerk_id })
      .returning();

    if (dedup) {
      await db.insert(oauthProviders).values({
        user_id:     dedup.id,
        provider:    'google',
        provider_id: 'goog_dedup_001',
        email:       'shared@example.com',
        is_primary:  true,
      }).onConflictDoNothing();
    }

    // ── User 4: Apple relay user (null email on oauth_providers) ─────────────
    const [appleUser] = await db
      .insert(schema.users)
      .values({
        clerk_id:  'user_test_apple_001',
        email:     'apple.relay.abc123@privaterelay.appleid.com',
        name:      'Apple User',
        user_type: 'riser',
      })
      .onConflictDoNothing({ target: schema.users.clerk_id })
      .returning();

    if (appleUser) {
      await db.insert(oauthProviders).values({
        user_id:     appleUser.id,
        provider:    'apple',
        provider_id: 'apple_001',
        email:       null, // relay address — never used as dedup key
        is_primary:  true,
      }).onConflictDoNothing();
    }

    // ── User 5: Discover-tier returning user (Path B upgrade scenario) ───────
    const [discoverUser] = await db
      .insert(schema.users)
      .values({
        clerk_id:  'user_test_discover_001',
        email:     'discover@example.com',
        name:      'Free Tier User',
        user_type: 'riser',
      })
      .onConflictDoNothing({ target: schema.users.clerk_id })
      .returning();

    if (discoverUser) {
      await db.insert(oauthProviders).values({
        user_id:     discoverUser.id,
        provider:    'google',
        provider_id: 'goog_discover_001',
        email:       'discover@example.com',
        is_primary:  true,
      }).onConflictDoNothing();
    }

    console.log('[seed-auth-entry] done — 5 seed users upserted');
  } finally {
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('[seed-auth-entry] failed', err);
  process.exit(1);
});
