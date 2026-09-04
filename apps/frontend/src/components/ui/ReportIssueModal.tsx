'use client';

import { useRef, useState } from 'react';
import { reportSessionIssue, REPORT_ISSUE_REASONS, type ReportIssueReason } from '@/lib/feedback';
import { DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES } from '@lyftrr/constants';

const REASON_LABEL: Record<ReportIssueReason, string> = {
  mentor_no_show: 'Mentor did not show up',
  technical_issues: 'Technical issues during session',
  session_quality: 'Session quality concerns',
  payment_billing: 'Payment or billing issue',
  other: 'Other',
};

const EVIDENCE_ACCEPT = 'image/jpeg,image/png,application/pdf';
const EVIDENCE_MAX_BYTES = DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES;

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
  const [evidence, setEvidence] = useState<File | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  function handleClose() {
    setReason('');
    setDescription('');
    setEvidence(null);
    setEvidenceError(null);
    setError(null);
    setSubmitted(false);
    onClose();
  }

  function handleEvidenceChange(file: File | null) {
    if (!file) {
      setEvidence(null);
      setEvidenceError(null);
      return;
    }
    if (!EVIDENCE_ACCEPT.split(',').includes(file.type)) {
      setEvidence(null);
      setEvidenceError('Please attach a JPG, PNG, or PDF file.');
      return;
    }
    if (file.size > EVIDENCE_MAX_BYTES) {
      setEvidence(null);
      setEvidenceError('That file is too large — max 5MB.');
      return;
    }
    setEvidence(file);
    setEvidenceError(null);
  }

  async function handleSubmit() {
    if (!reason || !description.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await reportSessionIssue(sessionId, { reason, description: description.trim(), evidence });
      setSubmitted(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'report_failed';
      setError(
        message === 'dispute_not_allowed_outside_escrow'
          ? 'The window to report an issue on this session has closed.'
          : message === 'unsupported_evidence_type'
            ? 'That file type is not supported — please attach a JPG, PNG, or PDF.'
            : message === 'evidence_storage_not_configured'
              ? 'Evidence upload is temporarily unavailable — please submit without it.'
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
              Raise Dispute
            </h2>
            <p className="mt-1 font-outfit text-sm text-dash-text-quiet">
              Let us know what went wrong. We will look into it.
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
              Description
            </label>
            <textarea
              id="report-issue-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Please describe the issue in detail"
              rows={4}
              className="w-full resize-none rounded-[12px] bg-auth-input px-4 py-3 font-outfit text-[15px] text-auth-placeholder outline-none placeholder:text-auth-placeholder"
            />

            <label htmlFor="report-issue-evidence" className="mb-2 mt-5 block font-outfit text-[13px] font-semibold text-dash-label-text">
              Evidence (optional)
            </label>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-16 w-full flex-col items-center justify-center gap-1 rounded-[12px] bg-auth-input px-4 text-center transition-opacity hover:opacity-90"
            >
              {evidence ? (
                <span className="max-w-full truncate font-outfit text-[15px] text-dash-label-text">{evidence.name}</span>
              ) : (
                <span className="flex items-center gap-2 font-outfit text-[14px] text-auth-placeholder">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/raise-concern-link-icon.png" alt="" className="h-4 w-4 object-contain" aria-hidden />
                  Upload screenshots or document (JPG, PNG, PDF)
                </span>
              )}
            </button>
            <input
              ref={fileInputRef}
              id="report-issue-evidence"
              type="file"
              accept={EVIDENCE_ACCEPT}
              className="hidden"
              onChange={(e) => handleEvidenceChange(e.target.files?.[0] ?? null)}
            />
            {evidenceError && <p className="mt-2 font-outfit text-xs text-dash-badge-red">{evidenceError}</p>}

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
                disabled={submitting || !reason || !description.trim()}
                className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Submitting…' : 'Submit'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
