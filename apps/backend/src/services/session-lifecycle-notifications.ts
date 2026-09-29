import { eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb } from '../db';
import { sessions, serviceOfferings, users } from '../db/schema';
import { dispatchNotification } from './notification-dispatch.service';
import { shouldDeliverNotification } from './user-settings.service';
import { isEmailEventEnabled } from '../lib/email/event-registry';
import { enqueueTransactionalEmail } from '../workers/transactional-email.queue';
import { buildSessionInviteIcs } from '../lib/calendar/session-invite';
import { renderSessionBookingConfirmedEmail } from '../lib/email/templates/session-booking-confirmed';

interface SessionParty {
  id: string;
  name: string;
  email: string;
}

interface SessionLifecycleData {
  sessionId: string;
  scheduledAt: Date | null;
  offeringTitle: string | null;
  offeringDurationMinutes: number | null;
  riser: SessionParty;
  lifter: SessionParty;
}

/** One shared join, reused by every notify* function below — avoids 4 near-
 * duplicate queries for the same riser/lifter/offering data. */
async function fetchSessionParties(sessionId: string): Promise<SessionLifecycleData | null> {
  const db = getDb();
  const riser = alias(users, 'riser');
  const lifter = alias(users, 'lifter');

  const [row] = await db
    .select({
      scheduledAt:     sessions.scheduled_at,
      offeringTitle:   serviceOfferings.title,
      offeringMinutes: serviceOfferings.duration_minutes,
      riserId:         riser.id,
      riserName:       riser.name,
      riserEmail:      riser.email,
      lifterId:        lifter.id,
      lifterName:      lifter.name,
      lifterEmail:     lifter.email,
    })
    .from(sessions)
    .innerJoin(riser, eq(riser.id, sessions.riser_id))
    .innerJoin(lifter, eq(lifter.id, sessions.lifter_id))
    .leftJoin(serviceOfferings, eq(serviceOfferings.id, sessions.offering_id))
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!row) return null;

  return {
    sessionId,
    scheduledAt:             row.scheduledAt,
    offeringTitle:           row.offeringTitle,
    offeringDurationMinutes: row.offeringMinutes,
    riser:  { id: row.riserId, name: row.riserName, email: row.riserEmail },
    lifter: { id: row.lifterId, name: row.lifterName, email: row.lifterEmail },
  };
}

function sessionLabel(data: SessionLifecycleData): string {
  return data.offeringTitle ?? 'your Lyftrr session';
}

/** Booking requested (D181/D186) — Lifter only, the one who needs to act.
 * The Riser already sees their own "Booking Confirmed" screen synchronously
 * from bookSession()'s own response, so they need no notification here. */
