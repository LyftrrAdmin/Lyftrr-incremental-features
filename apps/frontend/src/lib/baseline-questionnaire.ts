import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export interface BarsAnchor {
  level: number;
  statement: string;
}

export interface BarsLadder {
  skillKey: string;
  skillLabel: string;
  domainTrack: string;
  roleProficiencyTarget: string;
  anchors: BarsAnchor[];
  sourceUrls: string[];
  cached: boolean;
  fallbackUsed: boolean;
  rephrased: boolean;
}

export type NextBaselineQuestion =
  | {
      status: 'question';
      skillKey: string;
      skillLabel: string;
      domainTrack: string;
      roleTitle: string | null;
      /** True when the skill map behind this questionnaire was drafted for an
       * uncurated role rather than curated by us. Optional so an older backend
       * that does not send it degrades to "not a draft". */
      roleMapDraft?: boolean;
      /** AI-estimated level from the Riser's resume, pre-selected but not yet
       * saved — Next accepts it as-is, or the Riser can pick a different option. */
      suggestedLevel: number | null;
      ladder: BarsLadder;
      totalExpected: number;
      remainingCount: number;
      /** Skills already resolved as of this call — server-derived, safe to use
       * for progress display across a remount (unlike a client-side counter). */
      resolvedCount: number;
      /**
       * Why this skill is being asked about — `target` for something the goal
       * role needs, `shared` for something the Riser already does but at a
       * higher bar, `current` for a foundation the goal assumes. All four
       * fields below are optional: a backend with the feature switched off
       * sends none of them, and the page must render exactly as it does today.
       */
      origin?: 'target' | 'shared' | 'current';
      /** How related the two roles are. Growth reads differently to a switch. */
      relatedness?: 'same_track' | 'same_function' | 'different_field';
      /**
       * `current_fallback` means the check is about the Riser's current role
       * because no goal-role skill map was available. A working questionnaire
       * with a caveat, not a failure — so it is said out loud rather than
       * letting the Riser wonder why the questions look unrelated to their goal.
       */
      poolSource?: 'target' | 'current_fallback';
      /** The goal role's title. `roleTitle` remains the CURRENT role. */
      targetRoleTitle?: string | null;
      /**
       * True when the skill pool is bigger than one sitting should cover.
       *
       * Advisory, and it has to be: the backend recomputes the next question on
       * every call and keeps no session state, so it cannot know how many
       * questions this sitting has already asked. Pausing is therefore the
       * client's decision — this flag only says that pausing would leave
       * something behind.
       */
      moreThanOneSitting?: boolean;
    }
  /** Nothing left to ask. */
  | { status: 'complete' }
  | { status: 'unavailable'; reason?: string };

export type SubmitBaselineAnswerResult =
  | { status: 'ok' }
  | { status: 'unavailable'; reason?: string };

/**
 * Copy for the "no skill check" card. `reason` is deliberately typed as a bare
 * string: the backend union is additive, so an unknown value from a newer
 * backend must degrade to the generic message rather than break the page.
 */
export function baselineUnavailableCopy(reason?: string | null): {
  message: string;
  fixHref: string | null;
  fixLabel: string | null;
} {
  if (reason === 'unresolved_role') {
    return {
      message:
        "We couldn't recognise your current role, so we can't build a skill check for it yet. Check the role title and function on your profile, or continue to pace your roadmap.",
      fixHref: '/dashboardprofile',
      fixLabel: 'Update my role',
    };
  }
  return {
    message:
      "We couldn't generate a skill check for this role. You can retry or continue to pace your roadmap.",
    fixHref: null,
    fixLabel: null,
  };
}

/**
 * Copy for the drafted-skill-map notice, or `null` when there is nothing to
 * say. Returns a line if and only if the backend flagged the role map as a
 * draft: this is a working questionnaire with a caveat, not a failure, so it is
 * deliberately separate from `baselineUnavailableCopy` and its styling.
 */
export function baselineRoleMapDraftCopy(
  roleMapDraft: boolean | undefined,
  roleTitle: string | null,
): string | null {
  if (!roleMapDraft) return null;
  const title = roleTitle?.trim();
  const subject = title ? title : 'this role';
  return `We don't have a curated skill map for ${subject} yet, so we've drafted one. Correct anything that doesn't fit.`;
}

/**
 * One line explaining why this particular skill is being asked about, or `null`
 * when there is nothing worth saying.
 *
 * A readiness check asks about skills the Riser may never have used, which reads
 * as irrelevance unless the question explains itself. Returns `null` rather than
 * a vague sentence whenever the goal title is missing, so an older backend — or
 * one with the feature off — renders nothing at all instead of an empty clause.
 */
export function baselineOriginCopy(
  origin: 'target' | 'shared' | 'current' | undefined,
  targetRoleTitle: string | null | undefined,
): string | null {
  const target = targetRoleTitle?.trim();
  if (!origin || !target) return null;
  if (origin === 'shared') {
    return `You already do this — ${target} needs it at a higher bar.`;
  }
  if (origin === 'current') {
    return `A foundation ${target} builds on.`;
  }
  return `Part of being ready for ${target}.`;
}

/**
 * Copy for the "this is about your current role" notice, or `null` when the
 * check really is about the goal role.
 *
 * Deliberately separate from `baselineUnavailableCopy`: falling back to the
 * current role is a working questionnaire, not an error, and styling it as a
 * failure would be worse than saying nothing.
 */
export function baselineCurrentFallbackCopy(
  poolSource: 'target' | 'current_fallback' | undefined,
  targetRoleTitle: string | null | undefined,
): string | null {
  if (poolSource !== 'current_fallback') return null;
  const target = targetRoleTitle?.trim();
  return target
    ? `We couldn't build a skill map for ${target} yet, so this check is about your current role.`
    : 'This check is about your current role.';
}

/**
 * How many questions one sitting asks before offering a pause.
 *
 * The cap lives here rather than in the backend for a structural reason: the
 * backend recomputes the next question from (expected skills, known skills) on
 * every call and keeps no session state, so "how many have I answered just now"
 * is knowledge only this page has.
 */
export const BASELINE_SITTING_QUESTION_CAP = 8;

/**
 * Copy for the paused-at-the-cap state.
 *
 * "Sharpen" rather than "finish": the score exists and is usable at this point,
 * and answering more improves it. Framing it as unfinished work would make a
 * deliberate stopping point feel like a failure.
 */
export function baselineCappedCopy(remainingCount: number): string {
  if (remainingCount <= 0) return 'You can add more any time.';
  const n = remainingCount;
  return `${n} more ${n === 1 ? 'skill' : 'skills'} to sharpen your readiness score.`;
}

export async function fetchNextBaselineQuestion(
  signal?: AbortSignal,
): Promise<NextBaselineQuestion> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/baseline/next`, {
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (!res.ok) throw new Error(`baseline_next_${res.status}`);
  return res.json() as Promise<NextBaselineQuestion>;
}

export async function submitBaselineAnswer(
  skillKey: string,
  chosenAnchorLevel: number,
  signal?: AbortSignal,
): Promise<SubmitBaselineAnswerResult> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/baseline/answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ skillKey, chosenAnchorLevel }),
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (!res.ok) throw new Error(`baseline_answer_${res.status}`);
  return res.json() as Promise<SubmitBaselineAnswerResult>;
}
