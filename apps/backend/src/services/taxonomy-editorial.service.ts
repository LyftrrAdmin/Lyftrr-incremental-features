import { eq, inArray, sql } from 'drizzle-orm';
import pino from 'pino';
import { config } from '../config';
import { getDb } from '../db';
import {
  profiles,
  roleLevelSkills,
  roleLevelSynthesis,
  roleLevels,
  roleTracks,
  skills,
  taxonomyEditorialQueue,
} from '../db/schema';
import type { TaxonomyEditorialProposal } from '../db/schema/taxonomy-editorial-queue';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'taxonomy-editorial' },
});

const AI_FETCH_TIMEOUT_MS = 10_000;

/** Outcome of pushing an approved alias into the AI service's taxonomy. */
export type AliasApplyOutcome = {
  applied: boolean;
  aliasKey?: string;
  levelId?: string;
  collidedWith?: string | null;
  reason: string;
};

/**
 * Ask the AI service to make an approved alias live.
 *
 * Never throws: an approval that has already been recorded must not be undone
 * because the AI service was unreachable. The caller reports which of the two
 * happened instead of letting the apply fail silently.
 */
export async function applyApprovedAlias(
  proposal: TaxonomyEditorialProposal,
  proposalId: number,
): Promise<AliasApplyOutcome> {
  if (proposal.action !== 'add_alias' || !proposal.level_id || !proposal.alias) {
    return { applied: false, reason: 'not_an_alias_proposal' };
  }
  return postApplyAlias({
    levelId: proposal.level_id,
    alias: proposal.alias,
    proposalId,
  });
}

/**
 * The apply-alias call itself, shared by the editorial queue and the
 * synthetic-level reject path. Never throws, for the reason above.
 */
