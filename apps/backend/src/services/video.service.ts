import crypto from 'crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { config } from '../config';
import { getDb } from '../db';
import { auditLogs, serviceOfferings, sessions } from '../db/schema';
import type { TrajectoryAuthContext } from '../middleware/trajectory-auth';
import type { SessionRoomResponse, SessionView } from '../contracts/sessions';
import {
  InvalidTransitionError,
  SessionForbiddenError,
  SessionNotFoundError,
  SlotUnavailableError,
  assertSessionPaid,
  toSessionView,
} from './sessions.service';
import { handleSessionCompleted } from './session-payment';

const HMS_API_BASE = 'https://api.100ms.live/v2';
const DEFAULT_DURATION_MINUTES = 60;
const JOIN_EARLY_MS = 5 * 60 * 1000;
const JOIN_LATE_MS = 10 * 60 * 1000;
const HMS_TOKEN_TTL_SECONDS = 24 * 60 * 60;
const UNIQUE_VIOLATION = '23505';

type SessionRow = typeof sessions.$inferSelect;

export class VideoServiceNotConfiguredError extends Error {
  constructor() {
    super('video_not_configured');
  }
}

export class SessionJoinWindowError extends Error {
  constructor() {
    super('outside_join_window');
  }
}

export class VideoProviderError extends Error {
  constructor(message = 'video_provider_error') {
    super(message);
  }
}

