'use client';

import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore, useState } from 'react';
import { config } from '@/config';
import { SKILLS } from '@lyftrr/constants';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { riserData: {} as Record<string, unknown>, path: undefined as string | undefined };
const EMPTY_STATE_FN = () => EMPTY_STATE;

type SkillSource = 'linkedin' | 'resume' | 'manual';
const SOURCE_COLORS: Record<SkillSource, string> = {
  linkedin: 'bg-green-500/20 border-green-500 text-green-400',
  resume: 'bg-purple-500/20 border-purple-500 text-purple-400',
  manual: 'bg-accent-cyan/20 border-accent-cyan text-accent-cyan',
};

export default function RiserReviewPage() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  if (!store || !userId) return null;

  const { riserData, path } = state;
  const skills = (riserData.skills as string[]) ?? [];
  const completeness = Math.min(100, Math.round(
    ((riserData.current_role ? 20 : 0) +
     (riserData.target_role ? 20 : 0) +
     (skills.length >= 3 ? 25 : 0) +
     (riserData.industry ? 20 : 0) +
     (riserData.career_ambition ? 15 : 0))
  ));

  async function handleGenerate() {
    if (!store || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/onboarding/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: path ?? 'riser', userId, riserData }),
      });
      if (!res.ok) throw new Error('Submission failed');
      store.clearStorage();
      if (path === 'both_riser_phase') {
        store.transitionToBothLifterPhase();
        router.push('/onboarding/lifter/step-1');
      } else {
        router.push('/trajectory/generating');
      }
    } catch {
      setError('Something went wrong. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <div className="flex-1 flex bg-[#1a1a1a]">
      {/* Main */}
      <div className="flex-1 overflow-y-auto px-10 py-8">
        {/* Progress */}
        <div className="flex items-center gap-3 mb-8 text-sm">
          <span className="w-5 h-5 rounded-full bg-accent-cyan text-black flex items-center justify-center text-xs">✓</span>
          <span className="text-text-secondary">Role</span>
          <div className="h-0.5 flex-1 bg-accent-cyan" />
          <span className="w-5 h-5 rounded-full bg-accent-cyan text-black flex items-center justify-center text-xs">✓</span>
          <span className="text-text-secondary">Skills</span>
          <div className="h-0.5 flex-1 bg-accent-cyan" />
          <span className="w-6 h-6 rounded-full bg-accent-cyan text-black flex items-center justify-center text-xs font-bold">3</span>
          <span className="text-accent-cyan font-medium">Review</span>
        </div>

        <h1 className="text-2xl font-bold text-white mb-2">Review Your Profile</h1>
        <p className="text-sm text-text-secondary mb-6">Verify everything looks correct before we generate your career trajectory.</p>

        {/* Role + Aspiration card */}
        <div className="bg-[#252525] border border-[#333] rounded-xl p-6 mb-4">
          <div className="flex justify-between items-start mb-4">
            <h2 className="font-semibold text-text-primary">Role + Aspiration</h2>
            <button onClick={() => router.push('/onboarding/riser/step-1')} className="text-accent-cyan text-sm">Edit</button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><span className="text-text-secondary">Current Role:</span> <span className="text-text-primary ml-2">{(riserData.current_role as string) ?? '—'}</span></div>
            <div><span className="text-text-secondary">Experience:</span> <span className="text-text-primary ml-2">{(riserData.years_experience_label as string) ?? '—'}</span></div>
            <div><span className="text-text-secondary">Target Role:</span> <span className="text-text-primary ml-2">{(riserData.target_role as string) ?? '—'}</span></div>
            <div><span className="text-text-secondary">Timeline:</span> <span className="text-text-primary ml-2">{(riserData.target_timeline as string) ?? '—'}</span></div>
            {riserData.career_ambition ? (
              <div className="col-span-2"><span className="text-text-secondary">Ambition:</span> <span className="text-text-primary ml-2">"{riserData.career_ambition as string}"</span></div>
            ) : null}
          </div>
        </div>

        {/* Skills + Industry card */}
        <div className="bg-[#252525] border border-[#333] rounded-xl p-6 mb-6">
          <div className="flex justify-between items-start mb-4">
            <h2 className="font-semibold text-text-primary">Skills + Industry</h2>
            <button onClick={() => router.push('/onboarding/riser/step-2')} className="text-accent-cyan text-sm">Edit</button>
          </div>
          <div className="flex flex-wrap gap-2 mb-4">
            {skills.map((key) => (
              <span key={key} className={`px-3 py-1 rounded-full border text-xs ${SOURCE_COLORS['manual']}`}>
                {SKILLS[key]?.label ?? key}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><span className="text-text-secondary">Industry:</span> <span className="text-text-primary ml-2 font-medium">{(riserData.industry as string) ?? '—'}</span></div>
            <div><span className="text-text-secondary">Function:</span> <span className="text-text-primary ml-2 font-medium">{(riserData.professional_function as string) ?? '—'}</span></div>
          </div>
        </div>

        {/* Completeness bar */}
        <div className="flex items-center gap-3 mb-6">
          <div className="flex-1 h-2 bg-[#333] rounded-full">
            <div className="h-full bg-accent-cyan rounded-full transition-all" style={{ width: `${completeness}%` }} />
          </div>
          <span className="text-sm font-medium text-accent-cyan">{completeness}% Complete</span>
        </div>

        {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

        <button
          onClick={handleGenerate}
          disabled={submitting}
          className="w-full bg-accent-cyan text-black font-bold py-4 rounded-xl text-lg hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {submitting ? 'Generating…' : 'Generate My Trajectory'}
        </button>
        <p className="text-center text-xs text-text-secondary mt-2">This typically takes 30–35 seconds</p>
      </div>

      {/* Sidebar */}
      <aside className="w-80 bg-[#111] border-l border-[#222] p-8 hidden lg:flex flex-col gap-6">
        <div>
          <p className="text-xs text-accent-cyan font-semibold uppercase tracking-wider mb-1">Step 3 of 3</p>
          <p className="text-sm text-text-secondary">Review + Generate</p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-text-primary mb-3">What happens next</h3>
          <ol className="flex flex-col gap-2">
            {['AI analyzes your career data', 'Maps skill gaps and opportunities', 'Generates 3–4 trajectory options', 'Calculates ROI projections', 'You pick the best path forward'].map((step, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-text-secondary">
                <span className="text-accent-cyan mt-0.5">{i + 1}.</span> {step}
              </li>
            ))}
          </ol>
        </div>
        <div className="bg-[#1a2a2a] rounded-xl p-4">
          <p className="text-xs text-text-secondary">Your data is processed securely. Trajectories are personalized and never shared.</p>
        </div>
      </aside>
    </div>
  );
}
