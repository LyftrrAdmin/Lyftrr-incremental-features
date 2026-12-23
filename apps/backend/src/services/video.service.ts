import crypto from 'crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { config } from '../config';
import { getDb } from '../db';
import { auditLogs, sessions, sessionReliabilityEvents } from '../db/schema';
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
import { handleSessionCompleted, refundSessionPayment } from './session-payment';
import { refreshReputationScore } from './reputation.service';
import { notifyBookingConfirmed, notifyCancelled, notifyFeedbackRequested } from './session-lifecycle-notifications';
import { scheduleSessionReminders, cancelSessionReminders } from '../workers/session-reminder.queue';
import { VIDEO_JOIN_EARLY_MINUTES, VIDEO_JOIN_LATE_MINUTES, SESSION_CANCELLATION_REFUND_WINDOW_HOURS } from '@lyftrr/constants';

const HMS_API_BASE = 'https://api.100ms.live/v2';
export const DEFAULT_DURATION_MINUTES = 60;
const JOIN_EARLY_MS = VIDEO_JOIN_EARLY_MINUTES * 60 * 1000;
const JOIN_LATE_MS = VIDEO_JOIN_LATE_MINUTES * 60 * 1000;
// Reliability scoring's own "arrived late" threshold — distinct from JOIN_LATE_MS
// above, which governs whether joining is allowed *at all* (relative to the
// session's end). This is relative to the scheduled start, for scoring only.
const LATE_JOIN_GRACE_MS = 5 * 60 * 1000;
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

/** True when the 100ms API keys are set (rooms can be created and joined). */
export function hmsConfigured(): boolean {
  return Boolean(config.HMS_ACCESS_KEY && config.HMS_SECRET);
}

/**
 * Signed 100ms app token for one person in one room. `role` must exist in the
 * room's template ('lifter'/'riser' for sessions, 'host'/'speaker'/'attendee'
 * for webinars). Valid only between canJoinFrom and canJoinUntil.
 */
