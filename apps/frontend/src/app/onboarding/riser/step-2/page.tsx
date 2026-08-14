'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useHydrateOnboardingStore } from '@/hooks/useHydrateOnboardingStore';
import { useSyncExternalStore } from 'react';
import { saveDraft } from '@/lib/onboarding-draft-api';

const EMPTY_SUBSCRIBE = () => () => {};
const EMPTY_STATE = { riserData: {} as Record<string, unknown> };
const EMPTY_STATE_FN = () => EMPTY_STATE;

const AVATAR_COLORS = ['#f97316', '#ec4899', '#3b82f6', '#10b981', '#f59e0b'];

const SPECIALISATIONS = [
  'Software Engineering',
  'Product Management',
  'Data Science & Analytics',
  'Design (UX/UI)',
  'Sales & Business Development',
  'Marketing',
  'Finance & Accounting',
  'Operations',
  'Human Resources',
  'Legal',
  'Other',
] as const;

const TARGET_ROLES = [
  'Individual Contributor',
  'Team Lead / Manager',
  'Senior Manager / Director',
  'VP / C-Suite',
  'Founder / Entrepreneur',
  "I'm still exploring",
] as const;

const MOVE_TYPES = [
  { value: 'grow_in_track', title: 'Grow in your track', subtitle: 'Move to the next level within your field.' },
  { value: 'switch_careers', title: 'Switch careers', subtitle: 'Transition into a different role or industry.' },
  { value: 'exploring', title: "I'm exploring", subtitle: "I'm not sure yet — help me discover the best path." },
] as const;

const SALARY_DIP_OPTIONS = [
  { value: 'not_at_all', title: 'Not at all', subtitle: 'I want to only have an increase in salary.' },
  { value: 'short_term', title: 'Short Term', subtitle: 'A decline for a short term is okay.' },
  { value: 'comfortable', title: "I'm comfortable", subtitle: "If it helps me achieve my goal, I'm good to go." },
] as const;

const C = {
  subtitle:    '#A9A5A5',
  label:       '#A9A5A5',
  inputBg:     'rgba(18,23,30,0.5)',
  inputBorder: '#3A3A3D',
  placeholder: '#5B5B5B',
} as const;

function OptionCard({
  title,
  subtitle,
  selected,
  onClick,
}: {
  title: string;
  subtitle: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`flex flex-col gap-1 rounded-xl border px-3 py-3 text-left transition-colors cursor-pointer ${
        selected ? 'border-brand-cyan bg-[rgba(11,155,193,0.08)]' : 'hover:border-auth-muted'
      }`}
      style={selected ? undefined : { background: C.inputBg, borderColor: C.inputBorder }}
    >
      <span className="font-outfit font-medium text-[13px] text-white">{title}</span>
      <span className="font-urbanist font-normal text-[11px] leading-snug" style={{ color: C.subtitle }}>{subtitle}</span>
    </button>
  );
}

