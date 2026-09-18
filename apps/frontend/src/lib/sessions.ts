import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type SessionStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'NO_SHOW'
  // Either party proposed an alternative time (reschedule); awaiting the
  // *other* party's accept/reject of that specific new time before it becomes
  // ACCEPTED.
  | 'PENDING_RESCHEDULE_CONFIRMATION';

export interface SessionView {
  id: string;
  riser_id: string;
  lifter_id: string;
  offering_id: string | null;
  status: SessionStatus;
  topic: string;
  topic_notes: string | null;
  scheduled_at: string | null;
  /** Set while status is PENDING; the Lifter must respond before this instant
   * or the session auto-expires. Null once the Lifter has responded. */
  response_deadline: string | null;
  /** The proposing party's new time while status is PENDING_RESCHEDULE_CONFIRMATION —
   * distinct from scheduled_at (the original requested time). */
  proposed_alternative_at: string | null;
  /** Who proposed the pending reschedule (riser_id or lifter_id) — null outside
   * PENDING_RESCHEDULE_CONFIRMATION. Compare to the viewer's own id to decide
   * "respond" vs "waiting for the other party" UI. */
  reschedule_proposed_by: string | null;
  video_room_id: string | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  /** Manual, Lifter-authored recap shown to the Riser on Session Completed — the
   * product's chosen substitute for an AI-generated summary (no such pipeline
   * exists yet), not a stopgap for it. */
  lifter_summary: string | null;
  /** Raw actor id, null until CANCELLED. Compare to `lifter_id`/`riser_id` to
   * tell which side cancelled — never a separately-stored role. */
  cancelled_by: string | null;
  /** Free-text reason the cancelling party gave at cancel time. Null if none
   * was given (it's optional) or the session was never cancelled. */
  cancellation_reason: string | null;
  /** Ordered, Lifter-authored agenda for this session. Null/empty means the
   * Lifter hasn't set one yet — render a real empty state, not a default. */
  agenda: SessionAgendaItem[] | null;
}

/** Renders a deadline as a countdown, e.g. "2h 15m" / "45m" / "Expired". Caller
 * composes the surrounding copy (e.g. "left to respond") since that varies by
 * who's waiting on whom. */
export function formatTimeRemaining(iso: string | null, now: number): { label: string; urgent: boolean; expired: boolean } {
  if (!iso) return { label: '—', urgent: false, expired: false };
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return { label: 'Expired', urgent: true, expired: true };
  const totalMinutes = Math.floor(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const label = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  return { label, urgent: hours < 2, expired: false };
}

export interface SessionAgendaItem {
  label: string;
  duration_minutes: number;
}

export interface SessionOtherParty {
  user_id: string;
  role: 'riser' | 'lifter';
  name: string;
  title: string;
}

export type SessionPaymentStatus =
  | 'created'
  | 'paid'
  | 'in_escrow'
  | 'released'
  | 'disputed'
  | 'refunded'
  | 'payout_reversed'
  | 'failed';

export type LifterPayoutStatus = 'queued' | 'processing' | 'processed' | 'failed' | 'reversed';

export interface SessionDetail extends SessionView {
  other_party: SessionOtherParty;
  /** Null for legacy sessions with no payment row. `'created'` means unpaid — not yet safe for the lifter to accept. */
  payment_status: SessionPaymentStatus | null;
  /** From the booked offering — null for legacy sessions with no offering_id. */
  duration_minutes: number | null;
  /** From the booked offering — lets a declined session link to Connect
   * pre-filtered to the same category, instead of a bare browse. */
  offering_category: string | null;
  /** From the booked offering, in whole rupees — null for legacy sessions with no offering_id. */
  price_inr: number | null;
  /** Real payment/escrow state — no fabricated multi-step refund timeline,
   * that level of history isn't tracked. Null with no payment row. */
  escrow_release_at: string | null;
  payment_updated_at: string | null;
  /** Null unless a payout has actually been queued for this session's payment. */
  lifter_payout_status: LifterPayoutStatus | null;
  /** Real per-session payout breakdown — set at order creation, not only once
   * paid out, so these exist even for a still-PENDING session. Only show as a
   * "Payout Details" section once status is COMPLETED (money hasn't moved
   * before then). Null only when no session_payments row exists. */
  amount_paise: number | null;
  platform_fee_paise: number | null;
  lifter_payout_paise: number | null;
  /** Whether the caller has already left feedback on this session — real
   * session_feedback signal, not inferred from status. */
  has_submitted_feedback: boolean;
}

/** Razorpay order returned by POST /api/sessions/book — `amount` is in paise. */
export interface SessionOrder {
  orderId: string;
  amount: number;
  currency: string;
  sessionPaymentId: string;
}

export interface BookSessionResponse extends SessionView {
  payment: SessionOrder;
}

async function throwApiError(res: Response, fallback: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? fallback);
}

