'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { SKILLS } from '@lyftrr/constants';
import type { RiserStepData } from '@lyftrr/types';

interface SkillsIndustryStepProps {
  onComplete: (data: Partial<RiserStepData>) => void;
  onBack: () => void;
  defaultValues?: Partial<RiserStepData>;
}

const INDUSTRIES = [
  'Technology', 'Finance', 'Healthcare', 'Education', 'E-Commerce',
  'Consulting', 'Media & Entertainment', 'Real Estate', 'Manufacturing',
  'Logistics', 'Energy', 'Government', 'Non-Profit', 'Legal',
  'Retail', 'Travel & Hospitality', 'Agriculture', 'Automotive',
  'Telecommunications', 'Other',
];

const PROFESSIONAL_FUNCTIONS = [
  'Engineering', 'Product', 'Design', 'Data & Analytics',
  'Marketing', 'Sales', 'Operations', 'Finance',
  'People & HR', 'Legal', 'Customer Success', 'Research',
  'General Management', 'Other',
];

export function SkillsIndustryStep({ onComplete, onBack, defaultValues }: SkillsIndustryStepProps) {
  const [selectedSkills, setSelectedSkills] = useState<string[]>(defaultValues?.current_skills ?? []);
  const { register, handleSubmit } = useForm({
    defaultValues: {
      industry: defaultValues?.industry ?? '',
      professional_function: defaultValues?.professional_function ?? '',
    },
  });

  function toggleSkill(key: string) {
    setSelectedSkills((prev) =>
      prev.includes(key) ? prev.filter((s) => s !== key) : [...prev, key]
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">Your skills & background</h1>
      <form
        onSubmit={handleSubmit((data) =>
          onComplete({ ...data, current_skills: selectedSkills })
        )}
        className="flex flex-col gap-5"
      >
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text-primary">Current Skills</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(SKILLS).map(([key, meta]) => (
              <button
                key={key}
                type="button"
                onClick={() => toggleSkill(key)}
                className={`px-3 py-1 rounded-full text-sm border transition-colors ${
                  selectedSkills.includes(key)
                    ? 'bg-accent-cyan text-black border-accent-cyan'
                    : 'bg-card border-elevated text-text-secondary hover:border-accent-cyan'
                }`}
              >
                {meta.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="industry" className="text-sm font-medium text-text-primary">
            Industry
          </label>
          <select id="industry" {...register('industry')} className="input">
            <option value="">Select your industry…</option>
            {INDUSTRIES.map((ind) => (
              <option key={ind} value={ind}>{ind}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="professional_function" className="text-sm font-medium text-text-primary">
            Professional Function
          </label>
          <select id="professional_function" {...register('professional_function')} className="input">
            <option value="">Select your function…</option>
            {PROFESSIONAL_FUNCTIONS.map((fn) => (
              <option key={fn} value={fn}>{fn}</option>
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
