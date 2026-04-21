'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { SKILLS } from '@lyftrr/constants';
import type { LifterStepData } from '@lyftrr/types';

interface ExpertiseStepProps {
  onComplete: (data: Partial<LifterStepData>) => void;
  onBack: () => void;
  defaultValues?: Partial<LifterStepData>;
}

const MAX_EXPERTISE = 5;

export function ExpertiseStep({ onComplete, onBack, defaultValues }: ExpertiseStepProps) {
  const [selectedAreas, setSelectedAreas] = useState<string[]>(defaultValues?.expertise_areas ?? []);
  const { handleSubmit } = useForm();

  function toggleArea(key: string) {
    setSelectedAreas((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= MAX_EXPERTISE) return prev;
      return [...prev, key];
    });
  }

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-text-primary">Your expertise areas</h1>
        <span className="text-sm text-text-secondary font-medium">
          {selectedAreas.length}/{MAX_EXPERTISE} selected
        </span>
      </div>
      <p className="text-sm text-text-secondary">
        Select up to {MAX_EXPERTISE} areas where you can guide others.
      </p>
      <form
        onSubmit={handleSubmit(() => onComplete({ expertise_areas: selectedAreas }))}
        className="flex flex-col gap-5"
      >
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text-primary">Expertise Areas</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(SKILLS).map(([key, meta]) => {
              const isSelected = selectedAreas.includes(key);
              const isDisabled = !isSelected && selectedAreas.length >= MAX_EXPERTISE;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => toggleArea(key)}
                  className={`px-3 py-1 rounded-full text-sm border transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-accent-cyan text-black border-accent-cyan'
                      : 'bg-card border-elevated text-text-secondary hover:border-accent-cyan'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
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
