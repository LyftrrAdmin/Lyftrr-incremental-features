'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useUser } from '@/lib/clerk-react';
import { PRIVACY_NOTICE_VERSION } from '@lyftrr/constants';
import { config } from '../../../config';
import { authedFetch } from '@/lib/authed-fetch';
import type { OnboardingPath } from '@lyftrr/types';

interface TypeSelectionStepProps {
  userId: string;
  onComplete: (data: { path: OnboardingPath }) => void;
}

interface TypeSelectionForm {
  path: OnboardingPath;
  consentAccepted: boolean;
}

const OPTIONS: {
  value: OnboardingPath;
  initial: string;
  label: string;
  description: string;
  next: string;
  avatarBg: string;
  avatarText: string;
  nextColor: string;
}[] = [
  {
    value: 'riser',
    initial: 'R',
    label: 'Riser',
    description: 'I want to accelerate my career with AI-matched mentors and a personalized trajectory',
    next: '3-step onboarding (~2 min)',
    avatarBg: 'bg-[var(--color-accent-cyan)]/20',
    avatarText: 'text-[var(--color-accent-cyan)]',
    nextColor: 'text-[var(--color-accent-cyan)]',
  },
  {
    value: 'lifter',
    initial: 'L',
    label: 'Lifter',
    description: 'I want to mentor others, build my legacy, and earn from my expertise',
    next: '3-step onboarding + verification',
    avatarBg: 'bg-[var(--color-accent-gold)]/20',
    avatarText: 'text-[var(--color-accent-gold)]',
    nextColor: 'text-[var(--color-accent-gold)]',
  },
  {
    value: 'both_riser_phase',
    initial: 'B',
    label: 'Both',
    description: 'Grow and mentor simultaneously. Riser onboarding first, then Lifter setup from dashboard.',
    next: 'Riser first, Lifter later',
    avatarBg: 'bg-[var(--color-accent-purple)]/20',
    avatarText: 'text-[var(--color-accent-purple)]',
    nextColor: 'text-[var(--color-accent-purple)]',
  },
];

const LABEL_MAP: Record<OnboardingPath, string> = {
  riser: 'Riser',
  lifter: 'Lifter',
  both_riser_phase: 'Both',
  both_lifter_phase: 'Both',
};

export function TypeSelectionStep({ userId, onComplete }: TypeSelectionStepProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const { user } = useUser();
  const firstName = user?.firstName ?? 'there';

  const { register, handleSubmit, watch } = useForm<TypeSelectionForm>({
    defaultValues: { consentAccepted: false },
  });

  const selected = watch('path');
  const consentAccepted = watch('consentAccepted');

  async function onSubmit(data: TypeSelectionForm) {
    setIsSubmitting(true);
    setApiError(null);
    try {
      const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // userId is sent for backward-compat only; the server ignores it and
        // derives identity from the verified Bearer token.
        body: JSON.stringify({ userId, privacyNoticeVersion: PRIVACY_NOTICE_VERSION }),
      });
      if (!res.ok && res.status !== 409) {
        setApiError('Could not record consent. Please try again.');
        return;
      }
      onComplete({ path: data.path });
    } catch {
      setApiError('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-8 w-full max-w-5xl mx-auto">
      {/* Header */}
      <div className="text-center">
        <p className="mb-1 text-sm text-[var(--color-text-secondary)]">Welcome, {firstName}</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          How do you want to grow?
        </h1>
        <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
          You can always switch or add a role later
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col items-center gap-6 w-full">
        {/* Role cards — 3-column */}
        <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-3">
          {OPTIONS.map((opt) => {
            const isSelected = selected === opt.value;
            return (
              <label
                key={opt.value}
                className={[
                  'relative flex cursor-pointer flex-col rounded-2xl border p-5 transition-all',
                  isSelected
                    ? 'border-[var(--color-accent-cyan)] bg-[var(--color-card)] shadow-[0_0_24px_rgba(78,205,196,0.12)]'
                    : 'border-white/8 bg-[var(--color-card)] hover:border-white/20',
                ].join(' ')}
              >
                {/* Hidden radio */}
                <input
                  type="radio"
                  value={opt.value}
                  {...register('path', { required: true })}
                  className="sr-only"
                />

                {/* Avatar + title */}
                <div className="mb-4 flex items-center gap-3">
                  <div className={[
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold',
                    opt.avatarBg,
                    opt.avatarText,
                  ].join(' ')}>
                    {opt.initial}
                  </div>
                  <span className="text-base font-bold text-white">{opt.label}</span>
                </div>

                {/* Description */}
                <p className="flex-1 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                  {opt.description}
                </p>

                {/* Next label */}
                <p className={['mt-5 text-xs font-semibold', opt.nextColor].join(' ')}>
                  Next: {opt.next}
                </p>
              </label>
            );
          })}
        </div>

        {/* Consent — just above CTA */}
        <div className="w-full max-w-lg rounded-xl border border-white/8 bg-[var(--color-elevated)] px-4 py-3.5">
          <label className="flex cursor-pointer select-none items-start gap-3">
            <input
              type="checkbox"
              {...register('consentAccepted', { required: true })}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent-cyan)] cursor-pointer"
            />
            <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
              I have read and agree to the{' '}
              <a
                href="#"
                onClick={(e) => e.stopPropagation()}
                className="text-[var(--color-accent-cyan)] underline underline-offset-2 hover:opacity-80 transition-opacity"
              >
                Privacy Notice
              </a>{' '}
              (v{PRIVACY_NOTICE_VERSION}) and consent to Lyftrr collecting and processing my personal data.
            </p>
          </label>
        </div>

        {apiError && <p className="text-xs text-[var(--color-accent-red)]">{apiError}</p>}

        {/* Dynamic CTA */}
        <button
          type="submit"
          disabled={!selected || !consentAccepted || isSubmitting}
          className="rounded-xl bg-[var(--color-accent-cyan)] px-10 py-3 text-sm font-bold text-zinc-900 transition-opacity hover:opacity-90 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          {isSubmitting
            ? 'Saving…'
            : selected
            ? `Continue as ${LABEL_MAP[selected]}`
            : 'Continue'}
        </button>

        <p className="text-[10px] text-[var(--color-text-muted)]">
          Processed under India&apos;s DPDPA 2023 · GDPR compliant
        </p>
      </form>
    </div>
  );
}
