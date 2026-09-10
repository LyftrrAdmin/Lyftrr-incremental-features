import Link from "next/link";
import { LandingNav } from "./LandingNav";
import { LandingFooter } from "./LandingFooter";

interface MarketingPageLayoutProps {
  eyebrow: string;
  title: string;
  intro: string;
  ctaHref?: string;
  ctaLabel?: string;
  children?: React.ReactNode;
}

// Shared shell for the standalone Product/Company footer pages (Discover,
// Rise, For a Riser, For a Lifter, Roadmap, and the Coming Soon pages) —
// public, unauthenticated, styled with the same dash-* tokens as the rest of
// the landing page (see LandingNav/HeroSection/FeaturesSection).
export function MarketingPageLayout({
  eyebrow,
  title,
  intro,
  ctaHref = "/auth",
  ctaLabel = "Get Started Free",
  children,
}: MarketingPageLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-dash-header-bg)]">
      <LandingNav />
      <main className="flex-1 px-6 py-20 lg:py-28">
        <div className="mx-auto flex max-w-3xl flex-col items-start gap-6">
          <p className="brand-gradient-text text-xs font-semibold uppercase tracking-widest">{eyebrow}</p>
          <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl">
            {title}
          </h1>
          <p className="max-w-xl text-[1rem] leading-relaxed text-[var(--color-dash-text-body)]">{intro}</p>
          {children}
          <Link
            href={ctaHref}
            className="btn-shimmer mt-4 rounded-lg px-6 py-3 text-sm font-bold text-zinc-900 transition-opacity hover:opacity-90"
          >
            {ctaLabel} →
          </Link>
        </div>
      </main>
      <LandingFooter />
    </div>
  );
}

export function FeatureList({ items }: { items: { icon: string; title: string; body: string }[] }) {
  return (
    <div className="grid w-full gap-4 sm:grid-cols-2">
      {items.map((item) => (
        <div
          key={item.title}
          className="rounded-2xl border border-[var(--color-dash-card-border)] bg-[var(--color-dash-card-bg)] p-5"
        >
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-dash-tag-teal-bg)] text-xl">
            {item.icon}
          </div>
          <h3 className="mb-1 text-[15px] font-bold text-white">{item.title}</h3>
          <p className="text-sm leading-relaxed text-[var(--color-dash-text-body)]">{item.body}</p>
        </div>
      ))}
    </div>
  );
}
