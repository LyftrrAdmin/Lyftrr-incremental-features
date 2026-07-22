/**
 * Shared track/skill vocabulary + helpers for `lyftrr_perftest` seed scripts
 * (`seed-match-scale-test.ts` for Lifters, `seed-riser-scale-test.ts` for Risers).
 * Kept in one place so both sides of the match (Lifters and Risers) draw from the
 * exact same track-correlated skill pools — otherwise the two populations could
 * silently drift apart and no longer produce realistic overlap/no-overlap cases.
 */
import type { RoleResolutionMeta } from '../schema/profiles';

export const TRACKS = [
  'product_ic_eng',
  'product_ic_pm',
  'product_ic_design',
  'product_ic_data',
  'product_ic_sales',
] as const;
export type Track = (typeof TRACKS)[number];

// Skills correlated with track/category, not picked uniformly at random — a real
// person on the sales track has sales skills, not a random bag including e.g.
// system_design. Each track's list is itself split popular-first/rare-tail (first ~3
// entries picked more often) so within-track skew still exists, mirroring the real
// platform's likely distribution.
export const TRACK_SKILLS: Record<Track, string[]> = {
  product_ic_eng: [
    'python',
    'sql',
    'javascript',
    'system_design',
    'react',
    'typescript',
    'nodejs',
    'cloud_aws',
    'cloud_gcp',
    'devops',
    'api_design',
    'golang',
    'java',
    'machine_learning',
  ],
  product_ic_pm: [
    'product_management',
    'project_management',
    'stakeholder_mgmt',
    'strategic_thinking',
    'analytics_thinking',
    'data_analysis',
    'decision_making',
    'business_dev',
  ],
  product_ic_design: [
    'ux_design',
    'creativity',
    'writing',
    'collaboration',
    'critical_thinking',
  ],
  product_ic_data: [
    'data_analysis',
    'analytics_thinking',
    'sql',
    'python',
    'machine_learning',
    'critical_thinking',
  ],
  product_ic_sales: [
    'b2b_sales',
    'negotiation',
    'networking',
    'growth_hacking',
    'marketing',
    'fundraising',
    'startup_advice',
    'public_speaking',
  ],
};

// Cross-cutting soft skills / domain tags any track can realistically pick up
// regardless of specialization — mixed in occasionally, never the majority of
// someone's skill set.
export const CROSS_CUTTING_SKILLS = [
  'communication',
  'adaptability',
  'collaboration',
  'emotional_intelligence',
  'interview_prep',
  'mentoring',
  'problem_solving',
  'resilience',
  'resume_review',
  'team_leadership',
  'time_management',
  'career_transitions',
  'change_management',
  'ecommerce',
  'edtech',
  'fintech',
  'healthtech',
  'saas',
];

export const EXPERIENCE_BANDS = ['0-2', '3-5', '6-10', '10-15', '15+'] as const;
export const INDUSTRIES = ['Technology', 'Hospitality', 'Healthcare', 'Finance', 'Entertainment'];
export const OFFERING_CATEGORIES = [
  'resume_review',
  'mock_interview',
  'career_guidance',
  'skill_coaching',
  'networking',
  'portfolio_review',
  'salary_negotiation',
] as const;

export function randomPriceInr(): number {
  // Skewed toward the lower/mid range, with a long tail up to 30,000 — mirrors the
  // real price-slider range seen in the Connect filters (₹100–₹30,100+).
  const bands = [500, 1000, 1500, 2000, 3000, 5000, 8000, 15000, 30000];
  return bands[Math.floor(Math.random() ** 2 * bands.length)];
}

export function weightedPick<T extends string>(weights: [T, number][]): T {
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  let roll = Math.random() * total;
  for (const [value, w] of weights) {
    if (roll < w) return value;
    roll -= w;
  }
  return weights[weights.length - 1][0];
}

// Eligibility mix — mirrors the real platform, where not every signed-up Lifter is
// actually approved + bookable yet.
export function randomVerificationStatus() {
  return weightedPick<'approved' | 'pending' | 'under_review' | 'rejected'>([
    ['approved', 70],
    ['pending', 15],
    ['under_review', 8],
    ['rejected', 7],
  ]);
}

export function randomOffering(): {
  hasOffering: boolean;
  isActive: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected';
} {
  // 10% of Lifters have no offering at all yet (just signed up, haven't set one up).
  if (Math.random() < 0.1) {
    return { hasOffering: false, isActive: false, approvalStatus: 'pending' };
  }
  const approvalStatus = weightedPick<'pending' | 'approved' | 'rejected'>([
    ['approved', 80],
    ['pending', 15],
    ['rejected', 5],
  ]);
  // Active can be toggled off independently, even on an approved offering.
  const isActive = approvalStatus === 'approved' ? Math.random() < 0.9 : true;
  return { hasOffering: true, isActive, approvalStatus };
}

// Picks a realistic skill set for someone on the given track: most skills come from
// that track's own coherent skill pool (further skewed toward its first few "core"
// entries), with a smaller chance of a cross-cutting soft skill mixed in — never a
// skill from an unrelated track (a sales person never randomly gets system_design).
export function pickSkills(track: Track, count?: number): string[] {
  const n = count ?? 2 + Math.floor(Math.random() * 3); // 2-4 skills by default
  const trackPool = TRACK_SKILLS[track];
  const corePool = trackPool.slice(0, 3);
  const pool: string[] = [];
  for (let i = 0; i < n; i++) {
    const roll = Math.random();
    let source: string[];
    if (roll < 0.5) source = corePool; // core skills for this track — most common
    else if (roll < 0.8) source = trackPool; // any track skill, including the tail
    else source = CROSS_CUTTING_SKILLS; // occasional soft skill / domain tag
    pool.push(source[Math.floor(Math.random() * source.length)]);
  }
  return [...new Set(pool)];
}

export function makeLegMeta(trackId: string, ordinal: number) {
  return {
    levelId: `${trackId}.level_${ordinal}`,
    trackId,
    ordinal,
    canonicalTitle: `Level ${ordinal}`,
    confidence: 'high' as const,
    method: 'alias_exact' as const,
    score: 100,
    resolvedAt: new Date(0).toISOString(),
    inputHash: 'scale-test-seed',
  };
}

export function makeMeta(trackId: string, ordinal: number): RoleResolutionMeta {
  return { current: makeLegMeta(trackId, ordinal) };
}
