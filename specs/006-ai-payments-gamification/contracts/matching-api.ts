/**
 * Matching API Contract — Sprint 6
 * 8-signal match score computation and caching.
 * Scores are served from Redis cache; fallback to synchronous compute on miss.
 */

// ─── Score Breakdown ──────────────────────────────────────────────────────────

export interface MatchScoreBreakdown {
  skillMatch: number;              // 0–30
  experienceRelevance: number;     // 0–20
  roleProximity: number;           // 0–15
  industryMatch: number;           // 0–10
  learningStyle: number;           // 0–10
  availabilityAlignment: number;   // 0–8
  engagementLevel: number;         // 0–5
  trajectorySimilarity: number;    // 0–2
}

export interface MatchScore {
  riserId: string;
  lifterId: string;
  score: number;             // 0–100 composite
  breakdown: MatchScoreBreakdown;
  computedAt: string;        // ISO-8601
  fromCache: boolean;
}

// ─── Connect Page ─────────────────────────────────────────────────────────────

// Embedded in the Connect page's ExpertCard — no dedicated endpoint.
// Match score is returned as part of the Lifter profile in GET /api/connect/experts.
// See contracts/connect-api.ts (Sprint 4) — ExpertCard now includes matchScore field.

export interface ExpertCardMatchExtension {
  matchScore: number;        // 0–100
  matchBreakdown: MatchScoreBreakdown;
  profileIncomplete: boolean; // true if Riser has no goal role or skills
  incompleteMessage: string | null; // "Complete your profile for accurate matches"
}

// ─── Manual Recompute (for on-demand trigger) ─────────────────────────────────

// POST /api/matching/recompute — triggers recompute for requesting Riser against all Lifters
// Rate-limited: 5 req/min per user (profile update is the primary trigger)
export interface RecomputeMatchRequest {
  triggeredBy: 'profile_update' | 'session_complete' | 'skills_added';
}

export interface RecomputeMatchResponse {
  jobsEnqueued: number;    // number of pair jobs enqueued
  estimatedCompletionMs: number;
}
