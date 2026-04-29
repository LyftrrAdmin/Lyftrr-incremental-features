'use client';

import { useState } from 'react';
import type { OnboardingPath, RiserStepData, LifterStepData } from '@lyftrr/types';

interface SummaryStepProps {
  path: OnboardingPath;
  riserData?: Partial<RiserStepData>;
  lifterData?: Partial<LifterStepData>;
  onConfirm: () => Promise<void>;
  onBack: () => void;
}

export function SummaryStep({ path, riserData, lifterData, onConfirm, onBack }: SummaryStepProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setLoading(true);
    setError(null);
    try {
      await onConfirm();
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  const isRiserPath = path === 'riser' || path === 'both_riser_phase';
  const isLifterPath = path === 'lifter' || path === 'both_lifter_phase';

  return (
    <div className="flex flex-col gap-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold text-text-primary">Review your profile</h1>

      {isRiserPath && riserData && (
        <section className="flex flex-col gap-3 p-4 rounded-card bg-card">
          <h2 className="font-semibold text-text-primary">Riser Profile</h2>
          {riserData.current_role && (
            <SummaryRow label="Current Role" value={riserData.current_role} />
          )}
          {riserData.current_company && (
            <SummaryRow label="Company" value={riserData.current_company} />
          )}
          {riserData.target_role && (
            <SummaryRow label="Target Role" value={riserData.target_role} />
          )}
          {riserData.target_timeline && (
            <SummaryRow label="Timeline" value={riserData.target_timeline} />
          )}
          {riserData.career_ambition && (
            <SummaryRow label="Ambition" value={riserData.career_ambition} />
          )}
          {riserData.industry && (
            <SummaryRow label="Industry" value={riserData.industry} />
          )}
          {riserData.professional_function && (
            <SummaryRow label="Function" value={riserData.professional_function} />
          )}
          {riserData.current_skills && riserData.current_skills.length > 0 && (
            <SummaryRow label="Skills" value={riserData.current_skills.join(', ')} />
          )}
          {riserData.session_style && (
            <SummaryRow label="Session Style" value={riserData.session_style} />
          )}
          {riserData.frequency && (
            <SummaryRow label="Frequency" value={riserData.frequency} />
          )}
        </section>
      )}

      {isLifterPath && lifterData && (
        <section className="flex flex-col gap-3 p-4 rounded-card bg-card">
          <h2 className="font-semibold text-text-primary">Lifter Profile</h2>
          {lifterData.current_role && (
            <SummaryRow label="Current Role" value={lifterData.current_role} />
          )}
          {lifterData.bio && (
            <SummaryRow label="Bio" value={lifterData.bio} />
          )}
          {lifterData.expertise_areas && lifterData.expertise_areas.length > 0 && (
            <SummaryRow label="Expertise" value={lifterData.expertise_areas.join(', ')} />
          )}
        </section>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex gap-3 mt-2">
        <button type="button" onClick={onBack} className="btn-secondary flex-1">
          Back
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={loading}
          className="btn-primary flex-1 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading ? 'Submitting…' : isLifterPath ? 'Submit for Verification' : 'Confirm'}
        </button>
      </div>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-sm">
      <span className="text-text-secondary w-32 shrink-0">{label}</span>
      <span className="text-text-primary">{value}</span>
    </div>
  );
}
