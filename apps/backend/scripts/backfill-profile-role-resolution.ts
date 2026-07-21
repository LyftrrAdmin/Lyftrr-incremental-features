/**
 * Backfill persisted role resolution for all profiles with a current_role set.
 *
 * Usage: npx tsx apps/backend/scripts/backfill-profile-role-resolution.ts
 */
import { eq, isNotNull } from 'drizzle-orm';
import { getDb } from '../src/db';
import { profiles, users } from '../src/db/schema';
import { resolveAndPersistProfileRoles } from '../src/services/role-resolution.service';

async function main(): Promise<void> {
  const db = getDb();
  const rows = await db
    .select({
      userId: profiles.user_id,
      userType: users.user_type,
    })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.user_id))
    .where(isNotNull(profiles.current_role));

  let ok = 0;
  let fail = 0;
  for (const row of rows) {
    const result = await resolveAndPersistProfileRoles(
      row.userId,
      row.userType as 'riser' | 'lifter' | 'both',
    );
    if (result) ok += 1;
    else fail += 1;
    console.log(
      JSON.stringify({
        userId: row.userId,
        userType: row.userType,
        current: result?.current?.level_id ?? null,
        target: result?.target?.level_id ?? null,
      }),
    );
  }
  console.log(`Done. resolved=${ok} failed=${fail} total=${rows.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
