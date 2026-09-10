import { and, asc, count, eq, ilike, inArray, not, or, sql } from 'drizzle-orm';
import { getDb } from '../db';
import {
  availabilityWindows,
  lifterSkills,
  profiles,
  serviceOfferings,
  sessions,
  users,
  verificationStatus,
  type RoleResolutionMeta,
} from '../db/schema';
import {
  EXPERIENCE_BANDS,
  type LifterCard,
  type LifterProfile,
  type LiftersQuery,
  type LiftersResponse,
} from '../contracts/connect';
import { planSlugSchema, type PlanSlug } from '../contracts/trajectory';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { hasFeature } from '../lib/plan-features';
import { matchDetailForLifter, matchScoresForLifters, riserMatchCacheKey } from './lifter-match.service';
import { getResolvedLevelFromMeta } from './role-resolution.utils';
import { computeJourneyFit, scoreLifterWithinTier, ratingAvgToScore100 } from './lifter-match.utils';
import { getRedisClient } from '../lib/redis';
import { scheduleLifterMatchCacheBuild } from '../workers/lifter-match-cache.queue';
import { recordSkillSearchEvents } from './skills-demand.service';

const LIFTER_TYPES = or(
  eq(users.user_type, 'lifter'),
  eq(users.user_type, 'both'),
)!;

export function buildLifterTitle(
  role: string | null | undefined,
  company: string | null | undefined,
): string {
  return [role, company].filter(Boolean).join(', ');
}

export function mapExpertiseTags(
  areas: string[] | null | undefined,
  max = 5,
): string[] {
  return (areas ?? []).slice(0, max);
}

/** Split a search query into its individual keywords (whitespace-separated, trimmed). */
export function splitSearchKeywords(q: string | null | undefined): string[] {
  if (!q) return [];
  return q.trim().split(/\s+/).filter(Boolean);
}

