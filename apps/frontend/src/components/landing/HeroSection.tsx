import Link from "next/link";

const STAGES = [
  { label: "Technical Depth", value: "Advanced",     filled: 4 },
  { label: "People Skills",   value: "Intermediate", filled: 3 },
  { label: "Management",      value: "Developing",   filled: 2 },
];

export function HeroSection() {
  return (
    <section className="relative w-full overflow-hidden px-6 py-20 lg:py-28">
      {/* Pulsing radial glow */}
      <div
        aria-hidden
        className="animate-glow-pulse pointer-events-none absolute -top-40 left-1/3 h-[600px] w-[600px] -translate-x-1/2 rounded-full bg-[var(--color-accent-cyan)]/8 blur-3xl"
      />

      <div className="mx-auto flex max-w-6xl flex-col items-start gap-12 lg:flex-row lg:items-center">
        {/* Left column — staggered reveal */}
        <div className="flex-1">
          <div
            className="animate-fade-up mb-5 inline-flex items-center gap-2 rounded-full border border-[var(--color-accent-cyan)]/30 bg-[var(--color-accent-cyan)]/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--color-accent-cyan)]"
            style={{ animationDelay: "0ms" }}
          >
            <span>⚡</span>
            <span>AI-Powered Career Growth · Built for India</span>
          </div>

          <h1
            className="animate-fade-up mb-5 text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-6xl"
            style={{ animationDelay: "100ms" }}
          >
            Your career trajectory,<br />
            answered in&nbsp;30 seconds.
          </h1>

          <p
            className="animate-fade-up mb-8 max-w-lg text-[1rem] leading-relaxed text-[var(--color-text-secondary)]"
            style={{ animationDelay: "200ms" }}
          >
            Stop Guessing. Stop Googling. Get a personalised, AI-generated career roadmap built on your skills, ambition, and India&apos;s real market data — then learn from the people who&apos;ve already made the leap.
          </p>

          {/* Stats row */}
          <div
            className="animate-fade-up mb-8 flex flex-wrap gap-8"
            style={{ animationDelay: "300ms" }}
          >
            {[
              { value: "94%",  label: "Match Accuracy" },
              { value: "3.2×", label: "Average ROI" },
              { value: "500+", label: "Verified Lifters" },
            ].map(({ value, label }) => (
              <div key={label}>
                <p className="text-3xl font-extrabold text-[var(--color-accent-cyan)]">{value}</p>
                <p className="mt-0.5 text-xs font-semibold uppercase tracking-widest text-[var(--color-text-muted)]">{label}</p>
              </div>
            ))}
          </div>

          {/* CTAs */}
          <div
            className="animate-fade-up flex flex-wrap items-center gap-4"
            style={{ animationDelay: "400ms" }}
          >
            <Link
              href="/auth"
              className="btn-shimmer rounded-lg px-6 py-3 text-sm font-bold text-[#121212] transition-opacity hover:opacity-90"
            >
              Get Started Free →
            </Link>
            <Link
              href="#pricing"
              className="rounded-lg border border-white/20 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/5"
            >
              See Pricing
            </Link>
          </div>

          {/* Trust badges */}
          <div
            className="animate-fade-up mt-6 flex flex-wrap gap-4 text-xs text-[var(--color-text-muted)]"
            style={{ animationDelay: "500ms" }}
          >
            <span>✓ 30-day money-back guarantee</span>
            <span>· No credit card required</span>
            <span>· DPDPA compliant</span>
          </div>
        </div>

        {/* Right column — card fades in then floats */}
        <div
          className="animate-fade-up w-full max-w-sm shrink-0 lg:max-w-md"
          style={{ animationDelay: "350ms" }}
        >
          <div className="animate-float rounded-2xl border border-white/10 bg-[var(--color-card)] p-5 shadow-2xl">
            {/* Card header */}
            <div className="mb-4 flex items-start justify-between">
              <div>
                <div className="mb-1 flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[var(--color-accent-cyan)]" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                    Trajectory Preview
                  </span>
                </div>
                <h3 className="text-base font-bold text-white">Engineering Manager Track</h3>
                <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                  Senior Software Engineer → Tech Lead → EM
                </p>
              </div>
              <div className="flex gap-0.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <span key={s} className="text-sm text-[var(--color-accent-gold)]">★</span>
                ))}
              </div>
            </div>

            {/* Animated progress bars */}
            <div className="space-y-4">
              {STAGES.map((stage, idx) => (
                <div key={stage.label}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--color-text-secondary)]">{stage.label}</span>
                    <span className="text-xs text-[var(--color-text-muted)]">{stage.value}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-elevated)]">
                    <div
                      className="animate-bar-expand h-full rounded-full bg-[var(--color-accent-cyan)]"
                      style={{
                        width: `${(stage.filled / 5) * 100}%`,
                        animationDelay: `${850 + idx * 180}ms`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* ROI callout */}
            <div
              className="animate-fade-up mt-4 rounded-lg bg-[var(--color-elevated)] px-4 py-3"
              style={{ animationDelay: "1300ms" }}
            >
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
