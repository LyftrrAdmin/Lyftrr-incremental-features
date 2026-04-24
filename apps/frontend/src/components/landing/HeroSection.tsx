import Link from "next/link";

export function HeroSection() {
  return (
    <section className="relative w-full overflow-hidden px-6 py-20 lg:py-28">
      {/* Radial glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/3 h-[600px] w-[600px] -translate-x-1/2 rounded-full bg-[var(--color-accent-cyan)]/8 blur-3xl"
      />

      <div className="mx-auto flex max-w-6xl flex-col items-start gap-12 lg:flex-row lg:items-center">
        {/* Left column */}
        <div className="flex-1">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[var(--color-accent-cyan)]/30 bg-[var(--color-accent-cyan)]/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--color-accent-cyan)]">
            <span>⚡</span>
            <span>AI-Powered Career Growth · Built for India</span>
          </div>

          <h1 className="mb-5 text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-6xl">
            Your career trajectory,<br />
            answered in&nbsp;30 seconds.
          </h1>

          <p className="mb-8 max-w-lg text-[1rem] leading-relaxed text-[var(--color-text-secondary)]">
            Stop Guessing. Stop Googling. Get a personalised, AI-generated career roadmap built on your skills, ambition, and India's real market data — then learn from the people who've already made the leap.
          </p>

          {/* Stats row */}
          <div className="mb-8 flex flex-wrap gap-8">
            <div>
              <p className="text-3xl font-extrabold text-[var(--color-accent-cyan)]">94%</p>
              <p className="mt-0.5 text-xs font-semibold uppercase tracking-widest text-[var(--color-text-muted)]">Match Accuracy</p>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-[var(--color-accent-cyan)]">3.2×</p>
              <p className="mt-0.5 text-xs font-semibold uppercase tracking-widest text-[var(--color-text-muted)]">Average ROI</p>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-[var(--color-accent-cyan)]">500+</p>
              <p className="mt-0.5 text-xs font-semibold uppercase tracking-widest text-[var(--color-text-muted)]">Verified Lifters</p>
            </div>
          </div>

          {/* CTAs */}
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/auth"
              className="rounded-lg bg-[var(--color-accent-cyan)] px-6 py-3 text-sm font-bold text-[#121212] hover:opacity-90 transition-opacity"
            >
              Get Started Free →
            </Link>
            <Link
              href="#pricing"
              className="rounded-lg border border-white/20 px-6 py-3 text-sm font-semibold text-white hover:bg-white/5 transition-colors"
            >
              See Pricing
            </Link>
          </div>

          {/* Trust badges */}
          <div className="mt-6 flex flex-wrap gap-4 text-xs text-[var(--color-text-muted)]">
            <span>✓ 30-day money-back guarantee</span>
            <span>· No credit card required</span>
            <span>· DPDPA compliant</span>
          </div>
        </div>

        {/* Right column — trajectory mockup */}
        <div className="w-full max-w-sm shrink-0 lg:max-w-md">
          <div className="rounded-2xl border border-white/10 bg-[var(--color-card)] p-5 shadow-2xl">
            {/* Card header */}
            <div className="mb-4 flex items-start justify-between">
              <div>
                <div className="mb-1 flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[var(--color-accent-cyan)]" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">Trajectory Preview</span>
                </div>
                <h3 className="text-base font-bold text-white">Engineering Manager Track</h3>
                <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">Senior Software Engineer → Tech Lead → EM</p>
              </div>
              <div className="flex gap-0.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <span key={s} className="text-[var(--color-accent-gold)] text-sm">★</span>
                ))}
              </div>
            </div>

            {/* Stages */}
            <div className="space-y-3">
              {[
                { label: "Technical Depth", value: "Advanced", filled: 4 },
                { label: "People Skills", value: "Intermediate", filled: 3 },
                { label: "Management", value: "Developing", filled: 2 },
              ].map((stage) => (
                <div key={stage.label}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--color-text-secondary)]">{stage.label}</span>
                    <span className="text-xs text-[var(--color-text-muted)]">{stage.value}</span>
                  </div>
                  <div className="flex gap-1">
                    {Array.from({ length: 5 }, (_, i) => (
                      <div
                        key={i}
                        className={[
                          "h-1.5 flex-1 rounded-full",
                          i < stage.filled
                            ? "bg-[var(--color-accent-cyan)]"
                            : "bg-[var(--color-elevated)]",
                        ].join(" ")}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* ROI callout */}
            <div className="mt-4 rounded-lg bg-[var(--color-elevated)] px-4 py-3">
              <p className="text-xs text-[var(--color-text-muted)]">Projected ROI</p>
              <p className="text-lg font-extrabold text-[var(--color-accent-cyan)]">₹24L → ₹52L</p>
              <p className="text-xs text-[var(--color-text-muted)]">within 18 months · 3 milestones</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
