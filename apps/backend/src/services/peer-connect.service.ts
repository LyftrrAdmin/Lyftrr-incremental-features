import { and, desc, eq, or } from 'drizzle-orm';
import { getDb } from '../db';
import { peerConnectRequests, users } from '../db/schema';
import { dispatchNotification } from './notification-dispatch.service';

export class CannotConnectSelfError extends Error {
  constructor() { super('cannot_connect_self'); }
}
export class PeerNotFoundError extends Error {
  constructor() { super('peer_not_found'); }
}
export class AlreadyConnectedError extends Error {
  constructor(public readonly status: string) { super('already_connected'); }
}
export class PreviouslyDeclinedError extends Error {
  constructor() { super('previously_declined'); }
}
export class ConnectRequestNotFoundError extends Error {
  constructor() { super('connect_request_not_found'); }
}
export class ConnectRequestNotPendingError extends Error {
  constructor(public readonly status: string) { super('connect_request_not_pending'); }
}

export interface ConnectRequestView {
  id:           string;
  status:       string;
  created_at:   string;
  responded_at: string | null;
  other_user: {
    id:         string;
    name:       string;
    avatar_url: string | null;
  };
}

function toView(
  row: { id: string; status: string; created_at: Date; responded_at: Date | null },
  otherUser: { id: string; name: string; avatar_url: string | null },
): ConnectRequestView {
  return {
    id:           row.id,
    status:       row.status,
    created_at:   row.created_at.toISOString(),
    responded_at: row.responded_at?.toISOString() ?? null,
    other_user:   otherUser,
  };
}

const RISER_TYPES = or(eq(users.user_type, 'riser'), eq(users.user_type, 'both'))!;

/**
 * Sends a connect request. If the recipient already has a pending request
 * TO the sender (mutual interest), it's auto-accepted instead of creating a
 * second, redundant row — the existing request becomes the connection.
 */
export async function sendConnectRequest(
  requesterId: string,
  recipientId: string,
): Promise<{ request: ConnectRequestView; autoAccepted: boolean }> {
  if (requesterId === recipientId) throw new CannotConnectSelfError();

  const db = getDb();

  const [requester] = await db.select({ id: users.id, name: users.name, avatar_url: users.avatar_url }).from(users).where(eq(users.id, requesterId)).limit(1);
  if (!requester) throw new PeerNotFoundError();

  const [recipient] = await db
    .select({ id: users.id, name: users.name, avatar_url: users.avatar_url })
    .from(users)
    .where(and(eq(users.id, recipientId), RISER_TYPES))
    .limit(1);
  if (!recipient) throw new PeerNotFoundError();

  const [reverse] = await db
    .select()
    .from(peerConnectRequests)
    .where(and(eq(peerConnectRequests.requester_id, recipientId), eq(peerConnectRequests.recipient_id, requesterId)))
    .limit(1);

  if (reverse) {
    if (reverse.status === 'accepted') throw new AlreadyConnectedError(reverse.status);
    if (reverse.status === 'declined') throw new PreviouslyDeclinedError();

    // Mutual interest — accept the existing reverse request rather than
    // creating a second row for the same pair.
    const respondedAt = new Date();
    const [updated] = await db
      .update(peerConnectRequests)
      .set({ status: 'accepted', responded_at: respondedAt, updated_at: respondedAt })
      .where(eq(peerConnectRequests.id, reverse.id))
      .returning();

    await dispatchNotification({
      userId: recipientId,
      type: 'peer_connect_request_accepted',
      payload: { message: `${requester.name} accepted your connect request.`, request_id: updated.id },
    });

    return { request: toView(updated, requester), autoAccepted: true };
  }

  const [existing] = await db
    .select()
    .from(peerConnectRequests)
    .where(and(eq(peerConnectRequests.requester_id, requesterId), eq(peerConnectRequests.recipient_id, recipientId)))
    .limit(1);

  if (existing) {
    if (existing.status === 'declined') throw new PreviouslyDeclinedError();
    throw new AlreadyConnectedError(existing.status);
  }

  const [row] = await db
    .insert(peerConnectRequests)
    .values({ requester_id: requesterId, recipient_id: recipientId })
    .returning();

  await dispatchNotification({
    userId: recipientId,
    type: 'peer_connect_request_received',
    payload: { message: `${requester.name} sent you a connect request.`, request_id: row.id },
  });

  return { request: toView(row, recipient), autoAccepted: false };
}

