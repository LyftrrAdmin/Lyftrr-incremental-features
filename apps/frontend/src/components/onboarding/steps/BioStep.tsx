'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { LifterStepData } from '@lyftrr/types';

interface BioStepProps {
  onComplete: (data: Partial<LifterStepData>) => void;
  onBack: () => void;
  defaultValues?: Partial<LifterStepData>;
}

function getQuality(len: number): string {
  if (len < 100) return 'Too short';
  if (len < 200) return 'Getting there';
  if (len < 350) return 'Good';
  return 'Great';
}

const MIN_BIO = 100;
const MAX_BIO = 500;

export function BioStep({ onComplete, onBack, defaultValues }: BioStepProps) {
  const [charCount, setCharCount] = useState(defaultValues?.bio?.length ?? 0);
  const { register, handleSubmit, formState: { errors } } = useForm({
    defaultValues: { bio: defaultValues?.bio ?? '' },
    mode: 'onChange',
  });

  const quality = getQuality(charCount);
  const qualityColor =
    charCount < MIN_BIO ? 'text-red-400' :
    charCount < 200 ? 'text-yellow-400' :
    charCount < 350 ? 'text-green-400' :
    'text-accent-cyan';

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">Write your bio</h1>
      <p className="text-sm text-text-secondary">
        Help Risers understand who you are and how you can help them grow.
      </p>
      <form onSubmit={handleSubmit((data) => onComplete(data))} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label htmlFor="bio" className="text-sm font-medium text-text-primary">Bio</label>
            <span className={`text-xs font-medium ${qualityColor}`}>{quality}</span>
          </div>
          <textarea
            id="bio"
            rows={6}
            maxLength={MAX_BIO}
            placeholder="Tell Risers about your background, what you're passionate about, and how you like to mentor…"
            {...register('bio', {
              required: 'Bio is required',
              minLength: { value: MIN_BIO, message: `Bio must be at least ${MIN_BIO} characters` },
              onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setCharCount(e.target.value.length),
            })}
            className="input resize-none"
          />
          <p className="text-xs text-text-secondary text-right">{charCount} / {MAX_BIO}</p>
        </div>

        <div className="flex gap-3 mt-2">
          <button type="button" onClick={onBack} className="btn-secondary flex-1">
            Back
          </button>
          <button
            type="submit"
            disabled={charCount < MIN_BIO}
            className="btn-primary flex-1 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      </form>
    </div>
  );
}
