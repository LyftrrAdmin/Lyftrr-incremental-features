'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { EXPERIENCE_BANDS, type LifterStepData } from '@lyftrr/types';

interface ExperienceLinkedInStepProps {
  onComplete: (data: Partial<LifterStepData>) => void;
  onBack: () => void;
  defaultValues?: Partial<LifterStepData>;
}

const schema = z.object({
  years_experience: z.enum(EXPERIENCE_BANDS, { error: 'Select your experience' }),
  linkedin_url: z
    .string()
    .optional()
    .refine(
      (v) => !v || /^https?:\/\/(www\.)?linkedin\.com\/in\//.test(v),
      'Must be a valid linkedin.com/in/ URL'
    ),
});

type FormData = z.infer<typeof schema>;

export function ExperienceLinkedInStep({ onComplete, onBack, defaultValues }: ExperienceLinkedInStepProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      years_experience: defaultValues?.years_experience ?? EXPERIENCE_BANDS[0],
      linkedin_url: defaultValues?.linkedin_url ?? '',
    },
  });

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">Experience & LinkedIn</h1>
      <form onSubmit={handleSubmit((data) => onComplete(data))} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="years_experience" className="text-sm font-medium text-text-primary">
            Years of Experience
          </label>
          <select
            id="years_experience"
            {...register('years_experience')}
            className="input"
          >
            {EXPERIENCE_BANDS.map((band) => (
              <option key={band} value={band}>
                {band} yrs
              </option>
            ))}
          </select>
          {errors.years_experience && (
            <p className="text-xs text-red-400">{errors.years_experience.message}</p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="linkedin_url" className="text-sm font-medium text-text-primary">
            LinkedIn Profile URL
          </label>
          <input
            id="linkedin_url"
            type="url"
            placeholder="https://linkedin.com/in/yourname"
            {...register('linkedin_url')}
            className="input"
          />
          {errors.linkedin_url && (
            <p className="text-xs text-red-400">{errors.linkedin_url.message}</p>
          )}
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
