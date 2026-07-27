'use client';

import { useState } from 'react';
import type { SessionDetail } from '@/lib/sessions';

const RESCHEDULE_TIME_SLOTS = ['10:00 AM', '2:00 PM', '4:00 PM', '6:00 PM'] as const;
type RescheduleTimeSlot = (typeof RESCHEDULE_TIME_SLOTS)[number];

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
 * ⚠️ Display-only, per DRIFT-020: the real `POST /:id/reschedule` endpoint is
 * lifter-initiated ("Lifter proposes a new time"), not a Riser self-service action —
 * wiring this button to that endpoint as-is would misrepresent what it does. This
 * modal fakes a success screen client-side, same as before this file existed; it does
 * not call any API. Needs a product decision before it can do more than that.
 */
export function RescheduleDateTimeModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [selectedTime, setSelectedTime] = useState<RescheduleTimeSlot>('2:00 PM');
  const [showSuccess, setShowSuccess] = useState(false);

  if (!open) return null;

  const handleClose = () => {
    setShowSuccess(false);
    onClose();
  };

  return (
    <ModalOverlay
      onClose={handleClose}
      labelledBy={showSuccess ? 'reschedule-success-title' : 'reschedule-datetime-modal-title'}
    >
      <div
        className="relative w-full max-w-[438px] rounded-[28px] border border-dash-panel-border bg-dash-panel-bg p-8 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]"
        onClick={(event) => event.stopPropagation()}
      >
        {showSuccess ? (
          <div className="flex flex-col items-center gap-2 text-center">
            <h2 id="reschedule-success-title" className="font-outfit text-lg font-semibold text-auth-text">
              Session Rescheduled
            </h2>
            <p className="font-outfit text-sm font-light text-dash-filter-label">
              Session has been rescheduled. The updated time is {selectedTime}.
            </p>
          </div>
        ) : (
          <>
            <h2 id="reschedule-datetime-modal-title" className="font-outfit text-xl font-semibold text-auth-text">
              Reschedule Date &amp; Time
            </h2>

            <div className="mt-6">
              <p className="mb-2 font-outfit text-[13px] font-semibold text-dash-label-text">Date</p>
              <button
                type="button"
                className="flex h-[50px] w-full items-center justify-between rounded-[12px] bg-auth-input px-4 font-outfit text-[16px] text-dash-view-profile-text"
              >
                12/02/26
                <svg viewBox="0 0 16 16" fill="none" aria-hidden className="h-4 w-4 text-dash-filter-label">
                  <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>

            <div className="mt-5">
              <p className="mb-2 font-outfit text-[13px] font-semibold text-dash-label-text">Time</p>
              <div className="flex flex-wrap gap-3">
                {RESCHEDULE_TIME_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSelectedTime(slot)}
                    className={`flex h-8 w-[94px] items-center justify-center rounded-[8px] bg-dash-insight-tag-bg transition-colors ${
                      selectedTime === slot ? 'border-[0.5px] border-brand-cyan' : 'border-0 hover:opacity-90'
                    }`}
                  >
                    <span className="brand-gradient-text font-outfit text-sm">{slot}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleClose}
                className="dash-cancel-btn-gradient-border flex h-[44px] flex-1 items-center justify-center rounded-[10px] font-outfit text-[16px] text-dash-view-profile-text transition-opacity hover:opacity-90"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setShowSuccess(true)}
                className="flex h-[44px] flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
              >
                Reschedule
              </button>
            </div>
          </>
        )}
      </div>
    </ModalOverlay>
  );
}
