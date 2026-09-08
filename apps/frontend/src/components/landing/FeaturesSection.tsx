import { AnimateIn } from "../ui/AnimateIn";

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
    <section id="features" className="w-full bg-[var(--color-dash-section-bg)] py-20">
      <div className="mx-auto max-w-6xl px-6">
        {/* Section header */}
        <AnimateIn className="mb-12 text-center">
          <p className="brand-gradient-text mb-3 text-xs font-bold uppercase tracking-widest">
            Why LYFTRR
          </p>
          <h2 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Career advice that&apos;s specific,<br className="hidden sm:block" /> measurable, and yours.
          </h2>
        </AnimateIn>

        {/* Feature cards */}
        <div className="grid gap-6 sm:grid-cols-3">
          {FEATURES.map((f, i) => (
            <AnimateIn key={f.title} delay={i * 120}>
              <div className="group h-full rounded-2xl border border-[var(--color-dash-card-border)] bg-[var(--color-dash-card-bg)] p-6 transition-all duration-300 hover:-translate-y-2 hover:border-[var(--color-brand-cyan)]/30 hover:shadow-[0_8px_32px_rgba(11,155,193,0.12)]">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--color-dash-tag-teal-bg)] text-2xl transition-transform duration-300 group-hover:scale-110">
                  {f.icon}
                </div>
                <h3 className="mb-2 text-[16px] font-bold text-white">{f.title}</h3>
                <p className="text-sm leading-relaxed text-[var(--color-dash-text-body)]">{f.body}</p>
              </div>
            </AnimateIn>
          ))}
        </div>
      </div>
    </section>
  );
}
