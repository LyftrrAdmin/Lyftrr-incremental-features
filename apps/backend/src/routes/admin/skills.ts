import { Router } from 'express';
import { asc, eq, sql } from 'drizzle-orm';
import { getDb } from '../../db';
import { skills, skillsCatalogMeta } from '../../db/schema/skills';
import { profiles } from '../../db/schema/profiles';
import { requireAdmin, requireAdminUser } from '../../lib/require-admin';
import { getRedisClient } from '../../lib/redis';
import { warmRedisCatalog } from '../../services/skills-catalog.service';
import { enqueueSkillPromoted } from '../../workers/skill-promotions.queue';

export const adminSkillsRouter = Router();

const SKILL_KEY_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
const MAX_LABEL_LENGTH = 60;
const MAX_CATEGORY_LENGTH = 40;

/**
 * Bumps the catalog version and re-warms the Redis cache so a promoted skill
 * shows up in search/typeahead immediately (the catalog loads verified rows
 * only, keyed by this version).
 */
async function refreshCatalog(): Promise<number | null> {
  const db = getDb();
  const [meta] = await db
    .update(skillsCatalogMeta)
    .set({
      version: sql`${skillsCatalogMeta.version} + 1`,
      source: 'admin',
      last_synced_at: new Date(),
    })
    .where(eq(skillsCatalogMeta.id, 1))
    .returning({ version: skillsCatalogMeta.version });
  try {
    await warmRedisCatalog(db, getRedisClient());
  } catch {
    // Redis warm is best-effort — the next catalog read falls back to the DB.
  }
  return meta?.version ?? null;
}

// GET /api/admin/skills/pending
// Unverified (user-submitted) skills awaiting review, oldest first. No usage
// counts: unverified skills never appear in search/recommendations, so only
// the submitter's own profile references them. Also returns the existing
// verified categories for the promote form.
adminSkillsRouter.get('/pending', async (req, res) => {
  if (!await requireAdmin(req, res)) return;

  try {
    const db = getDb();
    const pending = await db
      .select({
        key: skills.key,
        label: skills.label,
        category: skills.category,
        created_at: skills.created_at,
      })
      .from(skills)
      .where(eq(skills.verified, false))
      .orderBy(asc(skills.created_at));

    const categoryRows = await db
      .selectDistinct({ category: skills.category })
      .from(skills)
      .where(eq(skills.verified, true));

    res.json({
      pending,
      categories: categoryRows.map((c) => c.category).sort(),
    });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// PATCH /api/admin/skills/:key/promote
// Marks an unverified skill verified, optionally cleaning up its label and
// category, then refreshes the catalog so it appears in search immediately.
// Also emits a skill.promoted job on the skill_promotions queue for future
// consumers (AI embedding refresh, notifications) — see workers/.
// Body: { label?, category? }
adminSkillsRouter.patch('/:key/promote', async (req, res) => {
  const admin = await requireAdminUser(req, res);
  if (!admin) return;

  const key = String(req.params['key'] ?? '');
  if (!SKILL_KEY_PATTERN.test(key)) {
    res.status(400).json({ error: 'invalid_key' });
    return;
  }

  const { label, category } = req.body as { label?: string; category?: string };
  if (label !== undefined && (typeof label !== 'string' || !label.trim() || label.trim().length > MAX_LABEL_LENGTH)) {
    res.status(400).json({ error: 'invalid_label', message: `Label must be 1-${MAX_LABEL_LENGTH} characters` });
    return;
  }
  if (category !== undefined && (typeof category !== 'string' || !category.trim() || category.trim().length > MAX_CATEGORY_LENGTH)) {
    res.status(400).json({ error: 'invalid_category', message: `Category must be 1-${MAX_CATEGORY_LENGTH} characters` });
    return;
  }

  try {
    const db = getDb();
    const [existing] = await db
      .select({ key: skills.key, verified: skills.verified })
      .from(skills)
      .where(eq(skills.key, key))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'skill_not_found' });
      return;
    }
    if (existing.verified) {
      res.status(409).json({ error: 'already_verified' });
      return;
    }

    const [promoted] = await db
      .update(skills)
      .set({
        verified: true,
        ...(label !== undefined ? { label: label.trim() } : {}),
        ...(category !== undefined ? { category: category.trim() } : {}),
        updated_at: new Date(),
      })
      .where(eq(skills.key, key))
      .returning({ label: skills.label, category: skills.category });

    const catalogVersion = await refreshCatalog();

    try {
      await enqueueSkillPromoted({
        key,
        label: promoted?.label ?? key,
        category: promoted?.category ?? 'other',
        promotedBy: admin.userId,
        promotedAt: new Date().toISOString(),
        catalogVersion,
      });
    } catch (err) {
      // The promotion itself succeeded — a queue outage must not fail it.
      console.warn('[admin-skills] failed to enqueue skill.promoted job', {
        key,
        err: err instanceof Error ? err.message : err,
      });
    }

    res.json({ success: true, key });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});

// DELETE /api/admin/skills/:key
// Rejects an unverified skill: removes the row AND strips the key from any
// profile skill arrays that reference it. Refuses to touch verified skills.
adminSkillsRouter.delete('/:key', async (req, res) => {
  if (!await requireAdmin(req, res)) return;

  const key = String(req.params['key'] ?? '');
  if (!SKILL_KEY_PATTERN.test(key)) {
    res.status(400).json({ error: 'invalid_key' });
    return;
  }

  try {
    const db = getDb();
    const [existing] = await db
      .select({ key: skills.key, verified: skills.verified })
      .from(skills)
      .where(eq(skills.key, key))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'skill_not_found' });
      return;
    }
    if (existing.verified) {
      res.status(409).json({ error: 'cannot_reject_verified', message: 'Verified skills cannot be rejected from this endpoint' });
      return;
    }

    // Strip the key from profiles that reference it, then remove the skill.
    const affected = await db
      .select({ user_id: profiles.user_id, skills: profiles.skills })
      .from(profiles)
      .where(sql`${profiles.skills}::jsonb @> ${JSON.stringify([key])}::jsonb`);

    for (const row of affected) {
      const cleaned = (row.skills ?? []).filter((s) => s !== key);
      await db
        .update(profiles)
        .set({ skills: cleaned })
        .where(eq(profiles.user_id, row.user_id));
    }

    await db.delete(skills).where(eq(skills.key, key));

    res.json({ success: true, key, profiles_updated: affected.length });
  } catch {
    res.status(500).json({ error: 'internal_error' });
  }
});
