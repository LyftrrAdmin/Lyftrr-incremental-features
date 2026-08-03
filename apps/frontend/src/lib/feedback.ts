import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export const OUTCOME_TAGS = [
  'helpful',
  'knowledgeable',
  'well_prepared',
  'clear_communication',
  'actionable_advice',
  'great_listener',
  'on_time',
  'would_recommend',
] as const;
export type OutcomeTag = (typeof OUTCOME_TAGS)[number];

export const RESULT_TAGS = [
  'got_job_offer',
  'gained_clarity',
  'got_unstuck',
  'built_confidence',
  'improved_skills',
  'expanded_network',
] as const;
export type ResultTag = (typeof RESULT_TAGS)[number];

export const REPORT_ISSUE_REASONS = [
  'mentor_no_show',
  'technical_issues',
  'session_quality',
  'payment_billing',
  'other',
] as const;
export type ReportIssueReason = (typeof REPORT_ISSUE_REASONS)[number];

export interface FeedbackView {
  id: string;
  session_id: string;
  rating: number;
  comment: string | null;
  outcome_tags: string[];
  result_tags: string[];
  mentee_prepared: boolean | null;
  author_name: string;
  author_title: string;
  session_date: string;
  created_at: string;
}

export interface SessionFeedbackPair {
  session_id: string;
  given: FeedbackView | null;
  received: FeedbackView | null;
}

async function throwApiError(res: Response, fallback: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? fallback);
}

export async function fetchSessionFeedback(sessionId: string, signal?: AbortSignal): Promise<SessionFeedbackPair> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(sessionId)}/feedback`,
    { signal },
  );
  if (!res.ok) await throwApiError(res, `feedback_${res.status}`);
  return res.json() as Promise<SessionFeedbackPair>;
}

export async function submitRiserFeedback(
  sessionId: string,
  input: { rating: number; comment?: string; outcome_tags?: OutcomeTag[]; result_tags?: ResultTag[] },
): Promise<FeedbackView> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(sessionId)}/feedback`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) },
  );
  if (!res.ok) await throwApiError(res, `submit_feedback_${res.status}`);
  return res.json() as Promise<FeedbackView>;
}

export async function submitLifterFeedback(
  sessionId: string,
  input: { rating: number; comment?: string; mentee_prepared: boolean },
): Promise<FeedbackView> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(sessionId)}/lifter-feedback`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) },
  );
  if (!res.ok) await throwApiError(res, `submit_lifter_feedback_${res.status}`);
  return res.json() as Promise<FeedbackView>;
}

/** `evidence` is optional; omit it to skip the upload entirely. Multipart, same
 * shape as createSupportTicket — omit Content-Type so the browser sets the
 * multipart boundary. */
export async function reportSessionIssue(
  sessionId: string,
  input: { reason: ReportIssueReason; description: string; evidence?: File | null },
): Promise<{ disputeId: string }> {
  const formData = new FormData();
  formData.append('reason', input.reason);
  formData.append('description', input.description);
  if (input.evidence) formData.append('evidence', input.evidence);

  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(sessionId)}/report-issue`,
    { method: 'POST', body: formData },
  );
  if (!res.ok) await throwApiError(res, `report_issue_${res.status}`);
  return res.json() as Promise<{ disputeId: string }>;
}

/** Short-lived signed URL for a dispute's evidence file. 404 if there is none,
 * or the caller isn't the owner/an admin. */
export async function fetchDisputeEvidenceUrl(disputeId: string, signal?: AbortSignal): Promise<string> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/disputes/${encodeURIComponent(disputeId)}/evidence-url`,
    { signal },
  );
  if (!res.ok) await throwApiError(res, `evidence_url_${res.status}`);
  const body = (await res.json()) as { url: string };
  return body.url;
}
