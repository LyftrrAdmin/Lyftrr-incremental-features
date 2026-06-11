'use client';

interface MilestoneCompleteOverlayProps {
  open: boolean;
  milestoneName: string;
  description: string;
  careerValueUnlocked: string;
  totalRoi: string;
  levelLabel: string;
  levelProgress: number;
  milestonesToNextLevel: number;
  onContinue: () => void;
}

export function MilestoneCompleteOverlay({
  open,
  milestoneName,
  description,
  careerValueUnlocked,
  totalRoi,
  levelLabel,
  levelProgress,
  milestonesToNextLevel,
  onContinue,
}: MilestoneCompleteOverlayProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="milestone-complete-title"
    >
      <div className="max-h-[90vh] min-h-[32rem] w-full max-w-lg overflow-y-auto rounded-card border-2 border-accent-gold bg-[#2D2D30] px-6 py-10 shadow-[-6px_0_18px_-4px_rgba(245,158,11,0.45),6px_0_18px_-4px_rgba(245,158,11,0.45),0_-6px_18px_-4px_rgba(245,158,11,0.45),0_6px_18px_-4px_rgba(245,158,11,0.45)]">
        <div
          className="mx-auto mb-5 flex w-fit min-w-[420px] items-center justify-center gap-12 rounded-lg bg-gradient-to-br from-accent-gold/30 to-accent-cyan/20 px-24 py-4"
          aria-hidden
        >
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-10 w-6 border border-white" aria-hidden />
          ))}
        </div>

        <p className="text-center text-xs font-bold uppercase tracking-widest text-accent-cyan">
          Milestone Complete!
        </p>
        <h2
          id="milestone-complete-title"
          className="mt-2 text-center font-display text-2xl font-bold text-text-primary"
        >
          {milestoneName}
        </h2>
        <p className="mt-3 text-center text-sm leading-relaxed text-text-secondary">{description}</p>

        <div className="mt-6 rounded-lg border border-accent-gold bg-[#232325] px-4 py-4 text-center">
          <p className="text-xs text-text-muted">Career Value Unlocked</p>
          <p className="mt-1 font-display text-2xl font-bold text-accent-gold">{careerValueUnlocked}</p>
          <p className="mt-1 text-xs text-text-muted">Total ROI: {totalRoi}</p>
        </div>

        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="text-text-secondary">Level Progress</span>
            <span className="font-medium text-accent-purple">
              {levelLabel} &rarr; {levelProgress}%
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-[10px] bg-[#3A3A3D]">
            <div
              className="h-full rounded-[10px] bg-accent-purple transition-all duration-500"
              style={{ width: `${levelProgress}%` }}
            />
          </div>
          <p className="mt-2 text-center text-xs text-text-muted">
            {milestonesToNextLevel} more milestone{milestonesToNextLevel !== 1 ? 's' : ''} to Level 3
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            className="rounded-lg bg-[#0A66C2] px-3 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            Share on LinkedIn
          </button>
          <button
            type="button"
            className="rounded-lg bg-accent-cyan px-3 py-2.5 text-sm font-semibold text-base transition-opacity hover:opacity-90"
          >
            Share in Community
          </button>
        </div>

        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={onContinue}
            className="rounded-lg border border-white/20 px-6 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:bg-white/5"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
