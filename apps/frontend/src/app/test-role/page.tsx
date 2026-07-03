'use client';
// TEMPORARY dev-only preview — delete after screenshot
import { useState } from 'react';

const C = { subtitle: '#A9A5A5', radioEmpty: '#5B5B5B' } as const;
const AVATAR_COLORS = ['#f97316', '#ec4899', '#3b82f6', '#10b981', '#f59e0b'];
const ROLES = [
  { id: 'riser', label: 'Riser', description: "Build the career you've envisioned.", initial: 'R' },
  { id: 'lifter', label: 'Lifter', description: 'Share expertise. Shape future careers.', initial: 'L' },
  { id: 'both', label: 'Elevate', description: 'Grow yourself. Empower others too.', initial: 'E' },
];

function CheckIcon() {
  return (
    <svg width="11" height="9" viewBox="0 0 11 9" fill="none">
      <path d="M1 4.5L3.8 7.5L10 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function TestRolePage() {
  const [selected, setSelected] = useState<string>('riser');

  return (
    <div className="min-h-screen bg-auth-bg flex flex-col p-4 sm:p-6 lg:p-8 2xl:p-10 relative">
      {/* Ambient glows */}
      <div className="absolute bottom-0 left-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      <div className="absolute bottom-0 right-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      <div className="absolute top-16 right-20 size-[363px] bg-auth-glow-navy blur-[200px] rounded-full pointer-events-none" />

      <div className="flex flex-1 w-full gap-4 lg:gap-6 xl:gap-8 2xl:gap-[49px] relative z-10 max-w-[1360px] mx-auto">

        {/* Left brand panel */}
        <div className="hidden lg:flex flex-[689_0_0] max-w-[689px] flex-col justify-between relative overflow-hidden bg-[rgba(18,23,30,0.5)] border border-auth-border backdrop-blur-[6px] rounded-[40px] px-8 py-10 xl:px-10 xl:py-16 2xl:px-14 2xl:py-24">
          <div className="absolute inset-0 bg-[url(/lyftrr-bg-1.png)] bg-cover bg-center rounded-[40px] pointer-events-none" />
          <div className="absolute inset-0 bg-[linear-gradient(270deg,rgba(8,10,11,0)_0%,var(--color-auth-bg)_100%)] rounded-[40px] pointer-events-none" />
          <div className="relative z-10">
            <p className="font-outfit font-normal text-xl xl:text-2xl 2xl:text-[30px] leading-tight text-auth-text">Welcome to</p>
            <p className="font-outfit font-bold text-xl xl:text-2xl 2xl:text-[30px] leading-tight brand-gradient-text">Lyftrr</p>
          </div>
          <div className="relative z-10 flex flex-col gap-5 xl:gap-6">
            <div>
              <div className="flex items-center gap-2 mb-1"><span className="text-brand-green">★</span><span className="font-outfit text-sm xl:text-[16px] text-auth-text">Trustpilot</span></div>
              <div className="flex items-center gap-3 mb-1">
                <span className="font-outfit text-3xl xl:text-[40px] leading-none text-auth-text">4.8</span>
                <div className="flex gap-0.5">{Array.from({ length: 5 }).map((_, i) => <span key={i} className="text-brand-green">★</span>)}</div>
              </div>
              <p className="font-outfit text-sm xl:text-[16px] text-auth-muted">1,250+ reviews</p>
            </div>
            <div>
              <p className="font-outfit font-semibold text-xl xl:text-2xl leading-snug text-auth-text">Trusted by thousands of users</p>
              <p className="font-outfit text-sm xl:text-[16px] leading-relaxed text-auth-dim mt-2">Join a community that&apos;s already building better careers, together</p>
            </div>
            <div className="inline-flex items-center gap-3 h-[54px] xl:h-[62px] bg-[linear-gradient(180deg,rgba(234,234,234,0.15)_0%,rgba(234,234,234,0.25)_100%)] backdrop-blur-sm rounded-2xl px-5 xl:pl-7 xl:pr-5 w-fit">
              <div className="flex">
                {AVATAR_COLORS.map((color, i) => (
                  <div key={i} className="size-7 xl:size-[34px] rounded-full border-[1.41px] border-auth-avatar-ring shrink-0" style={{ background: color, marginLeft: i === 0 ? 0 : -8 }} />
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
        <div className="flex flex-[622_0_0] max-w-[622px] flex-col bg-[rgba(18,23,30,0.2)] border border-auth-border backdrop-blur-[6px] rounded-[40px] min-w-0">
          <div className="flex flex-col flex-1 px-6 py-8 sm:px-8 sm:py-10 lg:px-10 lg:py-12 xl:px-12 xl:py-16 2xl:px-[59px] 2xl:py-[87px]">

            {/* Logo */}
            <div className="flex items-center gap-2 mb-6 xl:mb-8">
              <svg width="28" height="29" viewBox="0 0 28 29" fill="none">
                <defs>
                  <linearGradient id="g" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="1.1%" stopColor="#0B9BC1" /><stop offset="101.2%" stopColor="#16F3A2" />
                  </linearGradient>
                </defs>
                <path d="M4 4 L4 24 L20 24" stroke="url(#g)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M9 4 L18 13" stroke="url(#g)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="font-outfit font-semibold text-lg tracking-widest text-white">LYFTRR</span>
            </div>

            {/* 5-segment progress bar */}
            <div className="flex gap-2 mb-8">
              {[1,2,3,4,5].map(i => (
                <div key={i} className={`h-[3px] flex-1 rounded-[1px] ${i <= 2 ? 'brand-gradient-bg' : 'bg-elevated'}`} />
              ))}
            </div>

            <h1 className="font-outfit font-medium text-3xl xl:text-[36px] leading-tight text-white m-0 mb-2">Choose your path</h1>
            <p className="font-urbanist font-normal text-[16px] leading-relaxed m-0 mb-6 xl:mb-8" style={{ color: C.subtitle }}>You can switch or add roles later too</p>

            <div className="flex flex-col gap-3 flex-1">
              {ROLES.map(role => {
                const isSelected = selected === role.id;
                return (
                  <button
                    key={role.id}
                    onClick={() => setSelected(role.id)}
                    className={`w-full flex items-center gap-4 px-5 py-4 rounded-2xl border transition-all text-left cursor-pointer ${isSelected ? 'border-brand-cyan bg-[rgba(11,155,193,0.08)]' : 'border-auth-border bg-[rgba(18,23,30,0.5)] hover:border-auth-muted'}`}
                  >
                    <div className={`w-11 h-11 xl:w-12 xl:h-12 rounded-xl shrink-0 flex items-center justify-center ${isSelected ? 'bg-[rgba(11,155,193,0.2)]' : 'bg-[rgba(255,255,255,0.06)]'}`}>
                      <span className="font-outfit font-bold text-[16px] text-white">{role.initial}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-outfit font-medium text-[16px] text-white m-0">{role.label}</p>
                      <p className="font-urbanist font-normal text-sm m-0 mt-0.5" style={{ color: C.subtitle }}>{role.description}</p>
                    </div>
                    {isSelected
                      ? <div className="shrink-0 w-[22px] h-[22px] rounded-full brand-gradient-bg flex items-center justify-center"><CheckIcon /></div>
                      : <div className="shrink-0 w-[22px] h-[22px] rounded-full border-2" style={{ borderColor: C.radioEmpty }} />
                    }
                  </button>
                );
              })}
            </div>

            <button className="w-full h-[50px] xl:h-[54px] rounded-[10px] border-none font-outfit font-medium text-[16px] text-white mt-6 xl:mt-8 bg-auth-btn cursor-pointer">
              Proceed
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
