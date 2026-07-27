import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export interface SessionMessageView {
  id: string;
  session_id: string;
  sender_id: string;
  sender_name: string;
  content: string;
  sent_at: string;
}

async function throwApiError(res: Response, fallback: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? fallback);
}

/** Persists one in-session chat message — dual-written alongside 100ms's own
 * ephemeral broadcast, since there is no way to retrieve chat from 100ms itself
 * after the call ends. */
export async function postSessionMessage(sessionId: string, content: string): Promise<SessionMessageView> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(sessionId)}/messages`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content }) },
  );
  if (!res.ok) await throwApiError(res, `post_message_${res.status}`);
  return res.json() as Promise<SessionMessageView>;
}

export async function fetchSessionMessages(sessionId: string, signal?: AbortSignal): Promise<SessionMessageView[]> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(sessionId)}/messages`,
    { signal },
  );
  if (!res.ok) await throwApiError(res, `fetch_messages_${res.status}`);
  const body = (await res.json()) as { messages: SessionMessageView[] };
  return body.messages;
}
