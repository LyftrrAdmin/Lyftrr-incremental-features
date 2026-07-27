import { and, asc, eq } from 'drizzle-orm';
import { getDb } from '../db';
import { sessions, sessionMessages, users } from '../db/schema';
import { SessionNotFoundError, SessionForbiddenError } from './sessions.service';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import { sessionMessageViewSchema } from '../contracts/session-messages';
import type { SessionMessageView } from '../contracts/session-messages';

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
): SessionMessageView {
  return sessionMessageViewSchema.parse({
    id:          row.id,
    session_id:  row.session_id,
    sender_id:   row.sender_id,
    sender_name: senderName,
    content:     row.content,
    sent_at:     row.sent_at.toISOString(),
  });
}

/** Persists one in-session chat message. No session-status restriction — chat is
 * expected to happen while IN_PROGRESS, not just after the session ends. */
export async function postSessionMessage(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  content: string,
): Promise<SessionMessageView> {
  await assertParticipant(ctx, sessionId);

  const db = getDb();
  const [row] = await db
    .insert(sessionMessages)
    .values({ session_id: sessionId, sender_id: ctx.userId, content })
    .returning();

  const [sender] = await db.select({ name: users.name }).from(users).where(eq(users.id, ctx.userId)).limit(1);
  return toView(row!, sender?.name ?? '');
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

  return rows.map((r) => toView(r.message, r.senderName));
}