export function createAuthToken(input: {
  roomId: string;
  userId: string;
  role: string;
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
  return createHmsRoomNamed({
    name: roomNameForSession(sessionId),
    description: `LYFTRR coaching session ${sessionId}`,
    templateId: requireHmsConfig().templateId,
    now,
  });
}

/** Creates a 100ms room from a template and returns its id. */
export async function createHmsRoomNamed(input: { name: string; description: string; templateId?: string | undefined; now: Date }): Promise<string> {
  const { now } = input;
  const body: Record<string, string> = { name: input.name, description: input.description };
  if (input.templateId) body['template_id'] = input.templateId;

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

/**
 * Whether 100ms will actually record this room — the account/template can
 * have recording turned off entirely, in which case there's nothing to
 * start regardless of what the UI might otherwise claim. Never throws: a
 * failed check degrades to "not enabled" rather than blocking the join.
 */
async function checkRecordingEnabled(roomId: string, now: Date): Promise<boolean> {
  try {
    const res = await fetch(`${HMS_API_BASE}/rooms/${encodeURIComponent(roomId)}`, {
      headers: { Authorization: `Bearer ${createManagementToken(now)}` },
    });
    if (!res.ok) return false;
    const payload = await res.json() as { recording_info?: { enabled?: unknown } };
    return payload.recording_info?.enabled === true;
  } catch {
    return false;
  }
}

export async function disableHmsRoom(roomId: string, now: Date): Promise<void> {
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
  const [row] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);

  if (!row) throw new SessionNotFoundError();
  if (row.riser_id !== ctx.userId && row.lifter_id !== ctx.userId) {
    throw new SessionForbiddenError();
  }

  // The session's own real column (set at booking time) — no join needed
  // anymore. Only falls back for a session booked before this column existed
  // whose offering has since been deleted too (genuinely unrecoverable).
  return {
    session: row,
    durationMinutes: row.duration_minutes ?? DEFAULT_DURATION_MINUTES,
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

export async function ensureVideoRoom(row: SessionRow, now: Date): Promise<string> {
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

  // Fire-and-forget, same convention as refreshReputationScore below — a
  // notification/scheduling hiccup must never block the accept flow itself.
  notifyBookingConfirmed(sessionId).catch((err) => {
    console.error('[video.service] failed to notify booking confirmed', err);
  });
  if (scheduled.scheduled_at) {
    scheduleSessionReminders(sessionId, scheduled.scheduled_at).catch((err) => {
      console.error('[video.service] failed to schedule session reminders', err);
    });
  }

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
  const recordingEnabled = await checkRecordingEnabled(roomId, now);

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
    recording_enabled: recordingEnabled,
  };
}

export async function cancelSessionAndDisableRoom(
  ctx: TrajectoryAuthContext,
  sessionId: string,
  now = new Date(),
  reason?: string,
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

  // Move the money FIRST, same principle as declineSession/resolveDispute: if
  // the refund fails, the session must NOT already be marked CANCELLED —
  // otherwise the error bubbles up as a 500 while the Riser's payment is
  // stranded 'paid' with no refund and no way to retry through this same path.
  // Full refund only when cancelling far enough ahead of the session's own
  // scheduled_at, matching the cancellation policy shown on Booking Confirmed
  // — applies regardless of whether the session had even been accepted yet.
  // refundSessionPayment itself already no-ops for a payment still stuck at
  // 'created' (Riser never completed checkout), so an unpaid PENDING request
  // costs nothing to "refund" either way.
  const refundWindowMs = SESSION_CANCELLATION_REFUND_WINDOW_HOURS * 60 * 60 * 1000;
  const eligibleForRefund =
    row.scheduled_at !== null && row.scheduled_at.getTime() - now.getTime() >= refundWindowMs;
  if (eligibleForRefund) {
    await refundSessionPayment(sessionId, ctx.userId, 'session_cancelled');
  }

  if (row.video_room_id) {
    await disableHmsRoom(row.video_room_id, now);
  }

  const [cancelled] = await db
    .update(sessions)
    .set({ status: 'CANCELLED', cancelled_by: ctx.userId, cancellation_reason: reason ?? null })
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
      reason: reason ?? null,
      refunded: eligibleForRefund,
    },
  });

  // A cancelled session must not still buzz someone with a T-24h/1h/15m
  // reminder for a session that no longer exists.
  cancelSessionReminders(sessionId).catch((err) => {
    console.error('[video.service] failed to cancel session reminders', err);
  });
  notifyCancelled(sessionId, ctx.userId).catch((err) => {
    console.error('[video.service] failed to notify cancellation', err);
  });

  // Reliability event only for a real confirmed booking (SCHEDULED) — cancelling
  // a not-yet-accepted/scheduled request was never a firm commitment to break.
  if (row.status === 'SCHEDULED') {
    const role = row.riser_id === ctx.userId ? 'riser' : 'lifter';
    await db.insert(sessionReliabilityEvents).values({
      session_id: sessionId,
      user_id: ctx.userId,
      role,
      event_type: 'cancellation',
    });
    refreshReputationScore(ctx.userId, role).catch((err) => {
      console.error('[video.service] failed to refresh reputation score after cancellation', err);
    });
  }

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

