import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

// Fixed, small set — matches the backend's REACTION_EMOJIS exactly.
export const REACTION_EMOJIS = ['👍', '❤️', '😂', '🎉', '😮'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export interface MessageReactionSummary {
  emoji: ReactionEmoji;
  count: number;
  reacted_by_me: boolean;
}

export interface SessionMessageView {
  id: string;
  session_id: string;
  sender_id: string;
  sender_name: string;
  content: string | null;
  /** Filename/mime are safe to expose directly; the storage key never is —
   * fetch a signed URL via fetchMessageAttachmentUrl when this is true. */
  has_attachment: boolean;
  attachment_filename: string | null;
  attachment_mime: string | null;
  reactions: MessageReactionSummary[];
  sent_at: string;
}

async function throwApiError(res: Response, fallback: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? fallback);
}

/** Persists one in-session chat message — text, an attachment, or both —
 * dual-written alongside 100ms's own ephemeral broadcast, since there is no
 * way to retrieve chat from 100ms itself after the call ends. */
export async function postSessionMessage(
  sessionId: string,
  input: { content?: string | null; attachment?: File | null },
): Promise<SessionMessageView> {
  const formData = new FormData();
  if (input.content) formData.append('content', input.content);
  if (input.attachment) formData.append('attachment', input.attachment);

  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(sessionId)}/messages`,
    { method: 'POST', body: formData },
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

/** Short-lived signed URL for a chat message's attachment. 404 if there is
 * none, or the caller isn't a participant on that session. */
export async function fetchMessageAttachmentUrl(
  sessionId: string,
  messageId: string,
  signal?: AbortSignal,
): Promise<string> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(sessionId)}/messages/${encodeURIComponent(messageId)}/attachment-url`,
    { signal },
  );
  if (!res.ok) await throwApiError(res, `attachment_url_${res.status}`);
  const body = (await res.json()) as { url: string };
  return body.url;
}

/** Toggles the caller's reaction on a message — adds it if absent, removes
 * it if already present. Returns the message's full updated reaction list. */
export async function toggleMessageReaction(
  sessionId: string,
  messageId: string,
  emoji: ReactionEmoji,
  signal?: AbortSignal,
): Promise<MessageReactionSummary[]> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(sessionId)}/messages/${encodeURIComponent(messageId)}/reactions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emoji }),
      signal,
    },
  );
  if (!res.ok) await throwApiError(res, `toggle_reaction_${res.status}`);
  const body = (await res.json()) as { reactions: MessageReactionSummary[] };
  return body.reactions;
}
