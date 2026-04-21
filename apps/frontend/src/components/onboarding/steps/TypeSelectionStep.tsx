'use client';

import { useForm } from 'react-hook-form';
import type { OnboardingPath } from '@lyftrr/types';

interface TypeSelectionStepProps {
  onComplete: (data: { path: OnboardingPath }) => void;
}

interface TypeSelectionForm {
  path: OnboardingPath;
}

const OPTIONS: { value: OnboardingPath; label: string; description: string }[] = [
  { value: 'riser', label: 'I want to grow', description: 'Find a mentor to accelerate your career' },
  { value: 'lifter', label: 'I want to give back', description: 'Share your expertise as a mentor' },
  { value: 'both_riser_phase', label: 'Both', description: 'Grow your career and mentor others' },
];

export function TypeSelectionStep({ onComplete }: TypeSelectionStepProps) {
  const { register, handleSubmit, watch } = useForm<TypeSelectionForm>();
  const selected = watch('path');

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">How would you like to use Lyftrr?</h1>
      <form onSubmit={handleSubmit((data) => onComplete(data))} className="flex flex-col gap-4">
        <div className="flex flex-col gap-3">
          {OPTIONS.map(({ value, label, description }) => (
            <label
              key={value}
              className="flex items-start gap-3 p-4 rounded-card bg-card cursor-pointer hover:bg-elevated"
            >
              <input
                type="radio"
                value={value}
                aria-label={label}
                {...register('path', { required: true })}
                className="mt-1 accent-accent-cyan"
              />
              <div>
                <p className="font-semibold text-text-primary">{label}</p>
                <p className="text-sm text-text-secondary">{description}</p>
              </div>
            </label>
          ))}
        </div>
        <button
          type="submit"
          disabled={!selected}
          className="btn-primary disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Continue
        </button>
      </form>
    </div>
  );
}
