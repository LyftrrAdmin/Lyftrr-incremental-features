'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { LifterStepData } from '@lyftrr/types';
import { LIFTER_KEY_ACHIEVEMENTS_MAX_LENGTH } from '@lyftrr/constants';

interface AccomplishmentsStepProps {
  onComplete: (data: Partial<LifterStepData>) => void;
  onBack: () => void;
  defaultValues?: Partial<LifterStepData>;
}

const ACCOMPLISHMENT_TAG_SUGGESTIONS = [
  'Led a team', 'Shipped a product', 'Raised funding', 'Published research',
  'Open source contributor', 'Speaker at conference', 'Built from 0 to 1', 'Scaled a team',
];

export function AccomplishmentsStep({ onComplete, onBack, defaultValues }: AccomplishmentsStepProps) {
  const [charCount, setCharCount] = useState(0);
  const [selectedTags, setSelectedTags] = useState<string[]>(defaultValues?.accomplishment_tags ?? []);
  const [certInput, setCertInput] = useState('');
  const [certifications, setCertifications] = useState<string[]>(defaultValues?.certifications?.map(c => c.name) ?? []);

  const { register, handleSubmit } = useForm({
    defaultValues: {
      key_achievements: defaultValues?.key_achievements ?? '',
    },
  });

  function toggleTag(tag: string) {
    setSelectedTags((prev) => prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]);
  }

  function addCert() {
    if (certInput.trim()) {
      setCertifications((prev) => [...prev, certInput.trim()]);
      setCertInput('');
    }
  }

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">Your accomplishments</h1>
      <form
        onSubmit={handleSubmit((data) =>
          onComplete({ ...data, accomplishment_tags: selectedTags, certifications: certifications.map(name => ({ name })) })
        )}
        className="flex flex-col gap-5"
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="key_achievements" className="text-sm font-medium text-text-primary">
            Key Achievements <span className="text-xs text-text-secondary">(optional, max {LIFTER_KEY_ACHIEVEMENTS_MAX_LENGTH} chars)</span>
          </label>
          <textarea
            id="key_achievements"
            rows={4}
            maxLength={LIFTER_KEY_ACHIEVEMENTS_MAX_LENGTH}
            placeholder="Describe your proudest professional achievements…"
            {...register('key_achievements', {
              onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setCharCount(e.target.value.length),
            })}
            className="input resize-none"
          />
          <p className="text-xs text-text-secondary text-right">{charCount}/{LIFTER_KEY_ACHIEVEMENTS_MAX_LENGTH}</p>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text-primary">Accomplishment Tags</p>
          <div className="flex flex-wrap gap-2">
            {ACCOMPLISHMENT_TAG_SUGGESTIONS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                className={`px-3 py-1 rounded-lg text-sm border transition-colors ${
                  selectedTags.includes(tag)
                    ? 'bg-accent-cyan text-black border-accent-cyan'
                    : 'bg-card border-elevated text-text-secondary hover:border-accent-cyan'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text-primary">Certifications</p>
          {certifications.map((cert, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-sm text-text-primary bg-card px-3 py-1 rounded-md">{cert}</span>
              <button
                type="button"
                onClick={() => setCertifications((prev) => prev.filter((_, idx) => idx !== i))}
                className="text-xs text-text-secondary hover:text-red-400"
              >
                ×
              </button>
            </div>
          ))}
          <div className="flex gap-2">
            <input
              type="text"
              value={certInput}
              onChange={(e) => setCertInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCert())}
              placeholder="Add certification…"
              className="input flex-1"
            />
            <button type="button" onClick={addCert} className="btn-secondary px-3">
              Add
            </button>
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