function requireHmsConfig(): {
  accessKey: string;
  secret: string;
  templateId?: string;
} {
  if (!config.HMS_ACCESS_KEY || !config.HMS_SECRET) {
    throw new VideoServiceNotConfiguredError();
  }
  return {
    accessKey: config.HMS_ACCESS_KEY,
    secret: config.HMS_SECRET,
    templateId: config.HMS_TEMPLATE_ID,
  };
}

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signHmsJwt(
  payload: Record<string, unknown>,
  secret: string,
  expiresInSeconds: number,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  const fullPayload = {
    ...payload,
    version: 2,
    iat: nowSeconds,
    nbf: typeof payload['nbf'] === 'number' ? payload['nbf'] : nowSeconds,
    exp: nowSeconds + expiresInSeconds,
    jti: crypto.randomUUID(),
  };
  const encoded = [
    base64UrlJson({ alg: 'HS256', typ: 'JWT' }),
    base64UrlJson(fullPayload),
  ].join('.');
  const signature = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

function createManagementToken(now: Date): string {
  const hms = requireHmsConfig();
  return signHmsJwt(
    {
      access_key: hms.accessKey,
      type: 'management',
    },
    hms.secret,
    HMS_TOKEN_TTL_SECONDS,
    Math.floor(now.getTime() / 1000),
  );
}

function createAuthToken(input: {
  roomId: string;
  userId: string;
  role: 'lifter' | 'riser';
  canJoinFrom: Date;
  canJoinUntil: Date;
  now: Date;
}): string {
  const hms = requireHmsConfig();
  const nowSeconds = Math.floor(input.now.getTime() / 1000);
  const expiresInSeconds = Math.max(1, Math.floor(input.canJoinUntil.getTime() / 1000) - nowSeconds);

  return signHmsJwt(
    {
      access_key: hms.accessKey,
      room_id: input.roomId,
      user_id: input.userId,
      role: input.role,
      type: 'app',
      nbf: Math.floor(input.canJoinFrom.getTime() / 1000),
    },
    hms.secret,
    expiresInSeconds,
    nowSeconds,
  );
}

function roomNameForSession(sessionId: string): string {
  return `lyftrr-session-${sessionId}`;
}

function mapsUniqueViolation(err: unknown): boolean {
  const hasCode = (e: unknown): boolean =>
    typeof e === 'object' && e !== null && (e as { code?: string }).code === UNIQUE_VIOLATION;
  return hasCode(err) || hasCode((err as { cause?: unknown })?.cause);
}

async function createHmsRoom(sessionId: string, now: Date): Promise<string> {
  const hms = requireHmsConfig();
  const body: Record<string, string> = {
    name: roomNameForSession(sessionId),
    description: `LYFTRR coaching session ${sessionId}`,
  };
  if (hms.templateId) body['template_id'] = hms.templateId;

  const res = await fetch(`${HMS_API_BASE}/rooms`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${createManagementToken(now)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new VideoProviderError(`room_create_failed_${res.status}`);
  }

  const payload = await res.json() as { id?: unknown; room_id?: unknown };
  const roomId = typeof payload.id === 'string'
    ? payload.id
    : typeof payload.room_id === 'string'
      ? payload.room_id
      : null;

  if (!roomId) {
    throw new VideoProviderError('room_create_missing_id');
  }
  return roomId;
}

async function disableHmsRoom(roomId: string, now: Date): Promise<void> {
  const res = await fetch(`${HMS_API_BASE}/rooms/${encodeURIComponent(roomId)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${createManagementToken(now)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ enabled: false }),
  });

  if (!res.ok) {
    throw new VideoProviderError(`room_disable_failed_${res.status}`);
  }
}

/**
 * Called after a session is marked COMPLETED via the manual, Lifter-initiated
 * transitionSession('complete') action (sessions.service.ts) — unlike the
 * reactive session_ended webhook path above, that action never otherwise
 * touches 100ms, so the room could be left live. No-ops if there's no room to
 * terminate. Throws on a real 100ms failure — the caller decides whether that
 * should block anything (it shouldn't; see sessions.service.ts's call site).
 */
export async function terminateSessionRoomIfActive(sessionId: string, now = new Date()): Promise<void> {
  const db = getDb();
  const [row] = await db
    .select({ video_room_id: sessions.video_room_id })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);
  if (!row?.video_room_id) return;
  await disableHmsRoom(row.video_room_id, now);
}

async function loadSessionForParticipant(
  sessionId: string,
  ctx: TrajectoryAuthContext,
): Promise<{ session: SessionRow; durationMinutes: number }> {
  const db = getDb();
  const [row] = await db
    .select({
      session: sessions,
      durationMinutes: serviceOfferings.duration_minutes,
    })
    .from(sessions)
    .leftJoin(serviceOfferings, eq(serviceOfferings.id, sessions.offering_id))
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!row) throw new SessionNotFoundError();
  if (row.session.riser_id !== ctx.userId && row.session.lifter_id !== ctx.userId) {
    throw new SessionForbiddenError();
  }

  return {
    session: row.session,
    durationMinutes: row.durationMinutes ?? DEFAULT_DURATION_MINUTES,
  };
}

function assertJoinableStatus(row: SessionRow): void {
  if (!['SCHEDULED', 'IN_PROGRESS'].includes(row.status)) {
    throw new InvalidTransitionError(`cannot create room from ${row.status}`);
  }
  if (!row.scheduled_at) {
    throw new InvalidTransitionError('session_not_scheduled');
  }
}

export function computeJoinWindow(
  scheduledAt: Date,
  durationMinutes: number,
): { canJoinFrom: Date; canJoinUntil: Date } {
  const sessionStart = scheduledAt.getTime();
  const sessionEnd = sessionStart + durationMinutes * 60 * 1000;
  return {
    canJoinFrom: new Date(sessionStart - JOIN_EARLY_MS),
    canJoinUntil: new Date(sessionEnd + JOIN_LATE_MS),
  };
}

function assertInsideJoinWindow(now: Date, canJoinFrom: Date, canJoinUntil: Date): void {
  if (now.getTime() < canJoinFrom.getTime() || now.getTime() > canJoinUntil.getTime()) {
    throw new SessionJoinWindowError();
  }
}

async function ensureVideoRoom(row: SessionRow, now: Date): Promise<string> {
  if (row.video_room_id) return row.video_room_id;

  const db = getDb();
  const roomId = await createHmsRoom(row.id, now);
  await db
    .update(sessions)
    .set({ video_room_id: roomId })
    .where(eq(sessions.id, row.id));
  return roomId;
}

export async function acceptSessionAndCreateRoom(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  now = new Date(),
): Promise<SessionView> {
  const db = getDb();
  const [row] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (!row) throw new SessionNotFoundError();
  if (row.lifter_id !== ctx.userId) throw new SessionForbiddenError();
  if (!['PENDING', 'ACCEPTED'].includes(row.status)) {
    throw new InvalidTransitionError(`cannot accept from ${row.status}`);
  }
  if (!row.scheduled_at) {
    throw new InvalidTransitionError('session_not_scheduled');
  }
  // Can't accept a session the Riser hasn't paid for yet.
  await assertSessionPaid(sessionId);

  let accepted: SessionRow = row;
  if (row.status === 'PENDING') {
    try {
      [accepted] = await db
        .update(sessions)
        .set({ status: 'ACCEPTED' })
        .where(eq(sessions.id, sessionId))
        .returning();
    } catch (err) {
      if (mapsUniqueViolation(err)) throw new SlotUnavailableError();
      throw err;
    }

    await db.insert(auditLogs).values({
      actor_user_id: ctx.userId,
      action: 'SESSION_ACCEPTED',
      entity_type: 'session',
      entity_id: sessionId,
      metadata: { action: 'accept', from: row.status, to: 'ACCEPTED' },
    });
  }

  const roomId = await ensureVideoRoom(accepted, now);
  const [scheduled] = await db
    .update(sessions)
    .set({ status: 'SCHEDULED', video_room_id: roomId })
    .where(eq(sessions.id, sessionId))
    .returning();

  return toSessionView(scheduled);
}

export async function createSessionRoomForUser(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  now = new Date(),
): Promise<SessionRoomResponse> {
  const { session, durationMinutes } = await loadSessionForParticipant(sessionId, ctx);
  assertJoinableStatus(session);

  const { canJoinFrom, canJoinUntil } = computeJoinWindow(
    session.scheduled_at as Date,
    durationMinutes,
  );
  assertInsideJoinWindow(now, canJoinFrom, canJoinUntil);

  const roomId = await ensureVideoRoom(session, now);
  const role: 'lifter' | 'riser' = session.lifter_id === ctx.userId ? 'lifter' : 'riser';

  return {
    session_id: session.id,
    room_id: roomId,
    role,
    auth_token: createAuthToken({
      roomId,
      userId: ctx.userId,
      role,
      canJoinFrom,
      canJoinUntil,
      now,
    }),
    can_join_from: canJoinFrom.toISOString(),
    can_join_until: canJoinUntil.toISOString(),
  };
}

export async function cancelSessionAndDisableRoom(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  now = new Date(),
): Promise<SessionView> {
  const db = getDb();
  const [row] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (!row) throw new SessionNotFoundError();
  if (row.riser_id !== ctx.userId && row.lifter_id !== ctx.userId) {
    throw new SessionForbiddenError();
  }
  if (!['PENDING', 'ACCEPTED', 'SCHEDULED'].includes(row.status)) {
    throw new InvalidTransitionError(`cannot cancel from ${row.status}`);
  }

  if (row.video_room_id) {
    await disableHmsRoom(row.video_room_id, now);
  }

  const [cancelled] = await db
    .update(sessions)
    .set({ status: 'CANCELLED' })
    .where(eq(sessions.id, sessionId))
    .returning();

  await db.insert(auditLogs).values({
    actor_user_id: ctx.userId,
    action: 'SESSION_CANCELLED',
    entity_type: 'session',
    entity_id: sessionId,
    metadata: {
      action: 'cancel',
      from: row.status,
      to: 'CANCELLED',
      video_room_id: row.video_room_id ?? null,
      video_room_disabled: Boolean(row.video_room_id),
    },
  });

  return toSessionView(cancelled);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : null;
}

function extractEventType(payload: Record<string, unknown>): string | null {
  const raw = payload['type'] ?? payload['event'] ?? payload['event_type'];
  return typeof raw === 'string' ? raw.toLowerCase().replace(/[.-]/g, '_') : null;
}

function extractRoomId(payload: Record<string, unknown>): string | null {
  const data = asRecord(payload['data']) ?? asRecord(payload['payload']) ?? payload;
  const room = asRecord(data['room']);
  const raw = data['room_id'] ?? data['roomId'] ?? room?.['id'] ?? room?.['room_id'];
  return typeof raw === 'string' ? raw : null;
}

// The custom user_id embedded in the join JWT (createAuthToken's `user_id` claim,
// which is our own users.id) — 100ms echoes it back on peer events, usually as
// `customer_user_id`. Comparing this against the session's own riser_id/lifter_id
// is more robust than trusting an arbitrary `role` string field name/casing.
function extractPeerUserId(payload: Record<string, unknown>): string | null {
  const data = asRecord(payload['data']) ?? asRecord(payload['payload']) ?? payload;
  const peer = asRecord(data['peer']);
  const raw =
    data['customer_user_id'] ?? data['user_id'] ?? peer?.['customer_user_id'] ?? peer?.['user_id'];
  return typeof raw === 'string' ? raw : null;
}

function isPeerJoinedEvent(type: string): boolean {
  return type.includes('peer_joined') || type.includes('peer_join');
}

function isSessionEndedEvent(type: string): boolean {
  return (
    type.includes('session_ended') ||
    type.includes('session_end') ||
    (type.includes('session') && (type.includes('closed') || type.includes('close')))
  );
}

export async function handleHmsWebhookEvent(
  payload: Record<string, unknown>,
  now = new Date(),
): Promise<{ handled: boolean; eventType: string | null; roomId: string | null }> {
  const eventType = extractEventType(payload);
  const roomId = extractRoomId(payload);
  if (!eventType || !roomId) return { handled: false, eventType, roomId };

  const db = getDb();

  if (isPeerJoinedEvent(eventType)) {
    const [row] = await db.select().from(sessions).where(eq(sessions.video_room_id, roomId)).limit(1);
    if (!row || row.status !== 'SCHEDULED') return { handled: true, eventType, roomId };

    const peerUserId = extractPeerUserId(payload);
    const isRiser = peerUserId !== null && peerUserId === row.riser_id;
    const isLifter = peerUserId !== null && peerUserId === row.lifter_id;

    if (isRiser && row.riser_joined_at === null) {
      await db
        .update(sessions)
        .set({ riser_joined_at: now })
        .where(and(eq(sessions.id, row.id), isNull(sessions.riser_joined_at)));
    }
    if (isLifter && row.lifter_joined_at === null) {
      await db
        .update(sessions)
        .set({ lifter_joined_at: now })
        .where(and(eq(sessions.id, row.id), isNull(sessions.lifter_joined_at)));
    }

    // Both sides present (either already recorded, or just set above) — flip to
    // IN_PROGRESS. Still guarded on status='SCHEDULED' for idempotency against
    // a concurrent/duplicate delivery racing this same check.
    const riserPresent = row.riser_joined_at !== null || isRiser;
    const lifterPresent = row.lifter_joined_at !== null || isLifter;
    if (riserPresent && lifterPresent) {
      await db
        .update(sessions)
        .set({ status: 'IN_PROGRESS', started_at: now })
        .where(and(eq(sessions.id, row.id), eq(sessions.status, 'SCHEDULED')));
    }
    return { handled: true, eventType, roomId };
  }

  if (isSessionEndedEvent(eventType)) {
    const [completed] = await db
      .update(sessions)
      .set({ status: 'COMPLETED', ended_at: now })
      .where(
        and(
          eq(sessions.video_room_id, roomId),
          eq(sessions.status, 'IN_PROGRESS'),
        ),
      )
      .returning({ id: sessions.id });

    // Only start the 48h escrow when this webhook actually completed the
    // session (guarded on IN_PROGRESS above, so it fires exactly once). If the
    // payment isn't `paid` yet, handleSessionCompleted no-ops and the eventual
    // payment.captured webhook starts escrow instead.
    if (completed) {
      await handleSessionCompleted(completed.id);
    }
    return { handled: true, eventType, roomId };
  }

  return { handled: false, eventType, roomId };
}