async function postApplyAlias(args: {
  levelId: string;
  alias: string;
  proposalId?: number;
}): Promise<AliasApplyOutcome> {
  const { levelId, alias, proposalId } = args;
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) {
    log.warn({ event: 'taxonomy.alias.ai_unconfigured', proposalId });
    return { applied: false, reason: 'ai_unconfigured' };
  }

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), AI_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/internal/taxonomy/apply-alias`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Api-Key': key },
      body: JSON.stringify({
        level_id: levelId,
        alias,
        source: 'editorial_queue',
        proposal_id: proposalId,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({ event: 'taxonomy.alias.ai_http_error', status: res.status, proposalId });
      return { applied: false, reason: `ai_http_${res.status}` };
    }
    const body = (await res.json()) as {
      applied: boolean;
      alias_key: string;
      level_id: string;
      collided_with: string | null;
      reason: string;
    };
    log.info({
      event: 'taxonomy.alias.apply_result',
      proposalId,
      applied: body.applied,
      levelId: body.level_id,
      collidedWith: body.collided_with,
    });
    return {
      applied: body.applied,
      aliasKey: body.alias_key,
      levelId: body.level_id,
      collidedWith: body.collided_with,
      reason: body.reason || (body.applied ? 'applied' : 'refused'),
    };
  } catch (err) {
    log.warn({ event: 'taxonomy.alias.ai_fetch_error', err: String(err), proposalId });
    return { applied: false, reason: 'ai_unreachable' };
  } finally {
    clearTimeout(timeout);
  }
}

export async function listPendingTaxonomyProposals(limit = 50) {
  const db = getDb();
  return db
    .select()
    .from(taxonomyEditorialQueue)
    .where(eq(taxonomyEditorialQueue.status, 'pending'))
    .limit(limit);
}

/**
 * Record a review decision and, for an approved alias, make it live.
 *
 * Order matters: the decision is persisted first so a failure to reach the AI
 * service cannot lose a reviewer's approval. The returned `apply` says whether
 * the taxonomy actually changed, so "approved" and "approved and applied" are
 * never conflated in the UI.
 */
export async function reviewTaxonomyProposal(
  id: number,
  reviewerId: string,
  decision: 'approved' | 'rejected',
  notes?: string,
): Promise<{ row: typeof taxonomyEditorialQueue.$inferSelect; apply: AliasApplyOutcome | null } | null> {
  const db = getDb();
  const [row] = await db
    .update(taxonomyEditorialQueue)
    .set({
      status: decision,
      reviewed_by: reviewerId,
      review_notes: notes ?? null,
      reviewed_at: new Date(),
    })
    .where(eq(taxonomyEditorialQueue.id, id))
    .returning();
  if (!row) return null;

  if (decision !== 'approved') return { row, apply: null };
  return { row, apply: await applyApprovedAlias(row.proposal, id) };
}

/** What a human decided about a synthesized level. */
export type SyntheticReviewDecision = 'promote' | 'correct' | 'reject';

/** One replacement expectation row for the `correct` decision. */
export type SyntheticSkillInput = {
  skillKey: string;
  importance: 'core' | 'nice_to_have';
  minProficiency: number;
  /** Display label, used only when the key is new to the catalog. */
  label?: string;
};

/** `contract_drafting` -> `Contract Drafting`, for a key the reviewer invented. */
function humanizeSkillKey(key: string): string {
  return key
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export type SyntheticReviewInput =
  /** `displayName`, not a new track id — see reviewSyntheticLevel(). */
  | { decision: 'promote'; displayName?: string }
  | { decision: 'correct'; skills: SyntheticSkillInput[] }
  /** `aliasLevelId`: the curated level the rejected title should resolve to. */
  | { decision: 'reject'; aliasLevelId?: string };

export type SyntheticReviewResult = {
  levelId: string;
  decision: SyntheticReviewDecision;
  /** role_level_synthesis.status after the decision — what a human decided. */
  status: 'active' | 'promoted' | 'rejected';
  /** false when the decision had already been applied: a repeat is a no-op. */
  changed: boolean;
  /** reject only: the outcome of re-pointing the title at a curated level. */
  alias: AliasApplyOutcome | null;
  /** reject only: how many profiles were left to re-resolve. */
  clearedProfiles: number;
};

type SynthesisRow = {
  normalizedTitle: string;
  rawTitle: string;
  status: string;
};

/** Stable identity of an expectation set, so a repeated `correct` is detectable. */
function expectationFingerprint(
  rows: Array<{ skillKey: string; importance: string; minProficiency: number }>,
): string {
  return rows
    .map((r) => `${r.skillKey}:${r.importance}:${r.minProficiency}`)
    .sort()
    .join('|');
}

/**
 * Act on a reviewer's decision about a synthesized level.
 *
 * Every decision is idempotent — repeating it is a no-op reported as
 * `changed: false`, never an error — and `role_level_synthesis.status` stays
 * the record of what a human decided. Returns `null` only when there is no
 * synthesized level to act on, which the route turns into a 404.
 */
export async function reviewSyntheticLevel(
  levelId: string,
  reviewerId: string,
  input: SyntheticReviewInput,
): Promise<SyntheticReviewResult | null> {
  const db = getDb();
  const [row] = await db
    .select({
      normalizedTitle: roleLevelSynthesis.normalized_title,
      rawTitle: roleLevelSynthesis.raw_title,
      status: roleLevelSynthesis.status,
    })
    .from(roleLevelSynthesis)
    .where(eq(roleLevelSynthesis.level_id, levelId))
    .limit(1);

  if (!row) {
    // A rejected level and its provenance row go together (the row's level_id
    // FK cascades), so for `reject` "already gone" is the same answer as "just
    // rejected" rather than a 404 — that is what makes a repeat a no-op.
    // Promote and correct have nothing left to act on.
    if (input.decision !== 'reject') return null;
    return {
      levelId,
      decision: 'reject',
      status: 'rejected',
      changed: false,
      alias: null,
      clearedProfiles: 0,
    };
  }

  if (input.decision === 'promote') {
    return promoteSyntheticLevel(levelId, reviewerId, row, input.displayName);
  }
  if (input.decision === 'correct') {
    return correctSyntheticLevel(levelId, reviewerId, row, input.skills);
  }
  return rejectSyntheticLevel(levelId, reviewerId, row, input.aliasLevelId);
}

/**
 * Turn a guess into curated taxonomy.
 *
 * The `track_id` deliberately does not move: every
 * `profiles.resolved_current_level_id` and `role_resolution_meta.trackId`
 * already points at these ids, so renaming would strand them. Curated-ness is
 * the flag; an optional `displayName` carries the rest of the change.
 */
async function promoteSyntheticLevel(
  levelId: string,
  reviewerId: string,
  row: SynthesisRow,
  displayName?: string,
): Promise<SyntheticReviewResult> {
  const base = {
    levelId,
    decision: 'promote' as const,
    status: 'promoted' as const,
    alias: null,
    clearedProfiles: 0,
  };
  if (row.status === 'promoted') return { ...base, changed: false };

  const db = getDb();
  await db.transaction(async (tx) => {
    const [level] = await tx
      .update(roleLevels)
      .set({ is_synthetic: false })
      .where(eq(roleLevels.level_id, levelId))
      .returning({ trackId: roleLevels.track_id });

    if (level?.trackId) {
      await tx
        .update(roleTracks)
        .set({
          is_synthetic: false,
          ...(displayName ? { display_name: displayName } : {}),
        })
        .where(eq(roleTracks.track_id, level.trackId));
    }

    // The synthesis writer created any missing skills as verified=false; a
    // human signing off on the level signs off on its skill keys too.
    const keys = await tx
      .select({ skillKey: roleLevelSkills.skill_key })
      .from(roleLevelSkills)
      .where(eq(roleLevelSkills.level_id, levelId));
    if (keys.length > 0) {
      await tx
        .update(skills)
        .set({ verified: true, updated_at: new Date() })
        .where(
          inArray(
            skills.key,
            keys.map((k) => k.skillKey),
          ),
        );
    }

    await tx
      .update(roleLevelSynthesis)
      .set({ status: 'promoted', reviewed_at: new Date() })
      .where(eq(roleLevelSynthesis.normalized_title, row.normalizedTitle));
  });

  log.info({ event: 'taxonomy.synthetic.promoted', levelId, reviewerId });
  return { ...base, changed: true };
}

/**
 * Replace the level's expectations, keeping the level and its alias — the users
 * already resolved through it stay resolved, they are just asked about the
 * corrected skill set from their next question on.
 */
async function correctSyntheticLevel(
  levelId: string,
  reviewerId: string,
  row: SynthesisRow,
  wanted: SyntheticSkillInput[],
): Promise<SyntheticReviewResult> {
  const db = getDb();
  const existing = await db
    .select({
      skillKey: roleLevelSkills.skill_key,
      importance: roleLevelSkills.importance,
      minProficiency: roleLevelSkills.min_proficiency,
    })
    .from(roleLevelSkills)
    .where(eq(roleLevelSkills.level_id, levelId));

  const base = {
    levelId,
    decision: 'correct' as const,
    status: (row.status === 'promoted' ? 'promoted' : 'active') as
      | 'active'
      | 'promoted',
    alias: null,
    clearedProfiles: 0,
  };

  // Re-submitting the same set writes nothing rather than churning the rows and
  // the reviewed_at stamp.
  if (expectationFingerprint(existing) === expectationFingerprint(wanted)) {
    return { ...base, changed: false };
  }

  await db.transaction(async (tx) => {
    // Any skill key the catalog does not have yet must be created first.
    // role_level_skills.skill_key has no foreign key, so inserting an unknown
    // key here succeeds — and then user_skills.skill_key, which *does* reference
    // skills(key) (infra/sql/009 line 25), rejects the user's first answer. The
    // questionnaire would render perfectly and 500 on submit. This is the same
    // failure the synthesis writer's step 3 exists to prevent, and a reviewer
    // typing a new key in the admin UI reaches it just as easily.
    // verified=false is the established convention for a key created from
    // activity rather than curation: valid on a profile, excluded from the
    // search and recommendation catalog until an admin promotes it.
    await tx
      .insert(skills)
      .values(
        wanted.map((s) => ({
          key: s.skillKey,
          label: s.label ?? humanizeSkillKey(s.skillKey),
          category: 'other',
          verified: false,
        })),
      )
      .onConflictDoNothing({ target: skills.key });

    await tx.delete(roleLevelSkills).where(eq(roleLevelSkills.level_id, levelId));
    await tx.insert(roleLevelSkills).values(
      wanted.map((s) => ({
        level_id: levelId,
        skill_key: s.skillKey,
        importance: s.importance,
        min_proficiency: s.minProficiency,
        source: 'editorial_review',
      })),
    );
    await tx
      .update(roleLevelSynthesis)
      .set({ reviewed_at: new Date() })
      .where(eq(roleLevelSynthesis.normalized_title, row.normalizedTitle));
  });

  log.info({
    event: 'taxonomy.synthetic.corrected',
    levelId,
    reviewerId,
    skillCount: wanted.length,
  });
  return { ...base, changed: true };
}

/**
 * Remove a synthesized level, leaving the users who resolved through it
 * resolvable rather than pointing at a deleted row.
 *
 * `profiles_resolved_current_level_id_fkey` has no cascade, so the delete fails
 * while any profile still references the level: nulling the pointer and
 * dropping the matching `role_resolution_meta` leg in the same transaction is
 * what makes the reject path work at all. Those users simply re-resolve on
 * their next `/baseline/next` call.
 */
async function rejectSyntheticLevel(
  levelId: string,
  reviewerId: string,
  row: SynthesisRow,
  aliasLevelId?: string,
): Promise<SyntheticReviewResult> {
  const db = getDb();
  if (row.status === 'rejected') {
    return {
      levelId,
      decision: 'reject',
      status: 'rejected',
      changed: false,
      alias: null,
      clearedProfiles: 0,
    };
  }

  let clearedProfiles = 0;
  await db.transaction(async (tx) => {
    // Audited before the delete: status is the record of the decision, even
    // though the cascade takes the row with the level a moment later.
    await tx
      .update(roleLevelSynthesis)
      .set({ status: 'rejected', reviewed_at: new Date() })
      .where(eq(roleLevelSynthesis.normalized_title, row.normalizedTitle));

    const clearedCurrent = await tx
      .update(profiles)
      .set({
        resolved_current_level_id: null,
        role_resolution_meta: sql`${profiles.role_resolution_meta} - 'current'`,
      })
      .where(eq(profiles.resolved_current_level_id, levelId))
      .returning({ userId: profiles.user_id });

    // The target leg is never synthesized, but its FK has no cascade either —
    // a stray reference would fail the delete just as loudly.
    const clearedTarget = await tx
      .update(profiles)
      .set({
        resolved_target_level_id: null,
        role_resolution_meta: sql`${profiles.role_resolution_meta} - 'target'`,
      })
      .where(eq(profiles.resolved_target_level_id, levelId))
      .returning({ userId: profiles.user_id });

    // The questionnaire target leg. Unlike the two above, this column's FK is
    // ON DELETE SET NULL, so the database would clear it on the delete below
    // and it can never block a reject — verified by removing this block and
    // watching the reject path still succeed.
    //
    // It is cleared explicitly anyway, for two reasons. The count reported to
    // the reviewer should be the real number of affected Risers, and a profile
    // whose only reference is this column is still a Riser whose questionnaire
    // is about to change; an undercount tells the reviewer this rejection is
    // cheaper than it is. And the behaviour should not silently depend on which
    // FK action a future migration happens to pick. The meta blob has no
    // cascade of any kind, so dropping `questionnaireTarget` from it is not
    // optional at all — leaving it would keep a rejected level's title on the
    // Riser's next question.
    const clearedQuestionnaireTarget = await tx
      .update(profiles)
      .set({
        questionnaire_target_level_id: null,
        role_resolution_meta: sql`${profiles.role_resolution_meta} - 'questionnaireTarget'`,
      })
      .where(eq(profiles.questionnaire_target_level_id, levelId))
      .returning({ userId: profiles.user_id });

    clearedProfiles = new Set(
      [
        ...clearedCurrent,
        ...clearedTarget,
        ...clearedQuestionnaireTarget,
      ].map((r) => r.userId),
    ).size;

    // role_level_skills, role_aliases and role_level_synthesis all cascade.
    await tx.delete(roleLevels).where(eq(roleLevels.level_id, levelId));
  });

  // Re-point the title only after the delete: apply-alias refuses a normalized
  // key another level still owns, and the synthetic level owned this one until
  // its alias rows went with it.
  const alias = aliasLevelId
    ? await postApplyAlias({ levelId: aliasLevelId, alias: row.rawTitle })
    : null;

  log.info({
    event: 'taxonomy.synthetic.rejected',
    levelId,
    reviewerId,
    clearedProfiles,
    aliasLevelId: aliasLevelId ?? null,
    aliasApplied: alias?.applied ?? null,
  });
  return {
    levelId,
    decision: 'reject',
    status: 'rejected',
    changed: true,
    alias,
    clearedProfiles,
  };
}
