'use client';

import type { OnboardingPath } from '@lyftrr/types';

interface ProgressBarProps {
  step: number;
  path: OnboardingPath | undefined;
}

const TOTAL_STEPS: Record<OnboardingPath, number> = {
  riser: 6,
  lifter: 9,
  both_riser_phase: 6,
  both_lifter_phase: 9,
};

export function ProgressBar({ step, path }: ProgressBarProps) {
  if (step === 0 || !path) return null;

  const total = TOTAL_STEPS[path] ?? 6;
  const pct = Math.round((step / total) * 100);

  return (
    <div className="w-full flex flex-col gap-1" aria-label={`Step ${step} of ${total}`}>
      <p className="text-xs text-text-secondary">
        Step {step} of {total}
      </p>
      <div className="h-1.5 rounded-full bg-elevated overflow-hidden">
        <div
          className="h-full rounded-full bg-accent-cyan transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