export async function respondToConnectRequest(
  recipientId: string,
  requestId: string,
  decision: 'accept' | 'decline',
): Promise<ConnectRequestView> {
  const db = getDb();
  const [row] = await db.select().from(peerConnectRequests).where(eq(peerConnectRequests.id, requestId)).limit(1);
  if (!row || row.recipient_id !== recipientId) throw new ConnectRequestNotFoundError();
  if (row.status !== 'pending') throw new ConnectRequestNotPendingError(row.status);

  const status = decision === 'accept' ? 'accepted' : 'declined';
  const respondedAt = new Date();
  const [updated] = await db
    .update(peerConnectRequests)
    .set({ status, responded_at: respondedAt, updated_at: respondedAt })
    .where(eq(peerConnectRequests.id, requestId))
    .returning();

  const [recipient] = await db.select({ id: users.id, name: users.name, avatar_url: users.avatar_url }).from(users).where(eq(users.id, recipientId)).limit(1);
  const [requester] = await db.select({ id: users.id, name: users.name, avatar_url: users.avatar_url }).from(users).where(eq(users.id, row.requester_id)).limit(1);

  if (status === 'accepted' && requester && recipient) {
    await dispatchNotification({
      userId: row.requester_id,
      type: 'peer_connect_request_accepted',
      payload: { message: `${recipient.name} accepted your connect request.`, request_id: updated.id },
    });
  }

  return toView(updated, requester ?? { id: row.requester_id, name: 'Unknown', avatar_url: null });
}

export async function listConnectRequests(
  userId: string,
  direction: 'incoming' | 'outgoing',
): Promise<ConnectRequestView[]> {
  const db = getDb();
  const where = direction === 'incoming'
    ? and(eq(peerConnectRequests.recipient_id, userId), eq(peerConnectRequests.status, 'pending'))
    : and(eq(peerConnectRequests.requester_id, userId), eq(peerConnectRequests.status, 'pending'));

  const rows = await db.select().from(peerConnectRequests).where(where).orderBy(desc(peerConnectRequests.created_at));
  if (rows.length === 0) return [];

  const otherIds = rows.map((r) => (direction === 'incoming' ? r.requester_id : r.recipient_id));
  const otherUsers = await db.select({ id: users.id, name: users.name, avatar_url: users.avatar_url }).from(users).where(or(...otherIds.map((id) => eq(users.id, id))));
  const byId = new Map(otherUsers.map((u) => [u.id, u]));

  return rows.map((row) => {
    const otherId = direction === 'incoming' ? row.requester_id : row.recipient_id;
    return toView(row, byId.get(otherId) ?? { id: otherId, name: 'Unknown', avatar_url: null });
  });
}

export async function listConnections(userId: string): Promise<ConnectRequestView[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(peerConnectRequests)
    .where(and(eq(peerConnectRequests.status, 'accepted'), or(eq(peerConnectRequests.requester_id, userId), eq(peerConnectRequests.recipient_id, userId))))
    .orderBy(desc(peerConnectRequests.updated_at));
  if (rows.length === 0) return [];

  const otherIds = rows.map((r) => (r.requester_id === userId ? r.recipient_id : r.requester_id));
  const otherUsers = await db.select({ id: users.id, name: users.name, avatar_url: users.avatar_url }).from(users).where(or(...otherIds.map((id) => eq(users.id, id))));
  const byId = new Map(otherUsers.map((u) => [u.id, u]));

  return rows.map((row) => {
    const otherId = row.requester_id === userId ? row.recipient_id : row.requester_id;
    return toView(row, byId.get(otherId) ?? { id: otherId, name: 'Unknown', avatar_url: null });
  });
}
