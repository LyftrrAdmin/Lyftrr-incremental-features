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
      /** AI-estimated level from the Riser's resume, pre-selected but not yet
       * saved — Next accepts it as-is, or the Riser can pick a different option. */
      suggestedLevel: number | null;
      ladder: BarsLadder;
      totalExpected: number;
      remainingCount: number;
      /** Skills already resolved as of this call — server-derived, safe to use
       * for progress display across a remount (unlike a client-side counter). */
      resolvedCount: number;
    }
  | { status: 'complete' }
  | { status: 'unavailable' };

export type SubmitBaselineAnswerResult = { status: 'ok' } | { status: 'unavailable' };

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
