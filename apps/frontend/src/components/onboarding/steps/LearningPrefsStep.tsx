'use client';

import { useForm } from 'react-hook-form';
import type { RiserStepData } from '@lyftrr/types';

interface LearningPrefsStepProps {
  onComplete: (data: Partial<RiserStepData>) => void;
  onBack: () => void;
  defaultValues?: Partial<RiserStepData>;
}

const SESSION_STYLES: { value: 'structured' | 'conversational' | 'hands_on'; label: string; description: string }[] = [
  { value: 'structured', label: 'Structured', description: 'Agenda-driven sessions with clear goals' },
  { value: 'conversational', label: 'Conversational', description: 'Open discussion and organic exploration' },
  { value: 'hands_on', label: 'Hands-on', description: 'Live code reviews, mock interviews, walkthroughs' },
];

const FREQUENCY_OPTIONS: { value: string; label: string }[] = [
  { value: 'once_a_week', label: 'Once a week' },
  { value: 'twice_a_week', label: 'Twice a week' },
  { value: 'once_a_fortnight', label: 'Once a fortnight' },
  { value: 'once_a_month', label: 'Once a month' },
];

export function LearningPrefsStep({ onComplete, onBack, defaultValues }: LearningPrefsStepProps) {
  const { register, handleSubmit } = useForm({
    defaultValues: {
      session_style: defaultValues?.session_style ?? '',
      frequency: defaultValues?.frequency ?? '',
    },
  });

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">How do you prefer to learn?</h1>
      <form onSubmit={handleSubmit((data) => onComplete(data as unknown as Partial<RiserStepData>))} className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-3">
          <legend className="text-sm font-medium text-text-primary mb-1">Session Style</legend>
          {SESSION_STYLES.map(({ value, label, description }) => (
            <label
              key={value}
              className="flex items-start gap-3 p-4 rounded-card bg-card cursor-pointer hover:bg-elevated"
            >
              <input
                type="radio"
                value={value}
                {...register('session_style')}
                className="mt-1 accent-accent-cyan"
              />
              <div>
                <p className="font-semibold text-text-primary">{label}</p>
                <p className="text-sm text-text-secondary">{description}</p>
              </div>
            </label>
          ))}
        </fieldset>

        <div className="flex flex-col gap-2">
          <label htmlFor="frequency" className="text-sm font-medium text-text-primary">
            How often would you like to meet?
          </label>
          <select id="frequency" {...register('frequency')} className="input">
            <option value="">Select frequency…</option>
            {FREQUENCY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div className="flex gap-3 mt-2">
          <button type="button" onClick={onBack} className="btn-secondary flex-1">
            Back
          </button>
          <button type="submit" className="btn-primary flex-1">
            Continue
          </button>
        </div>
      </form>
    </div>
  );
}
