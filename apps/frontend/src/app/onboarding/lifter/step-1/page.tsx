'use client';

import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { lifterData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const EXP_OPTIONS = ['3-5', '6-10', '10-15', '15+'] as const;
const YOE_MAP: Record<string, number> = { '3-5': 4, '6-10': 8, '10-15': 12, '15+': 15 };
const PRESET_CERTS = ['PMP', 'AWS', 'CKA'] as const;

interface Step1Form {
  current_role: string;
  current_company: string;
  industry: string;
  key_achievements: string;
}

export default function LifterStep1Page() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();
  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const { register, handleSubmit, watch } = useForm<Step1Form>({
    defaultValues: {
      current_role: (state.lifterData?.current_role as string) ?? '',
      current_company: (state.lifterData?.current_company as string) ?? '',
      industry: '',
      key_achievements: (state.lifterData?.key_achievements as string) ?? '',
    },
  });

  const selectedExp = useRef<string>('10-15');
  const [certs, setCerts] = useState<string[]>([]);
  const [customCert, setCustomCert] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);

  const achievement = watch('key_achievements') ?? '';

  function toggleCert(name: string) {
    setCerts((prev) => prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]);
  }

  function addCustomCert() {
    const trimmed = customCert.trim();
    if (trimmed && !certs.includes(trimmed)) {
      setCerts((prev) => [...prev, trimmed]);
    }
    setCustomCert('');
    setShowCustomInput(false);
  }

  function onSubmit(data: Step1Form) {
    if (!store) return;
    store.updateLifterData({
      current_role: data.current_role,
      current_company: data.current_company || undefined,
      years_experience: YOE_MAP[selectedExp.current],
      key_achievements: data.key_achievements,
      certifications: certs.map((name) => ({ name })),
    } as Parameters<typeof store.updateLifterData>[0]);
    router.push('/onboarding/lifter/step-2');
  }

  if (!store || !userId) return null;

  const canContinue = !!watch('current_role') && !!watch('key_achievements');

  return (
    <div className="flex-1 flex bg-[#1a1a1a]">
      {/* Main */}
      <div className="flex-1 overflow-y-auto px-10 py-8">
        {/* Progress */}
        <div className="flex items-center gap-3 mb-8 text-sm">
          <span className="w-6 h-6 rounded-full bg-amber-500 text-black flex items-center justify-center text-xs font-bold">1</span>
          <span className="text-amber-400 font-medium">Background</span>
          <div className="h-px flex-1 bg-[#333]" />
          <span className="w-6 h-6 rounded-full bg-[#333] text-text-secondary flex items-center justify-center text-xs">2</span>
          <span className="text-text-secondary">Expertise</span>
          <div className="h-px flex-1 bg-[#333]" />
          <span className="w-6 h-6 rounded-full bg-[#333] text-text-secondary flex items-center justify-center text-xs">3</span>
          <span className="text-text-secondary">Verification</span>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
          {/* Professional Title */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Professional Title *</label>
            <input
              {...register('current_role', { required: true })}
              placeholder="VP of Engineering"
              className="bg-[#252525] border border-green-500 focus:border-green-400 rounded-lg px-4 py-3 text-text-primary outline-none transition-colors"
            />
            <p className="text-xs text-green-400">Pre-filled from LinkedIn</p>
          </div>

          {/* Company */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Company (optional)</label>
            <input
              {...register('current_company')}
              placeholder="Flipkart"
              className="bg-[#252525] border border-[#3a3a3a] focus:border-amber-500 rounded-lg px-4 py-3 text-text-primary outline-none transition-colors"
            />
          </div>

          {/* Years of Experience */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Years of Experience *</label>
            <div className="flex flex-wrap gap-2">
              {EXP_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => { selectedExp.current = opt; }}
                  className={`px-4 py-2 rounded-full border text-sm transition-colors ${
                    selectedExp.current === opt
                      ? 'bg-amber-500 text-black border-amber-500'
                      : 'border-[#3a3a3a] text-text-secondary hover:border-amber-500'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {/* Industry */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Industry *</label>
            <input
              {...register('industry', { required: true })}
              placeholder="Technology / IT Services"
              className="bg-[#252525] border border-[#3a3a3a] focus:border-amber-500 rounded-lg px-4 py-3 text-text-primary outline-none transition-colors"
            />
          </div>

          {/* LinkedIn Connect CTA */}
          <div className="border border-amber-500/50 rounded-xl p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-[#0077b5] rounded flex items-center justify-center text-white text-xs font-bold">in</div>
              <div>
                <p className="text-sm font-semibold text-text-primary">Connect LinkedIn</p>
                <p className="text-xs text-text-secondary">Speeds up verification process</p>
              </div>
            </div>
            <button
              type="button"
              className="px-4 py-2 rounded-lg border border-amber-500 text-amber-400 text-sm hover:bg-amber-500/10 transition-colors"
            >
              Connect
            </button>
          </div>

          {/* Key Achievement */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Key Achievement *</label>
            <div className="relative">
              <textarea
                {...register('key_achievements', { required: true })}
                placeholder="Describe your most notable professional achievement..."
                rows={4}
                maxLength={500}
                className="w-full bg-[#252525] border border-[#3a3a3a] focus:border-amber-500 rounded-lg px-4 py-3 text-text-primary outline-none transition-colors resize-none"
              />
              <span className="absolute bottom-3 right-4 text-xs text-text-secondary">{achievement.length} / 500</span>
            </div>
          </div>

          {/* Certifications */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-text-primary">Certifications (optional)</label>
            <div className="flex flex-wrap gap-2">
              {PRESET_CERTS.map((cert) => (
                <button
                  key={cert}
                  type="button"
                  onClick={() => toggleCert(cert)}
                  className={`px-4 py-2 rounded-full border text-sm transition-colors ${
                    certs.includes(cert)
                      ? 'bg-amber-500 text-black border-amber-500'
                      : 'border-[#3a3a3a] text-text-secondary hover:border-amber-500'
                  }`}
                >
                  {cert}
                </button>
              ))}
              {certs.filter((c) => !PRESET_CERTS.includes(c as typeof PRESET_CERTS[number])).map((cert) => (
                <button
                  key={cert}
                  type="button"
                  onClick={() => toggleCert(cert)}
                  className="px-4 py-2 rounded-full border border-amber-500 bg-amber-500/20 text-amber-400 text-sm"
                >
                  {cert} ×
                </button>
              ))}
              {showCustomInput ? (
                <div className="flex items-center gap-2">
                  <input
                    value={customCert}
                    onChange={(e) => setCustomCert(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCustomCert())}
                    placeholder="e.g. CISSP"
                    className="bg-[#252525] border border-dashed border-[#555] rounded-full px-4 py-2 text-sm text-text-primary outline-none w-32"
                    autoFocus
                  />
                  <button type="button" onClick={addCustomCert} className="text-xs text-amber-400">Add</button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCustomInput(true)}
                  className="px-4 py-2 rounded-full border border-dashed border-[#555] text-text-secondary text-sm hover:border-amber-500"
                >
                  + Custom
                </button>
              )}
            </div>
          </div>

          <div className="flex justify-end mt-4">
            <button
              type="submit"
              disabled={!canContinue}
              className="bg-amber-500 text-black font-semibold px-8 py-3 rounded-xl hover:opacity-90 disabled:opacity-40 transition-opacity"
            >
              Continue to Expertise
            </button>
          </div>
        </form>
      </div>

      {/* Sidebar */}
      <aside className="w-80 bg-[#111] border-l border-[#222] p-8 hidden lg:flex flex-col gap-6">
        <div>
          <p className="text-xs text-amber-400 font-semibold uppercase tracking-wider mb-1">Step 1 of 3</p>
          <p className="text-sm text-text-secondary">Background</p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-text-primary mb-2">Why credibility matters</h3>
          <p className="text-xs text-text-secondary leading-relaxed">
            Risers rely on verified expertise. Your background details are cross-referenced during verification to build trust.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-text-primary mb-3">Lifter requirements</h3>
          <ul className="flex flex-col gap-1.5">
            {['Minimum 3 years experience', 'At least one key achievement', 'LinkedIn profile strongly recommended'].map((req) => (
              <li key={req} className="flex items-start gap-2 text-xs text-text-secondary">
                <span className="text-amber-400 mt-0.5">·</span> {req}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
