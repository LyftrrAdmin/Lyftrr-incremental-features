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
    }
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
