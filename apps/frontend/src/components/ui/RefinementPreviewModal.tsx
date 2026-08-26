'use client';

import { useEffect } from 'react';
import type { RefinementPreviewSummary } from '@/lib/rise-api';

/**
 * Shows exactly what an in-progress refine's AI call produced before the
 * Riser commits it — the AI call already happened server-side (see
 * createTrajectoryRefinementPreview); this only ever displays that stored
 * result and never re-triggers generation, so what's shown here is
 * byte-for-byte what "Confirm & Save" persists.
 */
export function RefinementPreviewModal({
  open,
  onClose,
  summary,
  onConfirm,
  confirming,
  error,
}: {
  open: boolean;
  onClose: () => void;
  summary: RefinementPreviewSummary | null;
  onConfirm: () => void;
  confirming: boolean;
  error: string | null;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirming) onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose, confirming]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="refinement-preview-title"
      className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/70 px-4 py-10"
      onClick={() => !confirming && onClose()}
    >
      <div
        className="relative w-full max-w-[550px] rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_20px_0px_rgba(0,0,0,0.25)] sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="refinement-preview-title" className="font-outfit text-[22px] font-semibold text-auth-text">
          Review your changes
        </h2>
        <p className="mt-2 font-outfit text-sm text-dash-insight-body">
          Here&apos;s what your updated roadmap will look like — nothing is saved yet.
        </p>

        {error && !summary ? (
          <p className="mt-8 py-8 text-center font-outfit text-sm text-dash-badge-red">
            {error}
          </p>
        ) : !summary ? (
          <p className="mt-8 py-8 text-center font-outfit text-sm text-dash-text-faint">
            Generating your preview…
          </p>
        ) : (
          <>
            <div className="mt-6 flex flex-col gap-2">
              {summary.stages.map((stage) => (
                <div
                  key={stage.name}
                  className="flex items-center justify-between gap-3 rounded-[12px] border border-dash-card-border bg-dash-commitment-tile-bg px-4 py-3"
                >
                  <span className="flex items-center gap-2 font-outfit text-sm text-auth-text">
                    {stage.name}
                    {stage.isNew && (
                      <span className="rounded-[6px] bg-brand-green/10 px-2 py-0.5 font-outfit text-[11px] font-medium text-brand-green">
                        New
                      </span>
                    )}
                  </span>
                  <span className="whitespace-nowrap font-outfit text-xs text-dash-text-quiet">
                    {stage.milestoneCount} milestone{stage.milestoneCount === 1 ? '' : 's'}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-6">
              <p className="font-outfit text-sm font-medium text-dash-label-text">What&apos;s changing</p>
              {summary.changes.length > 0 ? (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {summary.changes.map((change, i) => (
                    <li key={i} className="font-outfit text-sm text-dash-text-body-muted">
                      • {change}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 font-outfit text-sm text-dash-text-body-muted">No substantial changes.</p>
              )}
            </div>
          </>
        )}

        {error && summary && (
          <p className="mt-4 font-outfit text-sm text-dash-badge-red">{error}</p>
        )}

        <div className="mt-8 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={confirming}
            className="flex h-[50px] flex-1 items-center justify-center rounded-[10px] border border-dash-card-border font-outfit text-[16px] font-medium text-dash-text-body-muted transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Keep Editing
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!summary || confirming}
            className="flex h-[50px] flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] font-medium text-white transition-colors hover:bg-white hover:text-dash-tab-active-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            {confirming ? 'Saving…' : 'Confirm & Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
