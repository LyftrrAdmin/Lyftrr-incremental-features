'use client';

import { useEffect, useState } from 'react';
import type { SessionDetail, SessionView } from '@/lib/sessions';
import { rescheduleSession } from '@/lib/sessions';
import { RescheduleSlotPicker } from './RescheduleSlotPicker';

const RESCHEDULE_ERROR_MESSAGES: Record<string, string> = {
  slot_unavailable: 'That time was just taken — pick another slot.',
  forbidden: "You can't reschedule this session.",
};

function ModalOverlay({
  onClose,
  labelledBy,
  children,
}: {
  onClose: () => void;
  labelledBy: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onClick={onClose}
    >
      {children}
    </div>
  );
}

/**
 * Step 1 of the cancel/reschedule flow — opened from an upcoming session card's Cancel
 * button. Offers a choice: cancel outright, or (display-only for now, see DRIFT-020 —
 * the real `/reschedule` endpoint is lifter-initiated, not riser self-service) reschedule.
 */
export function CancelSessionModal({
  session,
  scheduledLabel,
  open,
  onClose,
  onChooseCancel,
  onChooseReschedule,
}: {
  session: SessionDetail | null;
  scheduledLabel: string;
  open: boolean;
  onClose: () => void;
  onChooseCancel: () => void;
  onChooseReschedule: () => void;
}) {
  if (!open || !session) return null;

  return (
    <ModalOverlay onClose={onClose} labelledBy="cancel-session-modal-title">
      <div
        className="relative w-full max-w-[611px] rounded-[28px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="cancel-session-modal-title" className="font-outfit text-2xl font-semibold text-auth-text">
          Cancel Session
        </h2>

        <div className="mt-6 rounded-[20px] bg-dash-calendar-bg p-5">
          <h3 className="font-outfit text-lg font-medium text-auth-text">{session.topic}</h3>
          <p className="mt-1 font-outfit text-sm text-dash-text-description">
            with {session.other_party.name} &middot; {session.other_party.title}
          </p>
          <p className="mt-1 font-outfit text-sm text-dash-modal-subtitle">{scheduledLabel}</p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-[10px] bg-dash-insight-tag-bg p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/cancel-session-modal-icon.png" alt="" className="h-[18px] w-[18px] object-contain" aria-hidden />
              </div>
              <p className="font-outfit text-sm text-dash-modal-text-light">Cancel Session</p>
            </div>
            <p className="font-outfit text-xs text-dash-modal-subtitle">Cancel this session. This action cannot be undone.</p>
            <button
              type="button"
              onClick={onChooseCancel}
              className="dash-edit-btn-gradient-border mt-auto flex h-[44px] items-center justify-center rounded-[10px] font-outfit text-[16px] text-dash-view-profile-text transition-opacity hover:opacity-90"
            >
              Cancel Session
            </button>
          </div>

          <div className="dash-highlight-card-gradient-border flex flex-col gap-3 rounded-[10px] p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-dash-icon-circle-bg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/calendar-invite-icon.png" alt="" className="h-[18px] w-[18px] object-contain" aria-hidden />
              </div>
              <p className="font-outfit text-sm text-dash-modal-text-light">Reschedule Session</p>
            </div>
            <p className="font-outfit text-xs text-dash-modal-subtitle">Pick a new date &amp; time that works better for you.</p>
            <button
              type="button"
              onClick={onChooseReschedule}
              className="mt-auto flex h-[44px] items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
            >
              Reschedule Session
            </button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
}

/** Step 2a — confirms the cancellation, with an optional reason, then calls onConfirm. */
export function CancelBookingConfirmationModal({
  open,
  onClose,
  onConfirm,
  submitting = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  submitting?: boolean;
}) {
  const [reason, setReason] = useState('');

  if (!open) return null;

  return (
    <ModalOverlay onClose={onClose} labelledBy="cancel-booking-modal-title">
      <div
        className="relative w-full max-w-[611px] rounded-[28px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="cancel-booking-modal-title" className="font-outfit text-2xl font-semibold text-auth-text">
          Are you sure you want to cancel?
        </h2>
        <p className="mt-2 font-outfit text-[16px] text-auth-placeholder">
          Since you are cancelling within 24 hours of the session, there will be no refund.
        </p>

        <label htmlFor="cancel-booking-reason" className="mb-2 mt-6 block font-outfit text-[13px] font-semibold text-dash-label-text">
          Reason (optional)
        </label>
        <textarea
          id="cancel-booking-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Please enter your reason"
          className="h-[120px] w-full resize-none rounded-[12px] bg-auth-input px-4 py-3 font-outfit text-[16px] text-auth-placeholder outline-none placeholder:text-auth-placeholder"
        />

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="flex h-[44px] flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            Don&apos;t Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(reason)}
            disabled={submitting}
            className="dash-edit-btn-gradient-border flex h-[44px] flex-1 items-center justify-center rounded-[10px] font-outfit text-[16px] text-dash-view-profile-text transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {submitting ? 'Cancelling…' : 'Cancel Booking'}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}

/**
 * Real reschedule flow: fetches the Lifter's actual open slots (via
 * RescheduleSlotPicker) and proposes the chosen time through the real
 * `POST /:id/reschedule` endpoint. Either party can open this from their own
 * upcoming-session card — the backend now accepts a proposal from whichever
 * side calls it, and the *other* side must accept/reject (see
 * MySessionsPage.tsx's UpcomingSessionCard, which already renders that
 * accept/reject/waiting state once the session comes back as
 * PENDING_RESCHEDULE_CONFIRMATION).
 */
export function RescheduleDateTimeModal({
  session,
  open,
  onClose,
  onRescheduled,
}: {
  session: SessionDetail | null;
  open: boolean;
  onClose: () => void;
  onRescheduled: (session: SessionView) => void;
}) {
  const [selectedStart, setSelectedStart] = useState<Date | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposed, setProposed] = useState<SessionView | null>(null);

  // Reset local state whenever a different session is opened.
  useEffect(() => {
    setSelectedStart(null);
    setSubmitting(false);
    setError(null);
    setProposed(null);
  }, [session?.id]);

  if (!open || !session) return null;

  const handleClose = () => {
    onClose();
  };

  const handleSubmit = async () => {
    if (!selectedStart || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await rescheduleSession(session.id, selectedStart.toISOString());
      setProposed(result);
      onRescheduled(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setError(RESCHEDULE_ERROR_MESSAGES[code] ?? 'Could not propose that time. Try again.');
      if (code === 'slot_unavailable') setSelectedStart(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalOverlay
      onClose={handleClose}
      labelledBy={proposed ? 'reschedule-success-title' : 'reschedule-datetime-modal-title'}
    >
      <div
        className="relative w-full max-w-[480px] rounded-[28px] border border-dash-panel-border bg-dash-panel-bg p-8 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]"
        onClick={(event) => event.stopPropagation()}
      >
        {proposed ? (
          <div className="flex flex-col items-center gap-2 text-center">
            <h2 id="reschedule-success-title" className="font-outfit text-lg font-semibold text-auth-text">
              Reschedule Proposed
            </h2>
            <p className="font-outfit text-sm font-light text-dash-filter-label">
              We&apos;ve sent {session.other_party.name} your proposed new time —{' '}
              {proposed.proposed_alternative_at
                ? new Date(proposed.proposed_alternative_at).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })
                : ''}
              . The session stays on its current time until they confirm.
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="mt-4 flex h-[44px] w-full items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <h2 id="reschedule-datetime-modal-title" className="font-outfit text-xl font-semibold text-auth-text">
              Reschedule Date &amp; Time
            </h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">
              Showing {session.other_party.name}&apos;s real open slots.
            </p>

            <div className="mt-5">
              <RescheduleSlotPicker
                lifterId={session.lifter_id}
                durationMinutes={session.duration_minutes ?? 60}
                excludeSessionId={session.id}
                selectedStart={selectedStart}
                onSelectStart={setSelectedStart}
              />
            </div>

            {error && <p className="mt-3 font-outfit text-sm text-dash-badge-red">{error}</p>}

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="dash-cancel-btn-gradient-border flex h-[44px] flex-1 items-center justify-center rounded-[10px] font-outfit text-[16px] text-dash-view-profile-text transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={!selectedStart || submitting}
                className="flex h-[44px] flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? 'Sending…' : 'Reschedule'}
              </button>
            </div>
          </>
        )}
      </div>
    </ModalOverlay>
  );
}
