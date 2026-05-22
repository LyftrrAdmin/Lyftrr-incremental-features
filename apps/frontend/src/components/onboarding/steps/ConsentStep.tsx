'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { PRIVACY_NOTICE_VERSION } from '@lyftrr/constants';
import { config } from '../../../config';
import { authedFetch } from '@/lib/authed-fetch';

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
      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // userId is sent for backward-compat only; the server ignores it and
        // derives identity from the verified Bearer token.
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
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4 w-full">
      {/* Consent block — sits just above the CTA, like most modern products */}
      <div className="rounded-xl border border-white/8 bg-[var(--color-elevated)] px-4 py-3.5">
        <label className="flex items-start gap-3 cursor-pointer select-none">
          <div className="mt-0.5 shrink-0">
            <input
              type="checkbox"
              {...register('accepted')}
              className="h-4 w-4 rounded accent-[var(--color-accent-cyan)] cursor-pointer"
            />
          </div>
          <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
            I have read and agree to the{' '}
            <a
              href="#"
              className="text-[var(--color-accent-cyan)] underline underline-offset-2 hover:opacity-80 transition-opacity"
              onClick={(e) => e.stopPropagation()}
            >
              Privacy Notice
            </a>{' '}
            (v{PRIVACY_NOTICE_VERSION}) and consent to Lyftrr collecting and processing my
            personal data to provide mentoring services.
          </p>
        </label>
      </div>

      {error && (
        <p className="text-xs text-[var(--color-accent-red)]">{error}</p>
      )}

      <button
        type="submit"
        disabled={!accepted || isSubmitting}
        className="w-full rounded-xl bg-[var(--color-accent-cyan)] py-3 text-sm font-bold text-zinc-900 transition-opacity hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed"
      >
        {isSubmitting ? 'Saving…' : 'Continue'}
      </button>

      <p className="text-center text-[10px] text-[var(--color-text-muted)]">
        Your data is processed under India&apos;s DPDPA 2023 and GDPR where applicable.
      </p>
    </form>
  );
}
