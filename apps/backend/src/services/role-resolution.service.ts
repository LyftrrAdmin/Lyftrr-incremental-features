import { eq } from 'drizzle-orm';
import pino from 'pino';
import { config } from '../config';
import { getDb } from '../db';
import {
  lifterSkills,
  profiles,
  taxonomyEditorialQueue,
  userSkills,
  users,
  type RoleResolutionLegMeta,
  type RoleResolutionMeta,
} from '../db/schema';
import {
  buildRoleResolutionInput,
  computeRoleResolutionInputHash,
  getResolvedLevelFromMeta,
  shouldReusePersistedRoleResolution,
  type ResolveProfileRolesResult,
  type ResolvedLevelDTO,
  type RoleResolutionInput,
} from './role-resolution.utils';

export {
  buildRoleResolutionInput,
  computeRoleResolutionInputHash,
  getResolvedLevelFromMeta,
  shouldReusePersistedRoleResolution,
} from './role-resolution.utils';
export type {
  RoleResolutionInput,
  ResolveProfileRolesResult,
  ResolvedLevelDTO,
} from './role-resolution.utils';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'role-resolution' },
});

type UserType = 'riser' | 'lifter' | 'both';

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string =>
      typeof item === 'string' && item.trim().length > 0,
  );
}

async function fetchSkillProficiency(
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

/**
 * Resolve both role legs through the AI service.
 *
 * `userId` opts this call into LLM role synthesis for the *current* leg: the AI
 * service only synthesizes when `allow_synthesis` and its own
 * `role_synthesis_enabled` flag are both on, and it uses the id for the
 * per-user cap and for attribution on the provenance row. It is threaded from
 * the caller rather than read from a global so the cap can never be attributed
 * to the wrong user.
 */
export async function callAiResolveProfileRoles(
  input: RoleResolutionInput,
  userId?: string | null,
): Promise<ResolveProfileRolesResult | null> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key) {
    log.warn({ event: 'role.resolution.ai_unconfigured' });
    return null;
  }

  const ctrl = new AbortController();
  // 20 s, not 15. The AI service may now run two synthesis stages for one
  // request (current and target). They run concurrently there, so the wall
  // clock is about one synthesis rather than two -- but one synthesis is
  // bounded at 12 s by role_synthesis_timeout_seconds and phase 2 measured p95
  // at 10.1 s, which leaves 15 s with no usable margin.
  //
  // The failure this avoids is the bad kind: on abort the response is discarded
  // and nothing is persisted here, while the AI service has already committed
  // the synthetic rows. The work is done and thrown away, and the user sees a
  // failure that looks like an outage. Lowering this back to 15 s restores that.
  const timeout = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(`${base}/internal/taxonomy/resolve-profile-roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Api-Key': key,
      },
      body: JSON.stringify({
        current_role: input.currentRole,
        target_role: input.targetRole,
        skill_keys: input.skillKeys,
        skill_proficiency: input.skillProficiency,
        years_experience: input.yearsExperience,
        resolve_target: input.resolveTarget,
        industry: input.industry,
        professional_function: input.professionalFunction,
        allow_synthesis: true,
        // Sent unconditionally. The AI service's own
        // role_synthesis_target_enabled is the real switch, so the rollout is
        // one env change on one service rather than a coordinated deploy.
        allow_target_synthesis: true,
        user_id: userId ?? null,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      log.warn({ event: 'role.resolution.ai_http_error', status: res.status });
      return null;
    }
    return (await res.json()) as ResolveProfileRolesResult;
  } catch (err) {
    log.warn({ event: 'role.resolution.ai_fetch_error', err: String(err) });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function dtoFromPersistedLeg(
  leg: RoleResolutionLegMeta | undefined,
): ResolvedLevelDTO | null {
  if (!leg) return null;
  return {
    level_id: leg.levelId,
    track_id: leg.trackId,
    ordinal: leg.ordinal,
    canonical_title: leg.canonicalTitle,
    confidence: leg.confidence,
    method: leg.method,
    score: leg.score,
  };
}

function legMetaFromDto(
  dto: ResolvedLevelDTO | null,
  inputHash: string,
): RoleResolutionLegMeta | undefined {
  if (!dto) return undefined;
  return {
    levelId: dto.level_id,
    trackId: dto.track_id,
    ordinal: dto.ordinal,
    canonicalTitle: dto.canonical_title,
    confidence: dto.confidence,
    method: dto.method,
    score: dto.score,
    resolvedAt: new Date().toISOString(),
    inputHash,
  };
}

export async function syncLifterSkills(
  lifterId: string,
  expertiseAreas: string[],
): Promise<void> {
  const db = getDb();
  const keys = [...new Set(expertiseAreas.filter(Boolean))];
  await db.transaction(async (tx) => {
    await tx.delete(lifterSkills).where(eq(lifterSkills.lifter_id, lifterId));
    if (keys.length === 0) return;
    await tx.insert(lifterSkills).values(
      keys.map((skillKey) => ({
        lifter_id: lifterId,
        skill_key: skillKey,
        proficiency: 'intermediate',
      })),
    );
  });
}

async function enqueueTaxonomyProposal(
  userId: string,
  title: string,
  input: RoleResolutionInput,
): Promise<void> {
  const base = config.AI_SERVICE_URL?.replace(/\/$/, '');
  const key = config.AI_INTERNAL_API_KEY;
  if (!base || !key || !title.trim()) return;

  try {
    const res = await fetch(`${base}/internal/taxonomy/propose-alias`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Api-Key': key,
      },
      body: JSON.stringify({
        title,
        skill_keys: input.skillKeys,
        years_experience: input.yearsExperience,
        industry: input.industry,
        near_match_level_ids: [],
      }),
    });
    if (!res.ok) return;
    const proposal = (await res.json()) as {
      action: string;
      level_id?: string;
      alias?: string;
      track_id?: string;
      canonical_title?: string;
      aliases?: string[];
      rationale?: string;
    };
    if (proposal.action === 'none') return;

    const db = getDb();
    await db.insert(taxonomyEditorialQueue).values({
      status: 'pending',
      proposed_by: userId,
      proposal: {
        action: proposal.action as 'add_alias' | 'propose_level',
        level_id: proposal.level_id,
        alias: proposal.alias,
        track_id: proposal.track_id,
        canonical_title: proposal.canonical_title,
        aliases: proposal.aliases,
        title,
        context: { rationale: proposal.rationale },
      },
    });
  } catch (err) {
    log.warn({
      event: 'role.resolution.taxonomy_assist_failed',
      err: String(err),
    });
  }
}

export async function resolveAndPersistProfileRoles(
  userId: string,
  userType?: UserType,
): Promise<ResolveProfileRolesResult | null> {
  const db = getDb();
  let resolvedType = userType;
  if (!resolvedType) {
    const [userRow] = await db
      .select({ userType: users.user_type })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    resolvedType = (userRow?.userType as UserType) ?? 'riser';
  }
  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.user_id, userId))
    .limit(1);
  if (!profile) return null;

  const input = buildRoleResolutionInput(profile, resolvedType);
  input.skillProficiency = await fetchSkillProficiency(userId);
  const inputHash = computeRoleResolutionInputHash(input);

  // Only demand a fresh questionnaire-target leg when something will read it
  // and the profile could actually have one. See the note on
  // shouldReusePersistedRoleResolution: passing this unconditionally would make
  // every profile in the database stale at once.
  const requireQuestionnaireTarget =
    config.TARGET_ROLE_READINESS_ENABLED &&
    input.resolveTarget &&
    Boolean(profile.target_role?.trim());

  if (
    shouldReusePersistedRoleResolution(
      inputHash,
      profile.role_resolution_meta,
      input.resolveTarget,
      requireQuestionnaireTarget,
    )
  ) {
    log.info({ event: 'role.resolution.cache_hit', userId });
    return {
      current: dtoFromPersistedLeg(profile.role_resolution_meta?.current),
      target: input.resolveTarget
        ? dtoFromPersistedLeg(profile.role_resolution_meta?.target)
        : null,
      questionnaire_target: input.resolveTarget
        ? dtoFromPersistedLeg(
            profile.role_resolution_meta?.questionnaireTarget,
          )
        : null,
    };
  }

  const result = await callAiResolveProfileRoles(input, userId);
  if (!result) return null;

  const meta: RoleResolutionMeta = {};
  const currentLeg = legMetaFromDto(result.current, inputHash);
  const targetLeg = legMetaFromDto(result.target, inputHash);
  const questionnaireTargetLeg = legMetaFromDto(
    result.questionnaire_target ?? null,
    inputHash,
  );
  if (currentLeg) meta.current = currentLeg;
  if (targetLeg) meta.target = targetLeg;
  if (questionnaireTargetLeg) meta.questionnaireTarget = questionnaireTargetLeg;

  await db
    .update(profiles)
    .set({
      resolved_current_level_id: result.current?.level_id ?? null,
      // Unchanged: still `result.target`, never `result.questionnaire_target`.
      // This is the line invariant I1 is about.
      resolved_target_level_id: result.target?.level_id ?? null,
      questionnaire_target_level_id:
        result.questionnaire_target?.level_id ?? null,
      role_resolution_meta: Object.keys(meta).length > 0 ? meta : null,
    })
    .where(eq(profiles.user_id, userId));

  if (resolvedType === 'lifter' || resolvedType === 'both') {
    const expertise = normalizeStringArray(profile.expertise_areas);
    await syncLifterSkills(userId, expertise);
  }

  if (
    !result.current ||
    result.current.confidence === 'low' ||
    result.current.method === 'unresolved'
  ) {
    void enqueueTaxonomyProposal(userId, input.currentRole, input);
  }
  if (
    input.resolveTarget &&
    input.targetRole.trim() &&
    (!result.target || result.target.confidence === 'low')
  ) {
    void enqueueTaxonomyProposal(userId, input.targetRole, input);
  }

  log.info({
    event: 'role.resolution.persisted',
    userId,
    currentLevelId: result.current?.level_id ?? null,
    targetLevelId: result.target?.level_id ?? null,
  });

  return result;
}