/** Escape ILIKE pattern metacharacters so a keyword is matched literally (default '\' escape). */
export function escapeLikePattern(keyword: string): string {
  return keyword.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Whether this plan can book Lifters at all — Discover cannot (browse only,
 * dashboard parity); Rise/Accelerate can, subject to `plans.session_limit`
 * enforced at the actual booking call (sessions.service.ts's bookSession),
 * not here. This is an informational badge on browse/profile cards, not the
 * enforcement point — it doesn't check whether this month's quota is already
 * used, since that would mean threading a monthly-count query through every
 * read-only browse/profile response for a cosmetic flag. A Riser who's used
 * their quota still sees `bookable: true` here but gets a real
 * session_quota_reached error from the actual booking call. */
export async function computeBookable(plan: PlanSlug): Promise<boolean> {
  return hasFeature(plan, 'lifterBooking');
}

/** Higher rating first; null ratings last; ties broken by name. */
export function compareLiftersByRating(
  a: Pick<LifterCard, 'rating' | 'name'>,
  b: Pick<LifterCard, 'rating' | 'name'>,
): number {
  if (a.rating !== null && b.rating !== null) {
    if (b.rating !== a.rating) return b.rating - a.rating;
  } else if (a.rating !== null) {
    return -1;
  } else if (b.rating !== null) {
    return 1;
  }
  return a.name.localeCompare(b.name);
}

type CardRow = {
  lifterId: string;
  name: string;
  photoUrl: string | null;
  currentRole: string | null;
  currentCompany: string | null;
  bio: string | null;
  yearsExperience: (typeof EXPERIENCE_BANDS)[number] | null;
  expertiseAreas: string[] | null;
  ratingAvg: string | null;
  ratingCount: number;
  minInr: number | null;
  maxInr: number | null;
};

/** Shared row → card mapping (minus match_score, attached separately by each sort path). */
function toCardBase(row: CardRow, bookable: boolean): LifterCard {
  return {
    lifter_id: row.lifterId,
    name: row.name,
    title: buildLifterTitle(row.currentRole, row.currentCompany),
    bio: row.bio ?? null,
    years_experience: row.yearsExperience ?? null,
    expertise_tags: mapExpertiseTags(row.expertiseAreas),
    rating: row.ratingAvg !== null ? Number(row.ratingAvg) : null,
    review_count: row.ratingCount,
    price:
      row.minInr !== null && row.maxInr !== null
        ? { min_inr: row.minInr, max_inr: row.maxInr }
        : null,
    photo_url: row.photoUrl,
    bookable,
    match_score: null,
  };
}

export async function getLifters(
  ctx: TrajectoryAuthContext,
  params: LiftersQuery,
): Promise<LiftersResponse> {
  const db = getDb();
  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  const bookable = await computeBookable(plan);

  // SQL-level filters (cheap indexed column comparisons)
  // Case-insensitive + trimmed: `industry` was free text before the onboarding
  // form switched to a canonical dropdown, so existing rows may carry variant
  // casing/whitespace (e.g. "Tech", " technology ") that a strict eq() would miss.
  // `industry`/`experience` are now multi-select (connect-lifter/page.tsx's
  // checkbox groups) — a Lifter matches if they fall in ANY selected value, not
  // just one. `industry` still needs the per-value case-insensitive/trim
  // comparison above, so it's an OR of that same sql condition per selected value
  // rather than a single inArray(); `experience` is a real enum column with no
  // normalization need, so it uses Drizzle's inArray() directly.
  const industryFilter =
    params.industry && params.industry.length > 0
      ? or(
          ...params.industry.map(
            (industry) => sql`lower(trim(${profiles.industry})) = lower(trim(${industry}))`,
          ),
        )
      : undefined;
  const experienceFilter =
    params.experience && params.experience.length > 0
      ? inArray(profiles.years_experience, params.experience)
      : undefined;

  // Case-insensitive, JSON-element match against the real onboarding-collected
  // languages array (profiles.languages, populated by settings/profile/edit) —
  // quote-wrapped so a value only matches a real array element, not an
  // incidental substring, same `::text ILIKE` idiom this file already uses for
  // expertise_areas (searchFilter below) rather than a new jsonb-casting
  // technique for one more filter.
  const languageFilter =
    params.language && params.language.length > 0
      ? or(
          ...params.language.map((lang) => {
            const pattern = `%"${escapeLikePattern(lang)}"%`;
            return sql`${profiles.languages}::text ILIKE ${pattern}`;
          }),
        )
      : undefined;

  // Coarse "do they generally take sessions on this day" filter — EXISTS a
  // recurring availability_windows row for one of the selected days. Same
  // EXISTS-subquery shape as categoryFilter below. See the `availability`
  // param's doc comment in contracts/connect.ts for what this deliberately
  // does not account for (blackouts, already-booked slots).
  const availabilityFilter =
    params.availability && params.availability.length > 0
      ? sql`${users.id} IN (
          SELECT ${availabilityWindows.lifter_id} FROM ${availabilityWindows}
          WHERE ${inArray(availabilityWindows.day_of_week, params.availability)}
        )`
      : undefined;

  // Lifters with at least one active, approved offering in this category —
  // an EXISTS-style subquery so it composes into whereClause like priceFilter,
  // without adding a join that would fan out rows per matching offering.
  const categoryFilter = params.category
    ? sql`${users.id} IN (
        SELECT ${serviceOfferings.lifter_id} FROM ${serviceOfferings}
        WHERE ${serviceOfferings.category} = ${params.category}
          AND ${serviceOfferings.is_active} = true
          AND ${serviceOfferings.approval_status} = 'approved'
      )`
    : undefined;

  // Keyword search: every keyword must match name, role, company, or an expertise
  // tag (keyword-AND). expertise_areas is a json string[], so it's cast to text and
  // matched literally — keeping all four fields in one OR group preserves the OR
  // semantics that an in-memory split would break.
  const keywords = splitSearchKeywords(params.q);
  const searchFilter = keywords.length
    ? and(
        ...keywords.map((keyword) => {
          const pattern = `%${escapeLikePattern(keyword)}%`;
          return or(
            ilike(users.name, pattern),
            ilike(profiles.current_role, pattern),
            ilike(profiles.current_company, pattern),
            sql`${profiles.expertise_areas}::text ILIKE ${pattern}`,
          );
        }),
      )
    : undefined;

  // Per-lifter price range, aggregated once over active offerings. Joined inline
  // (LEFT JOIN) rather than fetched in a second round trip — Connect is read-hot,
  // so halving DB round trips per request matters more than the tiny extra scan.
  const priceAgg = db
    .select({
      lifterId: serviceOfferings.lifter_id,
      minInr: sql<number | null>`min(${serviceOfferings.price_inr})::int`.as(
        'min_inr',
      ),
      maxInr: sql<number | null>`max(${serviceOfferings.price_inr})::int`.as(
        'max_inr',
      ),
    })
    .from(serviceOfferings)
    .where(
      and(
        eq(serviceOfferings.is_active, true),
        eq(serviceOfferings.approval_status, 'approved'),
      ),
    )
    .groupBy(serviceOfferings.lifter_id)
    .as('price_agg');

  // Price filter pushed to SQL (needs the aggregated price columns, hence after the
  // priceAgg join below) — a `>=`/`<=` comparison against a LEFT-JOINed NULL column
  // already evaluates to NULL/false in SQL, so lifters with no active priced offering
  // are naturally excluded the moment either bound is supplied, with no separate
  // IS NOT NULL check needed. Only applied when a bound was actually requested, to
  // match the previous in-memory filter's exact behavior (no price filter → no price
  // presence requirement either).
  const priceFilter =
    params.price_min !== undefined || params.price_max !== undefined
      ? and(
          params.price_min !== undefined
            ? sql`${priceAgg.maxInr} >= ${params.price_min}`
            : undefined,
          params.price_max !== undefined
            ? sql`${priceAgg.minInr} <= ${params.price_max}`
            : undefined,
        )
      : undefined;

  const whereClause = and(
    LIFTER_TYPES,
    industryFilter,
    experienceFilter,
    languageFilter,
    availabilityFilter,
    categoryFilter,
    searchFilter,
    priceFilter,
  );

  // Both branches below share the exact same FROM/JOIN/WHERE shape (drizzle has no
  // reusable "from a builder" entry point, so the join chain is duplicated) —
  // a lightweight COUNT for pagination's `total` (same regardless of sort — Browse
  // is a directory, every eligible Lifter counts toward `total` whether or not they
  // share a skill with the Riser), and the actual page of rows.
  const [{ total }] = await db
    .select({ total: count() })
    .from(users)
    .innerJoin(profiles, eq(profiles.user_id, users.id))
    .innerJoin(
      verificationStatus,
      and(
        eq(verificationStatus.user_id, users.id),
        eq(verificationStatus.status, 'approved'),
      ),
    )
    .leftJoin(priceAgg, eq(priceAgg.lifterId, users.id))
    .where(whereClause);

  const offset = (params.page - 1) * params.limit;

  // Relevance-sort needs the Riser's own needed skills to rank against — a Riser
  // with no stated skills has nothing to rank relevance by, so falls back to
  // rating-sort entirely (same "no needed skills -> nothing to score" convention
  // matchScoresForLifters already uses).
  let neededSkills: string[] = [];
  let riserMeta: RoleResolutionMeta | null = null;
  if (params.sort === 'relevance') {
    const [riserProfile] = await db
      .select({ meta: profiles.role_resolution_meta, skills: profiles.skills })
      .from(profiles)
      .where(eq(profiles.user_id, ctx.userId))
      .limit(1);
    riserMeta = (riserProfile?.meta as RoleResolutionMeta | null) ?? null;
    // Slice-then-dedupe, matching matchScoresForLifters/matchScoreForLifter exactly.
    neededSkills = [
      ...new Set(
        ((riserProfile?.skills as string[] | null) ?? [])
          .slice(0, 5)
          .filter(Boolean),
      ),
    ];
    if (neededSkills.length > 0) {
      // Fire-and-forget — a demand-tracking write must never slow down or fail
      // a Connect search. Powers the Lifter dashboard's "Skills in Demand" panel.
      void recordSkillSearchEvents(neededSkills).catch((err) => {
        console.error('[connect-lifters] failed to record skill search events', err);
      });
    }
  }

  let lifters: LifterCard[];

  const cacheKey = riserMatchCacheKey(ctx.userId);
  const cacheExists =
    params.sort === 'relevance' && neededSkills.length > 0
      ? (await getRedisClient().exists(cacheKey)) === 1
      : false;

  if (params.sort === 'relevance' && neededSkills.length > 0 && cacheExists) {
    // Warm cache hit. IMPORTANT: read the Riser's already-ranked candidate list
    // from Redis FIRST (ZREVRANGE, bounded batches), and only query SQL for those
    // specific IDs (`WHERE id IN (...)`) — never the full eligible+filtered
    // population. An earlier version of this branch still fetched *every* eligible
    // Lifter on every request (just skipping the skill-matching join), which
    // improved single-request latency but did NOT fix the connection-pool
    // starvation DRIFT-024's load test found — a real concurrent-load re-test after
    // that first version confirmed the pool still saturated under load, because
    // every request still held a connection for a ~100ms+, thousands-of-rows scan.
    // This version bounds each request's SQL work to a small batch regardless of
    // total platform size.
    const redisClient = getRedisClient();
    const needed = offset + params.limit;
    const RELEVANCE_BATCH_SIZE = 300;
    const MAX_BATCH_ROUNDS = 15; // safety cap: ~4,500 candidates before giving up

    const scoredMatches: { row: CardRow; matchScore: number }[] = [];
    const allScoredIds: string[] = [];
    let redisOffset = 0;
    let exhaustedZset = false;

    for (let round = 0; round < MAX_BATCH_ROUNDS && scoredMatches.length < needed; round++) {
      const batch = await redisClient.zrevrange(
        cacheKey,
        redisOffset,
        redisOffset + RELEVANCE_BATCH_SIZE - 1,
        'WITHSCORES',
      );
      if (batch.length === 0) {
        exhaustedZset = true;
        break;
      }

      const batchIds: string[] = [];
      const scoreById = new Map<string, number>();
      for (let i = 0; i < batch.length; i += 2) {
        batchIds.push(batch[i]);
        scoreById.set(batch[i], Number(batch[i + 1]));
        allScoredIds.push(batch[i]);
      }

      const batchRows = await db
        .select({
          lifterId: users.id,
          name: users.name,
          photoUrl: users.avatar_url,
          currentRole: profiles.current_role,
          currentCompany: profiles.current_company,
          bio: profiles.bio,
          yearsExperience: profiles.years_experience,
          expertiseAreas: profiles.expertise_areas,
          ratingAvg: profiles.rating_avg,
          ratingCount: profiles.rating_count,
          minInr: priceAgg.minInr,
          maxInr: priceAgg.maxInr,
        })
        .from(users)
        .innerJoin(profiles, eq(profiles.user_id, users.id))
        .innerJoin(
          verificationStatus,
          and(
            eq(verificationStatus.user_id, users.id),
            eq(verificationStatus.status, 'approved'),
          ),
        )
        .leftJoin(priceAgg, eq(priceAgg.lifterId, users.id))
        .where(and(whereClause, inArray(users.id, batchIds)));

      for (const row of batchRows) {
        const score = scoreById.get(row.lifterId);
        if (score !== undefined) scoredMatches.push({ row, matchScore: score });
      }

      redisOffset += RELEVANCE_BATCH_SIZE;
      if (batchIds.length < RELEVANCE_BATCH_SIZE) {
        exhaustedZset = true;
        break;
      }
    }

    // Already fetched in descending-score batches, but SQL's IN(...) doesn't
    // preserve input order and a lifter can appear in the wrong relative position
    // if two batches' rows come back interleaved — cheap to just re-sort the
    // (bounded) accumulated set once. Ties broken by rating then name, matching
    // the cache-miss branch's comparator below — this tiebreak was missing here
    // until a real-ratings scale test on lyftrr_perftest surfaced it: with every
    // Lifter's rating null (the seed data's original state), a missing tiebreak
    // was indistinguishable from a working one, since compareLiftersByRating's own
    // null-vs-null case falls through to name anyway.
    scoredMatches.sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return compareLiftersByRating(
        { rating: a.row.ratingAvg !== null ? Number(a.row.ratingAvg) : null, name: a.row.name },
        { rating: b.row.ratingAvg !== null ? Number(b.row.ratingAvg) : null, name: b.row.name },
      );
    });

    const scoredCount = scoredMatches.length;
    const pageFromScored =
      offset < scoredCount ? scoredMatches.slice(offset, offset + params.limit) : [];

    // Zero-overlap tail fallback: a Lifter with no shared skill is never in the
    // cache at all (buildRiserMatchCache only ZADDs candidates with real coverage —
    // see lifter-match.service.ts), so a Riser paging past every real match needs
    // one bounded extra query to keep Browse's "show everyone eventually" behavior,
    // ordered by rating since there's no relevance signal for these. Reachable only
    // once the ZSET itself is exhausted (not just this page's batch loop stopping
    // early because it already had enough). The tail's own offset/limit is computed
    // against this exact page's remaining slots, not the whole scored prefix —
    // appending tail rows at the wrong absolute position previously produced a
    // truncated page for any Riser paging past their scored population.
    let pageFromTail: CardRow[] = [];
    const stillNeeded = params.limit - pageFromScored.length;
    if (stillNeeded > 0 && exhaustedZset) {
      const tailOffset = Math.max(0, offset - scoredCount);
      const tailRows = await db
        .select({
          lifterId: users.id,
          name: users.name,
          photoUrl: users.avatar_url,
          currentRole: profiles.current_role,
          currentCompany: profiles.current_company,
          bio: profiles.bio,
          yearsExperience: profiles.years_experience,
          expertiseAreas: profiles.expertise_areas,
          ratingAvg: profiles.rating_avg,
          ratingCount: profiles.rating_count,
          minInr: priceAgg.minInr,
          maxInr: priceAgg.maxInr,
        })
        .from(users)
        .innerJoin(profiles, eq(profiles.user_id, users.id))
        .innerJoin(
          verificationStatus,
          and(
            eq(verificationStatus.user_id, users.id),
            eq(verificationStatus.status, 'approved'),
          ),
        )
        .leftJoin(priceAgg, eq(priceAgg.lifterId, users.id))
        .where(
          allScoredIds.length > 0
            ? and(whereClause, not(inArray(users.id, allScoredIds)))
            : whereClause,
        )
        .orderBy(
          sql`${profiles.rating_avg} is null`,
          sql`${profiles.rating_avg} desc`,
          asc(users.name),
        )
        .limit(stillNeeded)
        .offset(tailOffset);

      pageFromTail = tailRows;
    }

    lifters = [
      ...pageFromScored.map(({ row, matchScore }) => ({
        ...toCardBase(row, bookable),
        match_score: matchScore,
      })),
      ...pageFromTail.map((row) => ({
        ...toCardBase(row, bookable),
        match_score: null,
      })),
    ];
  } else if (params.sort === 'relevance' && neededSkills.length > 0) {
    // Cache miss: no cache built yet for this Riser (first visit, or the cache was
    // invalidated). Answer *this* request with the same live combined query as
    // before — the Riser isn't kept waiting on a background job — and enqueue a
    // build so the *next* request is warm. Fire-and-forget: a failed enqueue just
    // means the next request is also a cache miss, not a request failure.
    void scheduleLifterMatchCacheBuild(ctx.userId).catch((err) => {
      console.error('[connect-lifters] failed to enqueue match cache build', err);
    });

    const candidateRows = await db
      .select({
        lifterId: users.id,
        name: users.name,
        photoUrl: users.avatar_url,
        currentRole: profiles.current_role,
        currentCompany: profiles.current_company,
        bio: profiles.bio,
        yearsExperience: profiles.years_experience,
        expertiseAreas: profiles.expertise_areas,
        ratingAvg: profiles.rating_avg,
        ratingCount: profiles.rating_count,
        reliabilityScore: profiles.lifter_reliability_score,
        minInr: priceAgg.minInr,
        maxInr: priceAgg.maxInr,
        meta: profiles.role_resolution_meta,
        skillKey: lifterSkills.skill_key,
      })
      .from(users)
      .innerJoin(profiles, eq(profiles.user_id, users.id))
      .innerJoin(
        verificationStatus,
        and(
          eq(verificationStatus.user_id, users.id),
          eq(verificationStatus.status, 'approved'),
        ),
      )
      .leftJoin(priceAgg, eq(priceAgg.lifterId, users.id))
      .leftJoin(
        lifterSkills,
        and(
          eq(lifterSkills.lifter_id, users.id),
          inArray(lifterSkills.skill_key, neededSkills),
        ),
      )
      .where(whereClause);

    const riserCtx = {
      riserCurrent: getResolvedLevelFromMeta(riserMeta, 'current'),
      riserTarget: getResolvedLevelFromMeta(riserMeta, 'target'),
      neededSkillKeys: neededSkills,
    };

    const byLifter = new Map<
      string,
      { row: (typeof candidateRows)[number]; coveredSkills: Set<string> }
    >();
    for (const row of candidateRows) {
      let entry = byLifter.get(row.lifterId);
      if (!entry) {
        entry = { row, coveredSkills: new Set<string>() };
        byLifter.set(row.lifterId, entry);
      }
      if (row.skillKey) entry.coveredSkills.add(row.skillKey);
    }

    const scored = [...byLifter.values()].map(({ row, coveredSkills }) => {
      let matchScore: number | null = null;
      if (coveredSkills.size > 0) {
        const journeyFit = computeJourneyFit(
          getResolvedLevelFromMeta(
            row.meta as RoleResolutionMeta | null,
            'current',
          ),
          riserCtx,
        );
        matchScore = scoreLifterWithinTier(
          coveredSkills.size,
          neededSkills.length,
          journeyFit,
          ratingAvgToScore100(row.ratingAvg),
          row.reliabilityScore,
        );
      }
      return { row, matchScore };
    });

    // Non-null relevance first (highest first); ties/nulls broken by rating, then
    // name — same null-handling pattern as compareLiftersByRating, with relevance
    // promoted to the primary key and rating demoted to tiebreaker.
    scored.sort((a, b) => {
      if (a.matchScore !== null && b.matchScore !== null) {
        if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      } else if (a.matchScore !== null) {
        return -1;
      } else if (b.matchScore !== null) {
        return 1;
      }
      return compareLiftersByRating(
        {
          rating: a.row.ratingAvg !== null ? Number(a.row.ratingAvg) : null,
          name: a.row.name,
        },
        {
          rating: b.row.ratingAvg !== null ? Number(b.row.ratingAvg) : null,
          name: b.row.name,
        },
      );
    });

    lifters = scored.slice(offset, offset + params.limit).map(({ row, matchScore }) => ({
      ...toCardBase(row, bookable),
      match_score: matchScore,
    }));
  } else {
    // Rating sort (explicit sort=rating_desc/rating_asc, or a Riser with nothing to
    // rank relevance against — falls back to rating_desc's SQL path since neither
    // was requested but the branch needs a real order) — SQL-level sort/pagination,
    // the DRIFT-022 fix, now supporting both directions for DRIFT-026. Rating_avg
    // IS NULL always sorts last regardless of direction — an unrated Lifter isn't a
    // meaningful "low rating", it's an absence of data, so ascending sort shouldn't
    // surface them first either.
    const ratingOrder =
      params.sort === 'rating_asc'
        ? sql`${profiles.rating_avg} asc`
        : sql`${profiles.rating_avg} desc`;
    const rows = await db
      .select({
        lifterId: users.id,
        name: users.name,
        photoUrl: users.avatar_url,
        currentRole: profiles.current_role,
        currentCompany: profiles.current_company,
        bio: profiles.bio,
        yearsExperience: profiles.years_experience,
        expertiseAreas: profiles.expertise_areas,
        ratingAvg: profiles.rating_avg,
        ratingCount: profiles.rating_count,
        minInr: priceAgg.minInr,
        maxInr: priceAgg.maxInr,
      })
      .from(users)
      .innerJoin(profiles, eq(profiles.user_id, users.id))
      .innerJoin(
        verificationStatus,
        and(
          eq(verificationStatus.user_id, users.id),
          eq(verificationStatus.status, 'approved'),
        ),
      )
      .leftJoin(priceAgg, eq(priceAgg.lifterId, users.id))
      .where(whereClause)
      .orderBy(
        sql`${profiles.rating_avg} is null`,
        ratingOrder,
        asc(users.name),
      )
      .limit(params.limit)
      .offset(offset);

    // rows is already exactly this page — filtered, sorted, and paginated in SQL
    // above — so building cards here only ever does work for the lifters actually
    // being returned, never the whole eligible population (DRIFT-022: at 20,000
    // seeded Lifters, fetch-everything-then-slice-in-JS took a measured 127+
    // seconds per request).
    lifters = rows.map((row) => toCardBase(row, bookable));

    // Scored once, in a single batch call, for exactly the lifters on this page —
    // never for the whole eligible population, and never once per card (DRIFT-022).
    const scores = await matchScoresForLifters(
      ctx.userId,
      lifters.map((l) => l.lifter_id),
    );
    for (const lifter of lifters) {
      lifter.match_score = scores.get(lifter.lifter_id) ?? null;
    }
  }

  return { lifters, total, page: params.page, limit: params.limit };
}

