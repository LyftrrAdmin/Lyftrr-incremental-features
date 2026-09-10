import Link from "next/link";
import { AnimateIn } from "../ui/AnimateIn";

export function CtaSection() {
  return (
    <section className="w-full bg-[var(--color-dash-section-bg)] py-20">
      <div className="mx-auto max-w-2xl px-6 text-center">
        <AnimateIn>
          <h2 className="mb-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Ready to see your trajectory?
          </h2>
          <p className="mb-8 text-[var(--color-dash-text-body)]">
            30 seconds to generate. Free to explore. No credit card required.
          </p>
          <Link
            href="/auth"
            className="btn-shimmer inline-flex items-center rounded-lg px-8 py-3.5 text-sm font-bold text-zinc-900 transition-opacity hover:opacity-90"
          >
            Get Started Free →
          </Link>
        </AnimateIn>
      </div>
    </section>
  );
}
