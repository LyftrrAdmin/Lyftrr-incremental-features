'use client';

import { useEffect } from 'react';

export function MilestoneCompletedModal({
  open,
  onClose,
  progressDeltaPct = null,
  valueUnlockedLabel = null,
}: {
  open: boolean;
  onClose: () => void;
  /** When API provides a real delta, show it; otherwise Figma default +5%. */
  progressDeltaPct?: number | null;
  /** Optional career-value label; Figma default shows +150 XP when absent. */
  valueUnlockedLabel?: string | null;
}) {
  useEffect(() => {
    if (!open) return;
    window.scrollTo(0, 0);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!open) return null;

  const leftLabel = valueUnlockedLabel?.trim() ? valueUnlockedLabel : '+ 150 XP';
  const rightLabel =
    progressDeltaPct != null && progressDeltaPct > 0
      ? `+ ${progressDeltaPct}% Progress`
      : '+ 5% Progress';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="milestone-completed-title"
      onClick={onClose}
    >
      <div
        className="box-border flex h-[345px] w-full max-w-[438px] flex-col items-center justify-center rounded-[30px] border-[0.5px] border-solid border-dash-panel-border bg-dash-panel-bg px-8 pt-20 shadow-[0px_0px_15px_0px_var(--color-dash-shadow-soft)]"
        onClick={(event) => event.stopPropagation()}
      >
        <h2
          id="milestone-completed-title"
          className="flex h-6 w-[301px] max-w-full items-center justify-center text-center font-outfit text-[18px] font-semibold leading-6 tracking-normal text-dash-text-heading"
        >
          Milestone Completed&nbsp;&nbsp;🎉
        </h2>
        <p className="mt-3 flex h-6 w-[362px] max-w-full items-center justify-center text-center font-outfit text-[14px] font-light leading-6 tracking-normal text-dash-filter-label">
          Great Job! You have earned
        </p>
        <div className="mt-8 flex h-[50px] w-full max-w-[394px] items-center justify-between gap-4 rounded-[15px] bg-dash-info-box-bg px-6">
          <p className="flex h-6 w-[77px] min-w-0 items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-brand-green">
            {leftLabel}
          </p>
          <span
            className="h-[31px] w-0 shrink-0 border-l-[0.5px] border-solid border-brand-green"
            aria-hidden
          />
          <p className="flex h-6 w-[132px] min-w-0 items-center font-outfit text-[18px] font-normal leading-5 tracking-normal text-brand-green">
            {rightLabel}
          </p>
        </div>
      </div>
    </div>
  );
}
