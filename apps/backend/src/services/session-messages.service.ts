import crypto from 'crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { getDb } from '../db';
import { sessions, sessionMessages, sessionMessageReactions, users } from '../db/schema';
import { SessionNotFoundError, SessionForbiddenError } from './sessions.service';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { sessionMessageViewSchema } from '../contracts/session-messages';
import type { SessionMessageView, MessageReactionSummary, ReactionEmoji } from '../contracts/session-messages';
import { isPrivateGcsConfigured, uploadPrivateObject, getSignedReadUrl } from '../lib/gcs';

export class ChatAttachmentError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'ChatAttachmentError';
  }
}

// Same allowlist as support-ticket attachments — chat isn't Figma-constrained
// like Raise Dispute's evidence field, so this matches the broader set.
const CHAT_ATTACHMENT_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const CHAT_ATTACHMENT_URL_TTL_MS = 15 * 60 * 1000;

async function assertParticipant(ctx: TrajectoryAuthContext, sessionId: string): Promise<void> {
  const db = getDb();
  const [row] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (!row) throw new SessionNotFoundError();
  if (ctx.userId !== row.riser_id && ctx.userId !== row.lifter_id) {
    throw new SessionForbiddenError();
  }
}

function toView(
  row: typeof sessionMessages.$inferSelect,
  senderName: string,
  reactions: MessageReactionSummary[],
): SessionMessageView {
  return sessionMessageViewSchema.parse({
    id:          row.id,
    session_id:  row.session_id,
    sender_id:   row.sender_id,
    sender_name: senderName,
    content:     row.content ?? null,
    has_attachment:      Boolean(row.attachment_key),
    attachment_filename: row.attachment_filename ?? null,
    attachment_mime:     row.attachment_mime ?? null,
    reactions,
    sent_at:     row.sent_at.toISOString(),
  });
}

/** Batch-loads and aggregates reactions for a set of messages in one query —
 * avoids an N+1 when rendering a whole transcript. */
async function loadReactionsForMessages(
  messageIds: string[],
  viewerId: string,
): Promise<Map<string, MessageReactionSummary[]>> {
  const result = new Map<string, MessageReactionSummary[]>();
  if (messageIds.length === 0) return result;

  const db = getDb();
  const rows = await db
    .select({
      message_id: sessionMessageReactions.message_id,
      emoji:      sessionMessageReactions.emoji,
      user_id:    sessionMessageReactions.user_id,
    })
    .from(sessionMessageReactions)
    .where(inArray(sessionMessageReactions.message_id, messageIds));

  const byMessageAndEmoji = new Map<string, { count: number; reactedByMe: boolean }>();
  for (const row of rows) {
    const key = `${row.message_id}:${row.emoji}`;
    const existing = byMessageAndEmoji.get(key) ?? { count: 0, reactedByMe: false };
    existing.count += 1;
    if (row.user_id === viewerId) existing.reactedByMe = true;
    byMessageAndEmoji.set(key, existing);
  }

  for (const [key, { count, reactedByMe }] of byMessageAndEmoji) {
    const [messageId, emoji] = key.split(':') as [string, ReactionEmoji];
    const list = result.get(messageId) ?? [];
    list.push({ emoji, count, reacted_by_me: reactedByMe });
    result.set(messageId, list);
  }
  return result;
}

/** Persists one in-session chat message — text, an attachment, or both. No
 * session-status restriction — chat is expected to happen while IN_PROGRESS,
 * not just after the session ends. */
