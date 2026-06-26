import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { userSkills } from '../db/schema';

export type UserSkillUpsert = {
  skillKey: string;
  proficiency: number;
  source: string;
};

export async function upsertUserSkills(
  userId: string,
  skills: UserSkillUpsert[],
): Promise<void> {
  if (skills.length === 0) return;
  const db = getDb();
  const now = new Date();
  await db.transaction(async (tx) => {
    for (const skill of skills) {
      const prof = Math.max(0, Math.min(3, skill.proficiency));
      await tx
        .insert(userSkills)
        .values({
          user_id: userId,
          skill_key: skill.skillKey,
          proficiency: prof,
          source: skill.source,
          assessed_at: now,
        })
        .onConflictDoUpdate({
          target: [userSkills.user_id, userSkills.skill_key],
          set: {
            proficiency: prof,
            source: skill.source,
            assessed_at: now,
          },
        });
    }
  });
}

export async function loadUserSkillProficiency(
  userId: string,
): Promise<Record<string, number>> {
  const db = getDb();
  const rows = await db
    .select({
      skillKey: userSkills.skill_key,
      proficiency: userSkills.proficiency,
    })
    .from(userSkills)
    .where(eq(userSkills.user_id, userId));
  const out: Record<string, number> = {};
  for (const row of rows) {
    out[row.skillKey] = row.proficiency;
  }
  return out;
}

export async function seedUserSkillsFromProfileKeys(
  userId: string,
  skillKeys: string[],
  source = 'onboarding',
): Promise<void> {
  await upsertUserSkills(
    userId,
    skillKeys.map((skillKey) => ({
      skillKey,
      proficiency: 2,
      source,
    })),
  );
}