async function recordLateJoin(sessionId: string, userId: string, role: 'riser' | 'lifter'): Promise<void> {
  const db = getDb();
  await db.insert(sessionReliabilityEvents).values({
    session_id: sessionId,
    user_id: userId,
    role,
    event_type: 'late_join',
  });
  refreshReputationScore(userId, role).catch((err) => {
    console.error('[video.service] failed to refresh reputation score after late join', err);
  });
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

// 'beam.recording.success' / 'beam.recording.failed' — 100ms's recording
// lifecycle events. Logged only for now: no artifact storage/playback is
// built, this just closes the gap where these silently fell through to
// `handled: false` with nothing recorded that a recording happened at all.
function isRecordingEvent(type: string): boolean {
  return type.includes('recording');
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

    const isLate = Boolean(row.scheduled_at) && now.getTime() - row.scheduled_at!.getTime() > LATE_JOIN_GRACE_MS;

    if (isRiser && row.riser_joined_at === null) {
      await db
        .update(sessions)
        .set({ riser_joined_at: now })
        .where(and(eq(sessions.id, row.id), isNull(sessions.riser_joined_at)));
      if (isLate) await recordLateJoin(row.id, row.riser_id, 'riser');
    }
    if (isLifter && row.lifter_joined_at === null) {
      await db
        .update(sessions)
        .set({ lifter_joined_at: now })
        .where(and(eq(sessions.id, row.id), isNull(sessions.lifter_joined_at)));
      if (isLate) await recordLateJoin(row.id, row.lifter_id, 'lifter');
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
    // 100ms fires this the instant the room's peer count hits zero — that's
    // not the same thing as "the appointment is genuinely over." Either party
    // leaving briefly (a connectivity blip, an accidental click) empties the
    // room too, and used to complete the session on the spot with no way
    // back in. The session's own fixed scheduled end time is a real signal we
    // already have and don't need a webhook to tell us: if the room emptied
    // before that time, treat it as a premature/likely-temporary gap and
    // leave the session IN_PROGRESS (already rejoinable — see canJoin in
    // MySessionsPage.tsx) rather than finalizing it. A deliberate early
    // finish is handled by the explicit Lifter "End Session" action
    // (transitionSession('complete')) instead, not by this passive signal.
    const [row] = await db
      .select({
        id: sessions.id,
        riser_id: sessions.riser_id,
        lifter_id: sessions.lifter_id,
        scheduled_at: sessions.scheduled_at,
        duration_minutes: sessions.duration_minutes,
      })
      .from(sessions)
      .where(and(eq(sessions.video_room_id, roomId), eq(sessions.status, 'IN_PROGRESS')))
      .limit(1);

    if (!row) return { handled: true, eventType, roomId };

    // duration_minutes is captured on the row at booking time (real column,
    // not a join) — it's only missing for a session booked before that
    // column existed whose offering has since been deleted too, genuinely
    // unrecoverable. Logged loudly since a guessed duration here is a real
    // guess, not routine.
    if (row.duration_minutes === null) {
      console.warn('[video.service] session has no recorded duration — guessing default for scheduled-end check', {
        sessionId: row.id,
        roomId,
      });
    }
    const durationMinutes = row.duration_minutes ?? DEFAULT_DURATION_MINUTES;
    const scheduledEndMs = row.scheduled_at ? row.scheduled_at.getTime() + durationMinutes * 60_000 : null;

    if (scheduledEndMs !== null && now.getTime() < scheduledEndMs) {
      console.log('[video.service] room emptied before scheduled end — leaving session open for rejoin', {
        sessionId: row.id,
        roomId,
        scheduledEndMs,
        nowMs: now.getTime(),
      });
      return { handled: true, eventType, roomId };
    }

    const [completed] = await db
      .update(sessions)
      .set({ status: 'COMPLETED', ended_at: now })
      .where(and(eq(sessions.id, row.id), eq(sessions.status, 'IN_PROGRESS')))
      .returning({ id: sessions.id, riser_id: sessions.riser_id, lifter_id: sessions.lifter_id });

    // Only start the 48h escrow when this webhook actually completed the
    // session (guarded on IN_PROGRESS above, so it fires exactly once). If the
    // payment isn't `paid` yet, handleSessionCompleted no-ops and the eventual
    // payment.captured webhook starts escrow instead.
    if (completed) {
      await handleSessionCompleted(completed.id);

      // Crossing min_sessions_for_score doesn't require a feedback/reliability
      // event of its own — refresh both sides so a cached score reflects a
      // newly-eligible session count even on an uneventful, on-time session.
      refreshReputationScore(completed.riser_id, 'riser').catch((err) => {
        console.error('[video.service] failed to refresh riser reputation on completion', err);
      });
      refreshReputationScore(completed.lifter_id, 'lifter').catch((err) => {
        console.error('[video.service] failed to refresh lifter reputation on completion', err);
      });
      notifyFeedbackRequested(completed.id).catch((err) => {
        console.error('[video.service] failed to notify feedback requested', err);
      });
    }
    return { handled: true, eventType, roomId };
  }

  if (isRecordingEvent(eventType)) {
    console.log('[video.service] recording event', { eventType, roomId, payload });
    return { handled: true, eventType, roomId };
  }

  return { handled: false, eventType, roomId };
}