export async function notifyBookingRequested(sessionId: string): Promise<void> {
  try {
    const data = await fetchSessionParties(sessionId);
    if (!data) return;

    await dispatchNotification({
      userId: data.lifter.id,
      type: 'session_booking_requested',
      payload: {
        message: `${data.riser.name} requested a session (${sessionLabel(data)}) with you.`,
        url: '/dashboard-lifter/session-requests',
      },
    });
  } catch (err) {
    console.error('[session-lifecycle-notifications] notifyBookingRequested failed', {
      sessionId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Booking confirmed — both parties, in-app + push via dispatchNotification,
 * plus a richer email (HTML + one .ics calendar invite, sent once, not
 * re-attached on every reminder) via the must-succeed transactional-email
 * queue. skipEmailChannel:true on the dispatchNotification calls prevents a
 * second, plain-text email from also going out for the same event.
 */
export async function notifyBookingConfirmed(sessionId: string): Promise<void> {
  try {
    const data = await fetchSessionParties(sessionId);
    if (!data || !data.scheduledAt) return;

    const ics = buildSessionInviteIcs({
      sessionId: data.sessionId,
      scheduledAt: data.scheduledAt,
      durationMinutes: data.offeringDurationMinutes,
      offeringTitle: data.offeringTitle,
      riser: { name: data.riser.name, email: data.riser.email },
      lifter: { name: data.lifter.name, email: data.lifter.email },
    });
    const label = sessionLabel(data);

    for (const [party, counterpartName] of [
      [data.riser, data.lifter.name],
      [data.lifter, data.riser.name],
    ] as const) {
      await dispatchNotification({
        userId: party.id,
        type: 'session_booking_confirmed',
        payload: { message: `Your session (${label}) with ${counterpartName} is confirmed.` },
        skipEmailChannel: true,
      });

      const emailAllowed =
        (await shouldDeliverNotification(party.id, 'sessionReminders', 'email')) &&
        isEmailEventEnabled('session_booking_confirmed');
      if (!emailAllowed) continue;

      const { html, text } = renderSessionBookingConfirmedEmail({
        recipientName: party.name,
        counterpartName,
        offeringTitle: data.offeringTitle,
        sessionDateIso: data.scheduledAt.toISOString(),
      });
      await enqueueTransactionalEmail(`booking-confirmed-${sessionId}-${party.id}`, {
        to: party.email,
        subject: 'Your Lyftrr session is confirmed',
        htmlBody: html,
        textBody: text,
        attachments: [{ name: 'session.ics', content: ics, contentType: 'text/calendar; charset=utf-8; method=REQUEST' }],
        eventKey: 'session_booking_confirmed',
        sourceId: sessionId,
      });
    }
  } catch (err) {
    console.error('[session-lifecycle-notifications] notifyBookingConfirmed failed', {
      sessionId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Cancellation — the other party only, never the one who clicked cancel. */
export async function notifyCancelled(sessionId: string, cancelledBy: string): Promise<void> {
  try {
    const data = await fetchSessionParties(sessionId);
    if (!data) return;

    const otherParty = cancelledBy === data.riser.id ? data.lifter : data.riser;
    await dispatchNotification({
      userId: otherParty.id,
      type: 'session_cancelled',
      payload: { message: `Your session (${sessionLabel(data)}) was cancelled.` },
    });
  } catch (err) {
    console.error('[session-lifecycle-notifications] notifyCancelled failed', {
      sessionId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Reschedule accepted — notify whoever proposed the new time (not the one
 * who just called accept), mirroring notifyCancelled's shape. */
export async function notifyRescheduleConfirmed(sessionId: string, acceptedBy: string): Promise<void> {
  try {
    const data = await fetchSessionParties(sessionId);
    if (!data) return;

    const proposer = acceptedBy === data.riser.id ? data.lifter : data.riser;
    await dispatchNotification({
      userId: proposer.id,
      type: 'session_reschedule_confirmed',
      payload: { message: `Your proposed new time for ${sessionLabel(data)} was accepted.` },
    });
  } catch (err) {
    console.error('[session-lifecycle-notifications] notifyRescheduleConfirmed failed', {
      sessionId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Feedback requested — both parties, each linking to their own real
 * feedback page (session_feedback already models both author_roles). */
export async function notifyFeedbackRequested(sessionId: string): Promise<void> {
  try {
    const data = await fetchSessionParties(sessionId);
    if (!data) return;

    const label = sessionLabel(data);
    await dispatchNotification({
      userId: data.riser.id,
      type: 'session_feedback_requested',
      payload: { message: `How was your session (${label})? Share your feedback.`, url: `/sessions/completed/${sessionId}` },
    });
    await dispatchNotification({
      userId: data.lifter.id,
      type: 'session_feedback_requested',
      payload: { message: `How was your session (${label})? Share your feedback.`, url: `/dashboard-lifter/session-completed/${sessionId}` },
    });
  } catch (err) {
    console.error('[session-lifecycle-notifications] notifyFeedbackRequested failed', {
      sessionId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

// Re-exported so callers that only need one join (e.g. the reminder worker)
// don't need to duplicate this query themselves.
export { fetchSessionParties };
export type { SessionLifecycleData };
