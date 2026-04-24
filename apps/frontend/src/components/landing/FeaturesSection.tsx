const FEATURES = [
  {
    icon: "⚡",
    title: "AI trajectories in 30 seconds.",
    body: "Tell us your current role and ambition. Our AI analyses 500+ real career paths to generate 3–4 personalised trajectories with match %, timeline, and measurable ROI.",
  },
  {
    icon: "⭐",
    title: "Learn from verified Lifters.",
    body: "Get 1:1 mentorship from senior professionals who've made the moves you want to make — LinkedIn-verified experience. Operate more earnings, incomparable pricing.",
  },
  {
    icon: "₹",
    title: "ROI measured in INR, not abstractions.",
    body: "We benchmark real salary projections in rupees and timeline in months. See exactly what to work on, track your progress, and adjust as life changes.",
  },
];

export function FeaturesSection() {
  return (
    <section id="features" className="w-full bg-[var(--color-card)] py-20">
      <div className="mx-auto max-w-6xl px-6">
        {/* Section header */}
        <div className="mb-12 text-center">
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-[var(--color-accent-cyan)]">
            Why LYFTRR
          </p>
          <h2 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Career advice that&apos;s specific,<br className="hidden sm:block" /> measurable, and yours.
          </h2>
        </div>

        {/* Feature cards */}
        <div className="grid gap-6 sm:grid-cols-3">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="rounded-2xl border border-white/8 bg-[var(--color-elevated)] p-6"
            >
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--color-accent-cyan)]/10 text-2xl">
                {f.icon}
              </div>
              <h3 className="mb-2 text-base font-bold text-white">{f.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">{f.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
