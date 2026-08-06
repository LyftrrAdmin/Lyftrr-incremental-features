import { and, asc, count, eq } from 'drizzle-orm';
import { getDb } from '../db';
import { peerConnectRequests, peerMessages, users } from '../db/schema';
import { dispatchNotification } from './notification-dispatch.service';

export class ConnectionNotFoundError extends Error {
  constructor() { super('connection_not_found'); }
}
export class NotAParticipantError extends Error {
  constructor() { super('not_a_participant'); }
}
export class ConnectionNotAcceptedError extends Error {
  constructor(public readonly status: string) { super('connection_not_accepted'); }
}

export interface PeerMessageView {
  id:            string;
  connection_id: string;
  sender_id:     string;
  content:       string;
  sent_at:       string;
}

function toView(row: { id: string; connection_id: string; sender_id: string; content: string; sent_at: Date }): PeerMessageView {
  return {
    id:            row.id,
    connection_id: row.connection_id,
    sender_id:     row.sender_id,
    content:       row.content,
    sent_at:       row.sent_at.toISOString(),
  };
}

async function assertAcceptedParticipant(userId: string, connectionId: string) {
  const db = getDb();
  const [row] = await db.select().from(peerConnectRequests).where(eq(peerConnectRequests.id, connectionId)).limit(1);
  if (!row) throw new ConnectionNotFoundError();
  if (row.requester_id !== userId && row.recipient_id !== userId) throw new NotAParticipantError();
  if (row.status !== 'accepted') throw new ConnectionNotAcceptedError(row.status);
  return row;
}

export async function sendPeerMessage(senderId: string, connectionId: string, content: string): Promise<PeerMessageView> {
  const connection = await assertAcceptedParticipant(senderId, connectionId);
  const db = getDb();

  const [row] = await db.insert(peerMessages).values({ connection_id: connectionId, sender_id: senderId, content }).returning();

  const recipientId = connection.requester_id === senderId ? connection.recipient_id : connection.requester_id;
  const [sender] = await db.select({ name: users.name }).from(users).where(eq(users.id, senderId)).limit(1);

  await dispatchNotification({
    userId: recipientId,
    type: 'peer_message_received',
    payload: {
      message:       `New message from ${sender?.name ?? 'a connection'}.`,
      connection_id: connectionId,
      preview:       content.length > 140 ? `${content.slice(0, 140)}…` : content,
    },
  });

  return toView(row);
}

export interface ListPeerMessagesResult {
  messages:   PeerMessageView[];
  total:      number;
  page:       number;
  limit:      number;
  totalPages: number;
}

export async function getPeerMessages(
  userId: string,
  connectionId: string,
  params: { page: number; limit: number },
): Promise<ListPeerMessagesResult> {
  await assertAcceptedParticipant(userId, connectionId);
  const db = getDb();
  const { page, limit } = params;
  const offset = (page - 1) * limit;

  const [countResult, rows] = await Promise.all([
    db.select({ total: count() }).from(peerMessages).where(eq(peerMessages.connection_id, connectionId)),
    db
      .select()
      .from(peerMessages)
      .where(eq(peerMessages.connection_id, connectionId))
      .orderBy(asc(peerMessages.sent_at))
      .limit(limit)
      .offset(offset),
  ]);

  const total = countResult[0]?.total ?? 0;
  return {
    messages: rows.map(toView),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}
