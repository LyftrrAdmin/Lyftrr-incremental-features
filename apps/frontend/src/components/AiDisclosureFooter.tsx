'use client';

import { useEffect, useRef } from 'react';

// Site-wide AI-generation compliance notice. Fixed (not in normal document
// flow) so it renders above full-viewport overlay screens (e.g. TwoPanelShell's
// `variant="overlay"` onboarding pages, which are `fixed inset-0`) without
// needing to be threaded into every nested layout individually.
//
// The text wraps to a variable number of lines depending on viewport width,
// so this measures its own rendered height and publishes it as a CSS
// variable — `<body>` reads that to reserve exactly enough space, instead of
// a layer downstream guessing a fixed height that can fall short and let the
// footer overlap in-flow content.
export function AiDisclosureFooter() {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const setHeight = () => {
      document.documentElement.style.setProperty('--ai-disclosure-footer-height', `${el.offsetHeight}px`);
    };

    setHeight();
    const observer = new ResizeObserver(setHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <footer
      ref={ref}
      className="fixed inset-x-0 bottom-0 z-[55] flex justify-center px-4 py-1.5 bg-surface-2/90 backdrop-blur-sm border-t border-divider"
    >
      <p className="font-urbanist text-[11px] leading-snug text-text-muted text-center m-0 max-w-[900px]">
        LYFTRR uses AI to generate personalized career trajectories and recommendations. AI-generated content may be inaccurate — always use your own judgment.
      </p>
    </footer>
  );
}
