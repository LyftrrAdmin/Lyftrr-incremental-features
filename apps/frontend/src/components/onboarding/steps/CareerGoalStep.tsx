'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { RiserStepData } from '@lyftrr/types';
import { RISER_CAREER_AMBITION_MAX_LENGTH } from '@lyftrr/constants';

interface CareerGoalStepProps {
  onComplete: (data: Partial<RiserStepData>) => void;
  onBack: () => void;
  defaultValues?: Partial<RiserStepData>;
}

interface CareerGoalForm {
  target_role?: string;
  target_timeline?: string;
  career_ambition?: string;
}

const TIMELINE_OPTIONS = [
  { value: '6_months', label: '6 months' },
  { value: '1_year', label: '1 year' },
  { value: '2_years', label: '2 years' },
  { value: '3_5_years', label: '3–5 years' },
  { value: '5_plus_years', label: '5+ years' },
];

export function CareerGoalStep({ onComplete, onBack, defaultValues }: CareerGoalStepProps) {
  const { register, handleSubmit } = useForm<CareerGoalForm>({
    defaultValues: {
      target_role: defaultValues?.target_role ?? '',
      target_timeline: defaultValues?.target_timeline ?? '',
      career_ambition: defaultValues?.career_ambition ?? '',
    },
  });

  const [ambitionLen, setAmbitionLen] = useState(0);

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">What are your career goals?</h1>
      <form onSubmit={handleSubmit((data) => onComplete(data))} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="target_role" className="text-sm font-medium text-text-primary">
            Target Role
          </label>
          <input
            id="target_role"
            type="text"
            placeholder="e.g. Staff Engineer, Product Manager"
            {...register('target_role')}
            className="input"
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="target_timeline" className="text-sm font-medium text-text-primary">
            Target Timeline
          </label>
          <select id="target_timeline" {...register('target_timeline')} className="input">
            <option value="">Select timeline…</option>
            {TIMELINE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="career_ambition" className="text-sm font-medium text-text-primary">
            Career Ambition <span className="text-xs text-text-secondary">(optional)</span>
          </label>
          <textarea
            id="career_ambition"
            rows={3}
            maxLength={RISER_CAREER_AMBITION_MAX_LENGTH}
            placeholder="e.g. Lead a product team at a Series B startup"
            {...register('career_ambition', {
              onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setAmbitionLen(e.target.value.length),
            })}
            className="input resize-none"
          />
          <p className="text-xs text-text-secondary text-right">{ambitionLen}/{RISER_CAREER_AMBITION_MAX_LENGTH}</p>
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
