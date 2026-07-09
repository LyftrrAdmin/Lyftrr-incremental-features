import type { ReactNode } from 'react';
import { BrandPanel } from '@/components/auth/BrandPanel';

// Same two-panel shell as /auth (see auth/layout.tsx) — the Lifter onboarding
// wizard picks up visually right where /auth/register left off (Figma: one
// continuous 5-step flow, same brand panel, same card style).
export default function LifterOnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-auth-bg flex flex-col p-4 sm:p-6 lg:p-8 2xl:p-10 relative overflow-x-hidden">

      {/* Ambient glow — bottom left */}
      <div className="absolute bottom-0 left-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      {/* Ambient glow — bottom right */}
      <div className="absolute bottom-0 right-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      {/* Ambient glow — top right */}
      <div className="absolute top-16 right-20 size-[363px] bg-auth-glow-navy blur-[200px] rounded-full pointer-events-none" />

      {/* Card row */}
      <div className="flex flex-1 w-full gap-4 lg:gap-6 xl:gap-8 2xl:gap-[49px] relative z-10 max-w-[1360px] mx-auto">

        <BrandPanel />

        {/* Right card — page content */}
        <div className="flex flex-[622_0_0] max-w-[622px] flex-col bg-[rgba(18,23,30,0.2)] border border-auth-border backdrop-blur-[6px] rounded-[40px] min-w-0 overflow-y-auto">
          {children}
        </div>

      </div>
    </div>
  );
}