export async function postSessionMessage(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  content: string | null,
  attachment?: { buffer: Buffer; mimetype: string; originalFilename: string } | null,
): Promise<SessionMessageView> {
  await assertParticipant(ctx, sessionId);

  if (!content && !attachment) {
    throw new ChatAttachmentError('empty_message');
  }

  let attachmentKey: string | undefined;
  if (attachment) {
    const ext = CHAT_ATTACHMENT_MIME_EXT[attachment.mimetype];
    if (!ext) throw new ChatAttachmentError('unsupported_attachment_type');
    if (!isPrivateGcsConfigured()) throw new ChatAttachmentError('attachment_storage_not_configured');

    attachmentKey = `session-messages/${crypto.randomUUID()}.${ext}`;
    await uploadPrivateObject({ key: attachmentKey, buffer: attachment.buffer, contentType: attachment.mimetype });
  }

  const db = getDb();
  const [row] = await db
    .insert(sessionMessages)
    .values({
      session_id: sessionId,
      sender_id: ctx.userId,
      content,
      attachment_key: attachmentKey,
      attachment_mime: attachment?.mimetype,
      attachment_filename: attachment?.originalFilename,
    })
    .returning();

  const [sender] = await db.select({ name: users.name }).from(users).where(eq(users.id, ctx.userId)).limit(1);
  return toView(row!, sender?.name ?? '', []);
}

/** Short-lived signed URL for a chat message's attachment — participant-only,
 * 404 (not 403) for anyone else and when there's no attachment, so a guess
 * can't confirm either the message or the attachment's existence. */
export async function getMessageAttachmentUrl(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  messageId: string,
): Promise<string> {
  await assertParticipant(ctx, sessionId);

  const db = getDb();
  const [row] = await db
    .select({ attachment_key: sessionMessages.attachment_key })
    .from(sessionMessages)
    .where(and(eq(sessionMessages.id, messageId), eq(sessionMessages.session_id, sessionId)))
    .limit(1);

  if (!row?.attachment_key) throw new ChatAttachmentError('no_attachment');
  return getSignedReadUrl(row.attachment_key, CHAT_ATTACHMENT_URL_TTL_MS);
}

/** All chat messages for a session, oldest first (a transcript reads top-to-bottom).
 * Participant-only — private, never anonymized (the two participants already know
 * each other from the session). */
export async function getSessionMessages(
  ctx: TrajectoryAuthContext,
  sessionId: string,
): Promise<SessionMessageView[]> {
  await assertParticipant(ctx, sessionId);

  const db = getDb();
  const rows = await db
    .select({ message: sessionMessages, senderName: users.name })
    .from(sessionMessages)
    .innerJoin(users, eq(users.id, sessionMessages.sender_id))
    .where(and(eq(sessionMessages.session_id, sessionId)))
    .orderBy(asc(sessionMessages.sent_at));

  const reactionsByMessage = await loadReactionsForMessages(rows.map((r) => r.message.id), ctx.userId);
  return rows.map((r) => toView(r.message, r.senderName, reactionsByMessage.get(r.message.id) ?? []));
}

/** Toggles the caller's reaction on a message — adding it if absent, removing
 * it if already present. Returns the message's full updated reaction list. */
export async function toggleMessageReaction(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  messageId: string,
  emoji: ReactionEmoji,
): Promise<MessageReactionSummary[]> {
  await assertParticipant(ctx, sessionId);

  const db = getDb();
  const [message] = await db
    .select({ id: sessionMessages.id })
    .from(sessionMessages)
    .where(and(eq(sessionMessages.id, messageId), eq(sessionMessages.session_id, sessionId)))
    .limit(1);
  if (!message) throw new ChatAttachmentError('message_not_found');

  const [existing] = await db
    .select({ id: sessionMessageReactions.id })
    .from(sessionMessageReactions)
    .where(
      and(
        eq(sessionMessageReactions.message_id, messageId),
        eq(sessionMessageReactions.user_id, ctx.userId),
        eq(sessionMessageReactions.emoji, emoji),
      ),
    )
    .limit(1);

  if (existing) {
    await db.delete(sessionMessageReactions).where(eq(sessionMessageReactions.id, existing.id));
  } else {
    await db.insert(sessionMessageReactions).values({ message_id: messageId, user_id: ctx.userId, emoji });
  }

  const reactionsByMessage = await loadReactionsForMessages([messageId], ctx.userId);
  return reactionsByMessage.get(messageId) ?? [];
}
