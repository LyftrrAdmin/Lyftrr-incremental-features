'use client';

import { useEffect, useState } from 'react';
import {
  PULSE_ENERGY_OPTIONS,
  submitPulseCheckin,
  type PulseCheckin,
  type PulseEnergy,
} from '@/lib/pulse-checkin';

// Backend (pulseCheckinRequestSchema) only requires a non-empty string 1-120
// chars for lifeChange — it doesn't constrain it to a fixed set. This list is
// a frontend-only convenience so the Figma "Select" dropdown has sensible,
// consistent choices instead of a free-text field.
const LIFE_CHANGE_OPTIONS = [
  'No significant change',
  'New job or role',
  'Team or manager changed',
  'Workload increased',
  'Workload decreased',
  'Personal life change (family, health, relocation, etc.)',
  'Taking a career break / reduced availability',
  'Other',
] as const;

const INPUT_CLASS =
  'w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-[16px] text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder disabled:opacity-60 disabled:cursor-not-allowed';
const LABEL_CLASS = 'mb-2 block font-outfit text-sm font-medium text-dash-label-text';

export function PulseCheckinModal({
  open,
  onClose,
  roleTitle,
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  /** Target role to personalize the energy question — falls back to a
   * generic phrasing when unavailable. */
  roleTitle: string | null;
  onSubmitted: (checkin: PulseCheckin) => void;
}) {
  const [energy, setEnergy] = useState<PulseEnergy | null>(null);
  const [lifeChange, setLifeChange] = useState('');
  const [blockers, setBlockers] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEnergy(null);
    setLifeChange('');
    setBlockers('');
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  const canSubmit = energy !== null && lifeChange.trim().length > 0 && !submitting;

  async function handleSubmit() {
    if (!energy || !lifeChange.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const checkin = await submitPulseCheckin({ energy, lifeChange, blockers: blockers.trim() || undefined });
      onSubmitted(checkin);
      onClose();
    } catch {
      setError('Could not save your check-in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pulse-checkin-title"
      className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/70 px-4 py-10"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[550px] rounded-[24px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_20px_0px_rgba(0,0,0,0.25)] sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="pulse-checkin-title" className="font-outfit text-[22px] font-semibold text-auth-text">
            Pulse Checkin
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-full text-dash-text-role transition-colors hover:bg-white/5 hover:text-auth-text"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-5 w-5" aria-hidden>
              <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="mt-6">
          <p className={LABEL_CLASS}>
            How&rsquo;s your energy for {roleTitle ? `the ${roleTitle} goals` : 'your goals'} this month
          </p>
          <div
            role="radiogroup"
            aria-label="Energy level"
            className="flex flex-col gap-3"
          >
            {PULSE_ENERGY_OPTIONS.map((option) => {
              const selected = energy === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setEnergy(option)}
                  className={`flex h-[50px] w-full items-center justify-between rounded-[12px] border px-4 font-outfit text-[15px] transition-colors ${
                    selected
                      ? 'border-brand-green bg-dash-insight-tag-bg text-auth-text'
                      : 'border-dash-card-border bg-dash-commitment-tile-bg text-dash-text-body-muted hover:border-dash-input-border'
                  }`}
                >
                  {option}
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      selected ? 'border-brand-green bg-brand-green' : 'border-dash-card-divider'
                    }`}
                    aria-hidden
                  >
                    {selected && (
                      <svg viewBox="0 0 12 12" fill="none" className="h-3 w-3 text-dash-tab-active-text">
                        <path d="M2.5 6.2l2.2 2.2 4.8-5" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-6">
          <label htmlFor="pulse-life-change" className={LABEL_CLASS}>
            Any change in life or work?
          </label>
          <select
            id="pulse-life-change"
            value={lifeChange}
            onChange={(e) => setLifeChange(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="" disabled>
              Select
            </option>
            {LIFE_CHANGE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-6">
          <label htmlFor="pulse-blockers" className={LABEL_CLASS}>
            What&rsquo;s blocking you most right now?
          </label>
          <textarea
            id="pulse-blockers"
            value={blockers}
            onChange={(e) => setBlockers(e.target.value)}
            maxLength={1000}
            placeholder="Write description"
            className={`${INPUT_CLASS} h-[110px] resize-none`}
          />
        </div>

        {error && <p className="mt-4 font-outfit text-sm text-dash-badge-red">{error}</p>}

        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => void handleSubmit()}
          className="mt-8 flex h-[50px] w-full items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-[16px] font-medium text-white transition-colors hover:bg-white hover:text-dash-tab-active-text disabled:cursor-not-allowed disabled:opacity-40"
        >
          {submitting ? 'Submitting…' : 'Submit'}
        </button>
      </div>
    </div>
  );
}
