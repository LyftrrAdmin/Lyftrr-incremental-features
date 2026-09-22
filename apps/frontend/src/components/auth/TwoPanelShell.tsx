import type { ReactNode } from 'react';
import { BrandPanel } from './BrandPanel';

interface TwoPanelShellProps {
  children: ReactNode;
  /**
   * 'route' (default): a plain page — `min-h-screen`, scrolls with the
   * document. Used by /auth and Lifter onboarding.
   * 'overlay': a full-screen overlay (`fixed inset-0 z-50`) that can be
   * entered mid-app rather than only from a fresh page load. Used by Riser
   * onboarding and role selection.
   */
  variant?: 'route' | 'overlay';
  /** Adds min-h-0 to the card row so a flex child with its own inner scroll
   * area can actually shrink below its content size. Only Riser's step pages
   * need this (they own an inner overflow-y-auto div themselves). */
  cardRowMinH0?: boolean;
  /** The right card's own overflow handling: 'none' (default, auth/role —
   * content dictates height), 'auto' (Lifter — the card itself scrolls),
   * 'hidden' (Riser — the page provides its own inner scroll wrapper). */
  rightCardOverflow?: 'none' | 'auto' | 'hidden';
}

const RIGHT_CARD_OVERFLOW_CLASS: Record<NonNullable<TwoPanelShellProps['rightCardOverflow']>, string> = {
  none: '',
  auto: 'overflow-y-auto',
  hidden: 'overflow-hidden',
};

/**
 * The shared two-panel shell (ambient glows + BrandPanel + right card) behind
 * /auth, Lifter onboarding, Riser onboarding, and role selection — same Figma
 * layout in all four, previously duplicated inline in each (byte-for-byte
 * identical apart from these three small variations). Single source of truth
 * going forward; add a new prop here rather than re-copying the markup.
 */
export function TwoPanelShell({
  children,
  variant = 'route',
  cardRowMinH0 = false,
  rightCardOverflow = 'none',
}: TwoPanelShellProps) {
  const outerClass =
    variant === 'overlay'
      ? 'fixed inset-0 z-50 bg-auth-bg flex flex-col p-4 sm:p-6 lg:p-8 2xl:p-10'
      : 'min-h-screen bg-auth-bg flex flex-col p-4 sm:p-6 lg:p-8 2xl:p-10 relative overflow-x-hidden';

  return (
    <div className={outerClass}>

      {/* Ambient glow — bottom left */}
      <div className="absolute bottom-0 left-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      {/* Ambient glow — bottom right */}
      <div className="absolute bottom-0 right-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      {/* Ambient glow — top right */}
      <div className="absolute top-16 right-20 size-[363px] bg-auth-glow-navy blur-[200px] rounded-full pointer-events-none" />

      {/* Card row */}
      <div
        className={`flex flex-1 w-full justify-center gap-4 lg:gap-6 xl:gap-8 2xl:gap-[49px] relative z-10 max-w-[1360px] mx-auto ${cardRowMinH0 ? 'min-h-0' : ''}`}
      >

        <BrandPanel />

        {/* Right card — page content. Deliberately no min-w-0 override here:
            BrandPanel (the decorative image/video panel) has none either, so
            at a viewport too narrow to fit both at their full flex-basis,
            BrandPanel is the one that yields space first — this card holds
            its content's real minimum width instead of silently shrinking
            its form content into clipped/cut-off text and buttons (the
            min-w-0 default previously let flexbox shrink this card below
            what its own content needed, and rightCardOverflow="hidden" on
            Riser onboarding then clipped the overflow instead of showing it
            — e.g. "Proceed to Review" cut off mid-button around ~1300-1360px
            viewport widths, a very ordinary laptop/windowed-browser size). */}
        <div
          className={`flex flex-[622_0_0] max-w-[622px] flex-col bg-[rgba(18,23,30,0.2)] border border-auth-border backdrop-blur-[6px] rounded-[40px] ${RIGHT_CARD_OVERFLOW_CLASS[rightCardOverflow]}`}
        >
          {children}
        </div>

      </div>
    </div>
  );
}