export default function RiserStep2Page() {
  const { store, userId } = useHydrateOnboardingStore();
  const router = useRouter();

  const state = useSyncExternalStore(
    store ? store.subscribe : EMPTY_SUBSCRIBE,
    store ? () => store.getState() : EMPTY_STATE_FN,
    EMPTY_STATE_FN,
  );

  const [industry, setIndustry] = useState((state.riserData?.industry as string) ?? '');
  const [specialisation, setSpecialisation] = useState((state.riserData?.professional_function as string) ?? '');
  const [careerAspiration, setCareerAspiration] = useState((state.riserData?.career_ambition as string) ?? '');
  const [targetRole, setTargetRole] = useState((state.riserData?.target_role as string) ?? '');
  const [moveType, setMoveType] = useState((state.riserData?.movement_type as string) ?? '');
  const [salaryDipComfort, setSalaryDipComfort] = useState((state.riserData?.salary_dip_comfort as string) ?? '');
  const [timeline, setTimeline] = useState<number>(() => {
    const stored = state.riserData?.target_timeline as string | undefined;
    const parsed = stored ? parseInt(stored) : NaN;
    return Number.isFinite(parsed) ? parsed : 3;
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (state.riserData?.industry && !industry) setIndustry(state.riserData.industry as string);
    if (state.riserData?.professional_function && !specialisation) setSpecialisation(state.riserData.professional_function as string);
    if (state.riserData?.career_ambition && !careerAspiration) setCareerAspiration(state.riserData.career_ambition as string);
    if (state.riserData?.target_role && !targetRole) setTargetRole(state.riserData.target_role as string);
    if (state.riserData?.movement_type && !moveType) setMoveType(state.riserData.movement_type as string);
    if (state.riserData?.salary_dip_comfort && !salaryDipComfort) setSalaryDipComfort(state.riserData.salary_dip_comfort as string);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.riserData]);

  function handleProceed() {
    if (!store || !userId || isSubmitting) return;
    setIsSubmitting(true);
    store.updateRiserData({
      industry: industry || undefined,
      professional_function: specialisation || undefined,
      career_ambition: careerAspiration.trim() || undefined,
      target_role: targetRole || undefined,
      movement_type: moveType || undefined,
      salary_dip_comfort: salaryDipComfort || undefined,
      target_timeline: `${timeline} years`,
    } as Parameters<typeof store.updateRiserData>[0]);
    saveDraft(userId, 'riser', 2, {
      ...store.getState().riserData,
      _resumeStep: '/onboarding/riser/review',
    }).catch(() => {});
    router.push('/onboarding/riser/review');
  }

  if (!store || !userId) return null;

  return (
    <div className="fixed inset-0 z-50 bg-auth-bg flex flex-col p-4 sm:p-6 lg:p-8 2xl:p-10">

      {/* Ambient glows */}
      <div className="absolute bottom-0 left-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      <div className="absolute bottom-0 right-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      <div className="absolute top-16 right-20 size-[363px] bg-auth-glow-navy blur-[200px] rounded-full pointer-events-none" />

      {/* Card row */}
      <div className="flex flex-1 w-full gap-4 lg:gap-6 xl:gap-8 2xl:gap-[49px] relative z-10 max-w-[1360px] mx-auto min-h-0">

        {/* Left brand panel */}
        <div className="hidden lg:flex flex-[689_0_0] max-w-[689px] flex-col justify-between relative overflow-hidden bg-[rgba(18,23,30,0.5)] border border-auth-border backdrop-blur-[6px] rounded-[40px] px-8 py-10 xl:px-10 xl:py-16 2xl:px-14 2xl:py-24">
          <div className="absolute inset-0 bg-[url(/lyftrr-bg-1.png)] bg-cover bg-center rounded-[40px] pointer-events-none" />
          <div className="absolute inset-0 bg-[linear-gradient(270deg,rgba(8,10,11,0)_0%,var(--color-auth-bg)_100%)] rounded-[40px] pointer-events-none" />

          <div className="relative z-10">
            <p className="font-outfit font-normal text-xl xl:text-2xl 2xl:text-[30px] leading-tight text-auth-text">Welcome to</p>
            <p className="font-outfit font-bold text-xl xl:text-2xl 2xl:text-[30px] leading-tight brand-gradient-text">Lyftrr</p>
          </div>

          <div className="relative z-10 flex flex-col gap-5 xl:gap-6 2xl:gap-7">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-brand-green">★</span>
                <span className="font-outfit font-normal text-sm xl:text-[16px] text-auth-text">Trustpilot</span>
              </div>
              <div className="flex items-center gap-3 mb-1">
                <span className="font-outfit font-normal text-3xl xl:text-[40px] leading-none text-auth-text">4.8</span>
                <div className="flex gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <span key={i} className="text-brand-green">★</span>
                  ))}
                </div>
              </div>
              <p className="font-outfit font-normal text-sm xl:text-[16px] text-auth-muted">1,250+ reviews</p>
            </div>
            <div>
              <p className="font-outfit font-semibold text-xl xl:text-2xl 2xl:text-[30px] leading-snug text-auth-text">
                Trusted by thousands of users
              </p>
              <p className="font-outfit font-normal text-sm xl:text-[16px] leading-relaxed text-auth-dim mt-2">
                Join a community that&apos;s already building better careers, together
              </p>
            </div>
            <div className="inline-flex items-center gap-3 h-[54px] xl:h-[62px] bg-[linear-gradient(180deg,rgba(234,234,234,0.15)_0%,rgba(234,234,234,0.25)_100%)] backdrop-blur-sm rounded-2xl px-5 xl:pl-7 xl:pr-5 w-fit">
              <div className="flex">
                {AVATAR_COLORS.map((color, i) => (
                  <div key={i} className="size-7 xl:size-[34px] rounded-full border-[1.41px] border-auth-avatar-ring shrink-0"
                    style={{ background: color, marginLeft: i === 0 ? 0 : -8 }} />
                ))}
              </div>
              <div>
                <p className="font-outfit text-sm font-bold text-white leading-5 m-0">20K+</p>
                <p className="font-outfit text-xs font-normal text-auth-faint leading-4 m-0">Users</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right card */}
        <div className="flex flex-[622_0_0] max-w-[622px] flex-col bg-[rgba(18,23,30,0.2)] border border-auth-border backdrop-blur-[6px] rounded-[40px] min-w-0 overflow-hidden">
          <div className="flex flex-col flex-1 overflow-y-auto px-6 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12 xl:px-12 xl:py-16 2xl:px-[59px] 2xl:py-[72px]">

            {/* Logo */}
            <img src="/logo.svg" alt="Lyftrr" className="h-[29px] xl:h-[32px] w-auto self-start mb-6 xl:mb-8" />

            {/* 5-segment progress bar — step 3 of 5 (4 active) */}
            <div className="flex gap-2 mb-8" role="progressbar" aria-valuenow={3} aria-valuemax={5}>
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className={`h-[3px] flex-1 rounded-[1px] ${i <= 4 ? 'brand-gradient-bg' : 'bg-elevated'}`} />
              ))}
            </div>

            {/* Heading */}
            <h1 className="font-outfit font-medium text-3xl xl:text-[36px] leading-tight text-white m-0 mb-2">
              What&apos;s Next?
            </h1>
            <p className="font-urbanist font-normal text-[16px] leading-relaxed m-0 mb-6 xl:mb-8" style={{ color: C.subtitle }}>
              We will create a personalised path to get you there
            </p>

            {/* What kind of move? (optional) */}
            <div className="flex flex-col gap-1.5 mb-4">
              <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>What kind of move?</label>
              <div className="grid grid-cols-3 gap-2">
                {MOVE_TYPES.map(o => (
                  <OptionCard
                    key={o.value}
                    title={o.title}
                    subtitle={o.subtitle}
                    selected={moveType === o.value}
                    onClick={() => setMoveType(o.value)}
                  />
                ))}
              </div>
            </div>

            {/* Industry + Specialisation — 2 col */}
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="flex flex-col gap-1.5">
                <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Industry</label>
                <input
                  type="text"
                  value={industry}
                  onChange={e => setIndustry(e.target.value)}
                  placeholder="Enter"
                  className="h-[52px] rounded-xl border px-4 font-urbanist text-[16px] text-white outline-none transition-colors"
                  style={{ background: C.inputBg, borderColor: C.inputBorder }}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Specialisation</label>
                <div className="relative">
                  <select
                    value={specialisation}
                    onChange={e => setSpecialisation(e.target.value)}
                    className="w-full h-[52px] appearance-none rounded-xl border px-4 pr-10 font-urbanist text-[16px] outline-none transition-colors cursor-pointer"
                    style={{ background: C.inputBg, borderColor: C.inputBorder, color: specialisation ? '#fff' : C.placeholder }}
                  >
                    <option value="" disabled style={{ color: C.placeholder }}>Select</option>
                    {SPECIALISATIONS.map(o => (
                      <option key={o} value={o} style={{ background: '#1c1c1e', color: '#fff' }}>{o}</option>
                    ))}
                  </select>
                  <svg className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none w-4 h-4" viewBox="0 0 16 16" fill="none" style={{ color: C.subtitle }}>
                    <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Career Aspiration */}
            <div className="flex flex-col gap-1.5 mb-4">
              <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Career Aspiration</label>
              <textarea
                value={careerAspiration}
                onChange={e => setCareerAspiration(e.target.value)}
                placeholder="e.g. I want to become a Senior Product Designer and lead impactful products"
                rows={4}
                className="rounded-xl border px-4 py-3 font-urbanist text-[16px] text-white outline-none transition-colors resize-none"
                style={{ background: C.inputBg, borderColor: C.inputBorder }}
              />
            </div>

            {/* Target Role (optional) */}
            <div className="flex flex-col gap-1.5 mb-6 xl:mb-8">
              <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Target Role (optional)</label>
              <div className="relative">
                <select
                  value={targetRole}
                  onChange={e => setTargetRole(e.target.value)}
                  className="w-full h-[52px] appearance-none rounded-xl border px-4 pr-10 font-urbanist text-[16px] outline-none transition-colors cursor-pointer"
                  style={{ background: C.inputBg, borderColor: C.inputBorder, color: targetRole ? '#fff' : C.placeholder }}
                >
                  <option value="" style={{ color: C.placeholder }}>Select</option>
                  {TARGET_ROLES.map(o => (
                    <option key={o} value={o} style={{ background: '#1c1c1e', color: '#fff' }}>{o}</option>
                  ))}
                </select>
                <svg className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none w-4 h-4" viewBox="0 0 16 16" fill="none" style={{ color: C.subtitle }}>
                  <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </div>

            {/* Timeline slider */}
            <div className="flex flex-col gap-3 mb-6 xl:mb-8">
              <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>Timeline</label>
              <div className="relative flex flex-col gap-2">
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={timeline}
                  onChange={e => setTimeline(Number(e.target.value))}
                  className="w-full h-[4px] rounded-[2px] appearance-none cursor-pointer"
                  style={{
                    background: `linear-gradient(to right, #16F3A2 0%, #0B9BC1 ${((timeline - 1) / 9) * 100}%, #2c2c2e ${((timeline - 1) / 9) * 100}%, #2c2c2e 100%)`,
                  }}
                />
                <div className="flex justify-end">
                  <span className="font-outfit font-medium text-sm text-white">{timeline} {timeline === 1 ? 'year' : 'years'}</span>
                </div>
              </div>
            </div>

            {/* Salary dip comfort (optional) */}
            <div className="flex flex-col gap-1.5 mb-6 xl:mb-8">
              <label className="font-outfit font-medium text-sm" style={{ color: C.label }}>
                Some paths involve salary dips. How comfortable are you with that?
              </label>
              <div className="grid grid-cols-3 gap-2">
                {SALARY_DIP_OPTIONS.map(o => (
                  <OptionCard
                    key={o.value}
                    title={o.title}
                    subtitle={o.subtitle}
                    selected={salaryDipComfort === o.value}
                    onClick={() => setSalaryDipComfort(o.value)}
                  />
                ))}
              </div>
            </div>

            {/* Proceed to Review */}
            <button
              onClick={handleProceed}
              disabled={isSubmitting}
              className="w-full h-[50px] xl:h-[54px] rounded-[10px] border-none font-outfit font-medium text-[16px] text-white transition-opacity cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 bg-auth-btn"
            >
              {isSubmitting ? 'Saving…' : 'Proceed to Review'}
            </button>

          </div>
        </div>

      </div>
    </div>
  );
}
