// Site-wide AI-generation compliance notice. Fixed (not in normal document
// flow) so it renders above full-viewport overlay screens (e.g. TwoPanelShell's
// `variant="overlay"` onboarding pages, which are `fixed inset-0`) without
// needing to be threaded into every nested layout individually. The bottom
// offset clears BottomNav.tsx's 68px mobile nav bar (also fixed-bottom,
// `lg:hidden`) so the two never overlap on small screens.
export function AiDisclosureFooter() {
  return (
    <footer
      className="fixed inset-x-0 bottom-[68px] lg:bottom-0 z-[55] flex justify-center px-4 py-1.5 bg-surface-2/90 backdrop-blur-sm border-t border-divider"
    >
      <p className="font-urbanist text-[11px] leading-snug text-text-muted text-center m-0 max-w-[900px]">
        LYFTRR uses AI to generate personalized career trajectories and recommendations. AI-generated content may be inaccurate — always use your own judgment.
      </p>
    </footer>
  );
}
