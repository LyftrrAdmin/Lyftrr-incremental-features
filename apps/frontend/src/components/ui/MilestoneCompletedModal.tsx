'use client';

import { useEffect } from 'react';

const CONFETTI_COLORS = ['bg-accent-gold', 'bg-accent-cyan', 'bg-accent-purple', 'bg-accent-green'];

export function MilestoneCompletedModal({
  open,
  onClose,
  progressDeltaPct = null,
  valueUnlockedLabel = null,
  milestoneName = null,
}: {
  open: boolean;
  onClose: () => void;
  /** When API provides a real delta, show it; otherwise Figma default +5%. */
  progressDeltaPct?: number | null;
  /** Optional career-value label; Figma default shows +150 XP when absent. */
  valueUnlockedLabel?: string | null;
  /** Used only to build the LinkedIn share text — not shown in the card. */
  milestoneName?: string | null;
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

  const shareOnLinkedIn = () => {
    const valueClause = valueUnlockedLabel?.trim()
      ? ` and unlocked ${valueUnlockedLabel} in career value`
      : '';
    const text = `I just completed "${milestoneName ?? 'a milestone'}" on Lyftrr${valueClause}. We Lift. You Rise. 🚀\n\nhttps://lyftrr.ai`;
    window.open(
      `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="milestone-completed-title"
      onClick={onClose}
    >
      <style>{`
        @keyframes lyftrr-confetti { 0% { transform: translateY(-12px) rotate(0); opacity: 1 } 100% { transform: translateY(88px) rotate(540deg); opacity: 0 } }
        @media (prefers-reduced-motion: reduce) {
          .lyftrr-confetti-piece { animation: none !important; opacity: 0 }
        }
      `}</style>
      <div
        className="relative box-border flex min-h-[345px] w-full max-w-[438px] flex-col items-center justify-center overflow-hidden rounded-[30px] border-[0.5px] border-solid border-dash-panel-border bg-dash-panel-bg px-8 pb-8 pt-20 shadow-[0px_0px_15px_0px_var(--color-dash-shadow-soft)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-16 overflow-hidden" aria-hidden>
          {Array.from({ length: 16 }).map((_, i) => (
            <span
              key={i}
              className={`lyftrr-confetti-piece absolute top-0 h-2 w-2 rounded-[1px] ${CONFETTI_COLORS[i % CONFETTI_COLORS.length]}`}
              style={{
                left: `${(i * 6.5 + 4) % 96}%`,
                animation: `lyftrr-confetti ${1.1 + (i % 5) * 0.18}s ${(i % 7) * 0.09}s ease-in forwards`,
              }}
            />
          ))}
        </div>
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

        <button
          type="button"
          onClick={shareOnLinkedIn}
          style={{ backgroundColor: '#0A66C2' }}
          className="mt-5 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
        >
          Share on LinkedIn
        </button>
      </div>
    </div>
  );
}
