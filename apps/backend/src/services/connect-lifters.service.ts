import { and, asc, count, eq, ilike, or, sql } from 'drizzle-orm';
import { getDb } from '../db';
import {
  profiles,
  serviceOfferings,
  sessions,
  users,
  verificationStatus,
} from '../db/schema';
import type {
  LifterCard,
  LifterProfile,
  LiftersQuery,
  LiftersResponse,
} from '../contracts/connect';
import { planSlugSchema, type PlanSlug } from '../contracts/trajectory';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { matchScoreForLifter } from './lifter-match.service';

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

/** Accelerate tier can book Lifters; other tiers browse only (dashboard parity). */
export function computeBookable(plan: PlanSlug): boolean {
  return plan === 'accelerate';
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

export async function getLifters(
  ctx: TrajectoryAuthContext,
  params: LiftersQuery,
): Promise<LiftersResponse> {
  const db = getDb();
  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  const bookable = computeBookable(plan);

  // SQL-level filters (cheap indexed column comparisons)
  const industryFilter = params.industry
    ? eq(profiles.industry, params.industry)
    : undefined;
  const experienceFilter = params.experience
    ? eq(profiles.years_experience, params.experience)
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
    // Only admin-approved Lifters are discoverable in Connect. The INNER JOIN on
    // an 'approved' verification row excludes pending/rejected Lifters and any
    // without a verification row at all.
    .innerJoin(
      verificationStatus,
      and(
        eq(verificationStatus.user_id, users.id),
        eq(verificationStatus.status, 'approved'),
      ),
    )
    .leftJoin(priceAgg, eq(priceAgg.lifterId, users.id))
    .where(and(LIFTER_TYPES, industryFilter, experienceFilter, searchFilter))
    .orderBy(asc(users.name));

  let cards: LifterCard[] = await Promise.all(
    rows.map(async (row) => ({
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
      match_score: await matchScoreForLifter(ctx.userId, row.lifterId, []),
    })),
  );

  // In-memory price filter (needs aggregated price data)
  if (params.price_min !== undefined || params.price_max !== undefined) {
    cards = cards.filter((card) => {
      if (!card.price) return false;
      if (
        params.price_min !== undefined &&
        card.price.max_inr < params.price_min
      )
        return false;
      if (
        params.price_max !== undefined &&
        card.price.min_inr > params.price_max
      )
        return false;
      return true;
    });
  }

  cards.sort(compareLiftersByRating);

  const total = cards.length;
  const offset = (params.page - 1) * params.limit;
  const lifters = cards.slice(offset, offset + params.limit);

  return { lifters, total, page: params.page, limit: params.limit };
}

export async function getLifterProfile(
  ctx: TrajectoryAuthContext,
  lifterId: string,
): Promise<LifterProfile | null> {
  const db = getDb();

  const planParse = planSlugSchema.safeParse(ctx.plan);
  const plan: PlanSlug = planParse.success ? planParse.data : 'discover';
  const bookable = computeBookable(plan);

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
    bookable,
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