export async function getLifterProfile(
  ctx: TrajectoryAuthContext,
  lifterId: string,
): Promise<LifterProfile | null> {
  const db = getDb();

  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  const bookable = await computeBookable(plan);

  // ── Core user + profile ───────────────────────────────────────────────────
  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      photoUrl: users.avatar_url,
      bio: profiles.bio,
      linkedinUrl: profiles.linkedin_url,
      currentRole: profiles.current_role,
      currentCompany: profiles.current_company,
      industry: profiles.industry,
      yearsExperience: profiles.years_experience,
      expertiseAreas: profiles.expertise_areas,
      keyAchievements: profiles.key_achievements,
      certifications: profiles.certifications,
      ratingAvg: profiles.rating_avg,
      ratingCount: profiles.rating_count,
      reputationScore: profiles.lifter_reputation_score,
      reputationStatus: profiles.lifter_reputation_status,
    })
    .from(users)
    .innerJoin(profiles, eq(profiles.user_id, users.id))
    .where(and(eq(users.id, lifterId), LIFTER_TYPES))
    .limit(1);

  if (!row) return null;

  // ── Verification status ───────────────────────────────────────────────────
  const [verif] = await db
    .select({ status: verificationStatus.status })
    .from(verificationStatus)
    .where(eq(verificationStatus.user_id, lifterId))
    .limit(1);

  // Browse/search already restrict to approved-only via an innerJoin on this
  // same table (above) — this direct-by-ID lookup had no equivalent gate, so
  // a Riser who knew or guessed a UUID could read full profile data (bio,
  // LinkedIn, achievements) for a Lifter never approved for visibility.
  if (verif?.status !== 'approved') return null;

  // ── Completed session count ───────────────────────────────────────────────
  const [{ sessionCount }] = await db
    .select({ sessionCount: count() })
    .from(sessions)
    .where(
      and(eq(sessions.lifter_id, lifterId), eq(sessions.status, 'COMPLETED')),
    );

  // ── Active service offerings ──────────────────────────────────────────────
  const offeringRows = await db
    .select({
      id: serviceOfferings.id,
      title: serviceOfferings.title,
      category: serviceOfferings.category,
      durationMinutes: serviceOfferings.duration_minutes,
      priceInr: serviceOfferings.price_inr,
      description: serviceOfferings.description,
      deliveryFormat: serviceOfferings.delivery_format,
    })
    .from(serviceOfferings)
    .where(
      and(
        eq(serviceOfferings.lifter_id, lifterId),
        eq(serviceOfferings.is_active, true),
        eq(serviceOfferings.approval_status, 'approved'),
      ),
    )
    .orderBy(serviceOfferings.price_inr);

  // ── Skill/journey match detail for the viewing Riser ──────────────────────
  const matchDetail = await matchDetailForLifter(ctx.userId, lifterId);

  return {
    lifter_id: row.id,
    name: row.name,
    photo_url: row.photoUrl ?? null,
    title: buildLifterTitle(row.currentRole, row.currentCompany),
    bio: row.bio ?? null,
    linkedin_url: row.linkedinUrl ?? null,
    industry: row.industry ?? null,
    years_experience: row.yearsExperience ?? null,
    expertise_tags: mapExpertiseTags(row.expertiseAreas),
    key_achievements: row.keyAchievements ?? null,
    certifications: (row.certifications ?? []).map((c) => ({
      name: c.name,
      issuer: c.issuer,
      year: c.year,
    })),
    verified: verif?.status === 'approved',
    session_count: sessionCount,
    rating: row.ratingAvg !== null ? Number(row.ratingAvg) : null,
    review_count: row.ratingCount,
    reputation_score: row.reputationScore,
    reputation_status: row.reputationStatus,
    match: matchDetail && {
      score: matchDetail.score,
      covered_skills: matchDetail.coveredSkills,
      needed_count: matchDetail.neededCount,
      journey_fit: matchDetail.journeyFit,
      lifter_current_title: matchDetail.lifterCurrentTitle,
    },
    bookable,
    is_own_profile: row.id === ctx.userId,
    offerings: offeringRows.map((o) => ({
      id: o.id,
      title: o.title,
      category: o.category,
      duration_minutes: o.durationMinutes,
      price_inr: o.priceInr,
      description: o.description,
      delivery_format: o.deliveryFormat,
    })),
  };
}
