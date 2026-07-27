'use client';

import { useState } from 'react';
import { reportSessionIssue, REPORT_ISSUE_REASONS, type ReportIssueReason } from '@/lib/feedback';

const REASON_LABEL: Record<ReportIssueReason, string> = {
  mentor_no_show: 'Mentor did not show up',
  technical_issues: 'Technical issues during session',
  session_quality: 'Session quality concerns',
  payment_billing: 'Payment or billing issue',
  other: 'Other',
};

export function ReportIssueModal({
  open,
  onClose,
  sessionId,
}: {
  open: boolean;
  onClose: () => void;
  sessionId: string;
}) {
  const [reason, setReason] = useState<ReportIssueReason | ''>('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (!open) return null;

  function handleClose() {
    setReason('');
    setDescription('');
    setError(null);
    setSubmitted(false);
    onClose();
  }

  async function handleSubmit() {
    if (!reason) return;
    setSubmitting(true);
    setError(null);
    try {
      await reportSessionIssue(sessionId, { reason, description: description.trim() || undefined });
      setSubmitted(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'report_failed';
      setError(
        message === 'dispute_not_allowed_outside_escrow'
          ? 'The window to report an issue on this session has closed.'
          : 'Could not submit your report — please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-issue-modal-title"
      onClick={handleClose}
    >
      <div
        className="relative w-full max-w-[480px] rounded-[28px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
        onClick={(event) => event.stopPropagation()}
      >
        {submitted ? (
          <div className="flex flex-col items-center gap-2 text-center">
            <h2 id="report-issue-modal-title" className="font-outfit text-lg font-semibold text-auth-text">
              Report submitted
            </h2>
            <p className="font-outfit text-sm font-light text-dash-filter-label">
              Our team will review it and get back to you.
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="mt-4 flex h-11 items-center justify-center rounded-[10px] bg-auth-btn px-6 font-outfit text-sm text-white transition-opacity hover:opacity-90"
            >
              Close
            </button>
          </div>
        ) : (
          <>
            <h2 id="report-issue-modal-title" className="font-outfit text-xl font-semibold text-auth-text">
              Report an Issue
            </h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">
              Had issues with the session? Let us know so we can help.
            </p>

            <label htmlFor="report-issue-reason" className="mb-2 mt-6 block font-outfit text-[13px] font-semibold text-dash-label-text">
              Issue Type
            </label>
            <select
              id="report-issue-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value as ReportIssueReason)}
              className="h-[48px] w-full rounded-[12px] bg-auth-input px-4 font-outfit text-[15px] text-auth-placeholder outline-none"
            >
              <option value="" disabled>
                Select
              </option>
              {REPORT_ISSUE_REASONS.map((value) => (
                <option key={value} value={value}>
                  {REASON_LABEL[value]}
                </option>
              ))}
            </select>

            <label htmlFor="report-issue-description" className="mb-2 mt-5 block font-outfit text-[13px] font-semibold text-dash-label-text">
              Description (optional)
            </label>
            <textarea
              id="report-issue-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tell us what happened"
              rows={4}
              className="w-full resize-none rounded-[12px] bg-auth-input px-4 py-3 font-outfit text-[15px] text-auth-placeholder outline-none placeholder:text-auth-placeholder"
            />

            {error && <p className="mt-3 font-outfit text-sm text-dash-badge-red">{error}</p>}

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="dash-cancel-btn-gradient-border flex h-11 flex-1 items-center justify-center rounded-[10px] font-outfit text-sm text-dash-view-profile-text transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={submitting || !reason}
                className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Submitting…' : 'Submit Report'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
