'use client';

import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { EXPERIENCE_BANDS, type RiserStepData, type ExperienceBand } from '@lyftrr/types';
import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

interface RoleCompanyStepProps {
  onComplete: (data: Partial<RiserStepData>) => void;
  onBack: () => void;
  defaultValues?: Partial<RiserStepData>;
}

interface RoleCompanyForm {
  current_role: string;
  current_company: string;
  years_experience?: ExperienceBand;
  resume_url?: string;
}

export function RoleCompanyStep({ onComplete, onBack, defaultValues }: RoleCompanyStepProps) {
  const { register, handleSubmit, setValue, watch } = useForm<RoleCompanyForm>({
    mode: 'onChange',
    defaultValues: {
      current_role: defaultValues?.current_role ?? '',
      current_company: defaultValues?.current_company ?? '',
    },
  });

  const fileRef = useRef<HTMLInputElement>(null);
  const fromResume = useRef<Set<string>>(new Set());

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('resume', file);

    try {
      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/parse-resume`, {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) throw new Error('parse_failed');
      const data = await res.json() as { role?: string; company?: string; skills?: string[] };
      if (data.role) { setValue('current_role', data.role, { shouldValidate: true }); fromResume.current.add('current_role'); }
      if (data.company) { setValue('current_company', data.company, { shouldValidate: true }); fromResume.current.add('current_company'); }
    } catch {
      // toast.error('Could not parse resume — please fill in manually');
    }
  }

  const currentRole = watch('current_role');
  const currentCompany = watch('current_company');
  const canContinue = !!currentRole?.trim() && !!currentCompany?.trim();

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">Tell us about your current role</h1>
      <form onSubmit={handleSubmit((data) => onComplete(data))} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="current_role" className="text-sm font-medium text-text-primary">
            Current Role <span className="text-red-500">*</span>
          </label>
          <input
            id="current_role"
            type="text"
            placeholder="e.g. Software Engineer"
            {...register('current_role', { required: true })}
            className="input"
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="current_company" className="text-sm font-medium text-text-primary">
            Current Company <span className="text-red-500">*</span>
          </label>
          <input
            id="current_company"
            type="text"
            placeholder="e.g. Acme Corp"
            {...register('current_company', { required: true })}
            className="input"
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="years_experience" className="text-sm font-medium text-text-primary">
            Years of Experience
          </label>
          <select
            id="years_experience"
            defaultValue=""
            {...register('years_experience')}
            className="input"
          >
            <option value="" disabled>Select experience</option>
            {EXPERIENCE_BANDS.map((band) => (
              <option key={band} value={band}>
                {band} yrs
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text-primary">Upload Resume (optional)</p>
          <label
            className="flex flex-col items-center gap-2 p-6 border-2 border-dashed border-elevated rounded-card cursor-pointer hover:border-accent-cyan"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files[0];
              if (file && fileRef.current) {
                const dt = new DataTransfer();
                dt.items.add(file);
                fileRef.current.files = dt.files;
                fileRef.current.dispatchEvent(new Event('change', { bubbles: true }));
              }
            }}
          >
            <span className="text-sm text-text-secondary">Drag & drop or click to upload</span>
            <span className="text-xs text-text-secondary">.pdf or .docx</span>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx"
              className="hidden"
              onChange={handleFileChange}
            />
          </label>
        </div>

        <div className="flex gap-3 mt-2">
          <button type="button" onClick={onBack} className="btn-secondary flex-1">
            Back
          </button>
          <button
            type="submit"
            disabled={!canContinue}
            className="btn-primary flex-1 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Continue
          </button>
        </div>
      </form>
    </div>
  );
}
