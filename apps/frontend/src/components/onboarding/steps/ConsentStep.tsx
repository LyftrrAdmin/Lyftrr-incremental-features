'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { PRIVACY_NOTICE_VERSION } from '@lyftrr/constants';
import { config } from '../../../config';

interface ConsentStepProps {
  userId: string;
  onComplete: () => void;
}

interface ConsentForm {
  accepted: boolean;
}

export function ConsentStep({ userId, onComplete }: ConsentStepProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { register, watch, handleSubmit } = useForm<ConsentForm>({
    defaultValues: { accepted: false },
  });

  const accepted = watch('accepted');

  const onSubmit = async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, privacyNoticeVersion: PRIVACY_NOTICE_VERSION }),
      });
      if (!res.ok && res.status !== 409) {
        setError('Failed to record consent. Please try again.');
        return;
      }
      onComplete();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">Before we begin</h1>
      <p className="text-text-secondary">
        Lyftrr collects and processes your personal data to provide mentoring services.
        Please read our Privacy Notice (version {PRIVACY_NOTICE_VERSION}) before continuing.
      </p>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            {...register('accepted')}
            className="mt-1 h-4 w-4 accent-accent-cyan"
          />
          <span className="text-text-primary text-sm">
            I have read and agree to the Privacy Notice. I consent to the collection and
            processing of my personal data as described.
          </span>
        </label>
        {error && <p className="text-accent-red text-sm">{error}</p>}
        <button
          type="submit"
          disabled={!accepted || isSubmitting}
          className="btn-primary mt-2 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isSubmitting ? 'Recording consent…' : 'Continue'}
        </button>
      </form>
    </div>
  );
}
