'use client';

import { useState } from 'react';
import { reportPost, type ReportReason } from '@/lib/feed-api';

const REPORT_REASONS: { key: ReportReason; label: string }[] = [
  { key: 'spam', label: 'Spam' },
  { key: 'harassment', label: 'Harassment or hate speech' },
  { key: 'misinformation', label: 'Misinformation' },
  { key: 'inappropriate', label: 'Inappropriate or adult content' },
  { key: 'off_topic', label: 'Off-topic or irrelevant' },
  { key: 'other', label: 'Other' },
];

export function ReportModal({
  open,
  postId,
  onClose,
  onSuccess,
}: {
  open: boolean;
  postId: string;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      await reportPost(postId, reason, details);
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to submit report';
      setError(msg === 'already_reported' ? 'You have already reported this item.' : msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[500px] rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-divider pb-4 mb-4">
          <h2 id="report-modal-title" className="font-outfit text-xl font-semibold text-white">
            Report Content
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-elevated text-text-secondary hover:text-white"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 font-outfit">
          <p className="text-sm text-text-secondary">
            Help us keep the community healthy. Why are you reporting this post?
          </p>

          <div className="flex flex-col gap-2">
            {REPORT_REASONS.map((r) => (
              <label
                key={r.key}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-colors ${
                  reason === r.key
                    ? 'border-accent-cyan bg-accent-cyan/10 text-white'
                    : 'border-dash-panel-border bg-dash-card-bg text-text-secondary hover:text-white'
                }`}
              >
                <input
                  type="radio"
                  name="reason"
                  value={r.key}
                  checked={reason === r.key}
                  onChange={() => setReason(r.key)}
                  className="accent-accent-cyan"
                />
                <span>{r.label}</span>
              </label>
            ))}
          </div>

          <div>
            <label htmlFor="report-details" className="block text-xs font-medium text-text-secondary mb-1">
              Additional Details (optional, max 500 chars)
            </label>
            <textarea
              id="report-details"
              value={details}
              onChange={(e) => setDetails(e.target.value.slice(0, 500))}
              placeholder="Provide more context..."
              className="w-full resize-none rounded-lg border border-dash-panel-border bg-auth-input p-3 text-sm text-white outline-none focus:border-accent-cyan"
              rows={3}
            />
          </div>

          {error && <p className="text-xs text-accent-red">{error}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-lg px-4 py-2 text-sm text-text-secondary hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-accent-cyan px-4 py-2 text-sm font-medium text-base hover:opacity-90 disabled:opacity-50"
            >
              {loading ? 'Submitting…' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