export async function bookSession(
  input: { offering_id: string; proposed_time: string; topic_notes?: string },
  signal?: AbortSignal,
): Promise<BookSessionResponse> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/sessions/book`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
  if (!res.ok) await throwApiError(res, `book_${res.status}`);
  return res.json() as Promise<BookSessionResponse>;
}

export interface ListSessionsResponse {
  sessions: SessionDetail[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export async function fetchSessions(
  query: { status?: SessionStatus[]; role?: 'riser' | 'lifter'; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<ListSessionsResponse> {
  const params = new URLSearchParams();
  if (query.status?.length) params.set('status', query.status.join(','));
  if (query.role) params.set('role', query.role);
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(query.limit ?? 9));
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions?${params.toString()}`,
    { signal },
  );
  if (!res.ok) await throwApiError(res, `sessions_${res.status}`);
  return res.json() as Promise<ListSessionsResponse>;
}

export async function fetchSession(id: string, signal?: AbortSignal): Promise<SessionDetail> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}`,
    { signal },
  );
  if (!res.ok) await throwApiError(res, `session_${res.status}`);
  return res.json() as Promise<SessionDetail>;
}

/** Lifter writes/edits their manual session recap. COMPLETED sessions only. */
export async function updateSessionSummary(
  id: string,
  summary: string,
  signal?: AbortSignal,
): Promise<SessionView> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}/summary`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary }),
      signal,
    },
  );
  if (!res.ok) await throwApiError(res, `summary_${res.status}`);
  return res.json() as Promise<SessionView>;
}

/** Lifter sets/edits the session-specific agenda. Editable any time before COMPLETED/terminal. */
export async function updateSessionAgenda(
  id: string,
  agenda: SessionAgendaItem[],
  signal?: AbortSignal,
): Promise<SessionView> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}/agenda`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agenda }),
      signal,
    },
  );
  if (!res.ok) await throwApiError(res, `agenda_${res.status}`);
  return res.json() as Promise<SessionView>;
}

/** Lifter accepts a PENDING request — no payout account required yet; see session-payment.ts's releaseEscrow for how a missing one is handled at actual payout time. */
export async function acceptSession(id: string, signal?: AbortSignal): Promise<SessionView> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}/accept`,
    { method: 'POST', signal },
  );
  if (!res.ok) await throwApiError(res, `accept_${res.status}`);
  return res.json() as Promise<SessionView>;
}

/** Lifter-only "End Session" (mirrors Zoom's host-only "End Meeting for All") —
 * ends the appointment for both parties immediately, distinct from either
 * side's own "Leave" (which never ends it for the other party). 403 if the
 * caller isn't the lifter, 409 `invalid_transition` if not IN_PROGRESS. */
export async function completeSession(id: string, signal?: AbortSignal): Promise<SessionView> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}/complete`,
    { method: 'POST', signal },
  );
  if (!res.ok) await throwApiError(res, `complete_${res.status}`);
  return res.json() as Promise<SessionView>;
}

export interface SessionRoomResponse {
  session_id: string;
  room_id: string;
  role: 'lifter' | 'riser';
  auth_token: string;
  can_join_from: string;
  can_join_until: string;
  /** Whether 100ms will actually record this room (account/template config) —
   * not whether it's recording right now. */
  recording_enabled: boolean;
}

/** Creates/reuses the 100ms room and returns a per-user join token. 403 `outside_join_window`, 503 `video_not_configured`, 502 `video_provider_error`. */
export async function getSessionRoom(id: string, signal?: AbortSignal): Promise<SessionRoomResponse> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}/room`,
    { method: 'POST', signal },
  );
  if (!res.ok) await throwApiError(res, `room_${res.status}`);
  return res.json() as Promise<SessionRoomResponse>;
}

export interface VerifySessionPaymentResponse {
  ok: boolean;
  paymentStatus: SessionPaymentStatus;
}

/** Verifies the Razorpay signature right after checkout success and applies the same
 * payment-captured transition the webhook applies. 400 `invalid_signature`/`order_mismatch`,
 * 403 `forbidden` if the caller isn't the riser on this session. */
