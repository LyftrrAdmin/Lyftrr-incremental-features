import Link from "next/link";
import { NavAuthSection } from "./NavAuthSection";

export function LandingNav() {
  return (
    <nav className="animate-slide-down sticky top-0 z-50 flex items-center justify-between px-6 py-4 backdrop-blur-sm border-b border-white/5 bg-[var(--color-dash-header-bg)]/90">
      <Link href="/" className="shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-6 w-auto object-contain" />
      </Link>

      <div className="hidden items-center gap-8 text-sm font-medium text-[var(--color-dash-text-body)] md:flex">
        <Link href="#features" className="inline-flex items-center py-3 hover:text-white transition-colors">Discover</Link>
        <Link href="#features" className="inline-flex items-center py-3 hover:text-white transition-colors">For Lifters</Link>
        <Link href="#pricing" className="inline-flex items-center py-3 hover:text-white transition-colors">Pricing</Link>
      </div>

      <NavAuthSection />
    </nav>
  );
}