export async function verifySessionPayment(
  sessionId: string,
  payment: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
  signal?: AbortSignal,
): Promise<VerifySessionPaymentResponse> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(sessionId)}/verify-payment`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payment),
      signal,
    },
  );
  if (!res.ok) await throwApiError(res, `verify_payment_${res.status}`);
  return res.json() as Promise<VerifySessionPaymentResponse>;
}

export interface AlternativeLifter {
  lifter_id: string;
  name: string;
}

export interface DeclineSessionResponse {
  session: SessionView;
  alternatives: AlternativeLifter[];
}

/** Lifter declines a PENDING/ACCEPTED/SCHEDULED request; the session moves to CANCELLED. */
export async function declineSession(id: string, signal?: AbortSignal): Promise<DeclineSessionResponse> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}/decline`,
    { method: 'POST', signal },
  );
  if (!res.ok) await throwApiError(res, `decline_${res.status}`);
  return res.json() as Promise<DeclineSessionResponse>;
}

/** Either participant cancels an upcoming session; disables the 100ms room if one exists. */
export async function cancelSession(id: string, reason?: string, signal?: AbortSignal): Promise<SessionView> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}/cancel`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reason?.trim() ? { reason: reason.trim() } : {}),
      signal,
    },
  );
  if (!res.ok) await throwApiError(res, `cancel_${res.status}`);
  return res.json() as Promise<SessionView>;
}

/** Downloads a session's real PDF invoice — throws `invoice_${status}` (e.g.
 * `invoice_409` when no captured payment exists yet) rather than a blank file. */
export async function downloadSessionInvoice(id: string, signal?: AbortSignal): Promise<void> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}/invoice`,
    { signal },
  );
  if (!res.ok) await throwApiError(res, `invoice_${res.status}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `lyftrr-invoice-${id}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Either party proposes an alternative time for a pending/accepted request.
 * Moves the session to PENDING_RESCHEDULE_CONFIRMATION — it does NOT confirm
 * until the other party accepts via respond-to-reschedule. */
export async function rescheduleSession(
  id: string,
  proposedTime: string,
  signal?: AbortSignal,
): Promise<SessionView> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}/reschedule`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposed_time: proposedTime }),
      signal,
    },
  );
  if (!res.ok) await throwApiError(res, `reschedule_${res.status}`);
  return res.json() as Promise<SessionView>;
}

/** Whichever party did NOT propose it accepts or rejects the alternative time. */
export async function respondToReschedule(
  id: string,
  action: 'accept' | 'reject',
  signal?: AbortSignal,
): Promise<DeclineSessionResponse> {
  const res = await authedFetch(
    `${config.NEXT_PUBLIC_API_URL}/api/sessions/${encodeURIComponent(id)}/respond-to-reschedule`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
      signal,
    },
  );
  if (!res.ok) await throwApiError(res, `respond_to_reschedule_${res.status}`);
  return res.json() as Promise<DeclineSessionResponse>;
}

export interface LifterSessionRequestRiser {
  user_id: string;
  name: string;
  avatar_url: string | null;
  title: string;
}

export interface LifterSessionRequestMatch {
  score: number;
  explanation: string;
}

export interface LifterSessionRequest {
  session_id: string;
  riser: LifterSessionRequestRiser;
  topic: string;
  topic_notes: string | null;
  requested_time: string | null;
  response_deadline: string | null;
  match: LifterSessionRequestMatch | null;
  /** null only for a legacy request with no payment row. 'created' means the
   * Riser hasn't finished checkout yet — Accept will 402 until this becomes
   * 'paid'. A 'failed' payment never reaches this list (the session is
   * cancelled immediately instead), so it's never actually seen here. */
  payment_status: SessionPaymentStatus | null;
  /** Null only for a legacy session whose offering has since been deleted —
   * the reschedule slot picker falls back to a sane default in that case. */
  duration_minutes: number | null;
}

/** The caller's (Lifter's) own pending session requests, with a Riser snapshot
 * and live AI match score/reasoning — backs the Session Requests screen. */
export async function fetchLifterSessionRequests(
  signal?: AbortSignal,
): Promise<{ requests: LifterSessionRequest[] }> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/session-requests`, { signal });
  if (!res.ok) await throwApiError(res, `session_requests_${res.status}`);
  return res.json() as Promise<{ requests: LifterSessionRequest[] }>;
}

/** sessionStorage handoff from book-session → booking-confirmed (display-only fallback). */
export interface LastBookingHandoff {
  sessionId: string;
  offeringTitle: string;
  category: string;
  durationMinutes: number;
  deliveryFormat: string;
  amountPaise: number;
  lifterName: string;
  scheduledAt: string;
}

const HANDOFF_KEY = 'lyftrr:last-booking';

export function saveBookingHandoff(handoff: LastBookingHandoff): void {
  try {
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(handoff));
  } catch {
    // storage unavailable (private mode) — confirmation falls back to the API fetch
  }
}

export function readBookingHandoff(sessionId: string): LastBookingHandoff | null {
  try {
    const raw = sessionStorage.getItem(HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastBookingHandoff;
    return parsed.sessionId === sessionId ? parsed : null;
  } catch {
    return null;
  }
}
