import Link from "next/link";

export function LandingNav() {
  return (
    <nav className="animate-slide-down sticky top-0 z-50 flex items-center justify-between px-6 py-4 backdrop-blur-sm border-b border-white/5 bg-[var(--color-base)]/90">
      <Link href="/" className="text-lg font-extrabold tracking-tight text-[var(--color-accent-cyan)]">
        LYFTRR™
      </Link>

      <div className="hidden items-center gap-8 text-sm font-medium text-[var(--color-text-secondary)] md:flex">
        <Link href="#features" className="hover:text-white transition-colors">Discover</Link>
        <Link href="#features" className="hover:text-white transition-colors">For Lifters</Link>
        <Link href="#pricing" className="hover:text-white transition-colors">Pricing</Link>
        <Link href="/sign-in" className="hover:text-white transition-colors">Sign In</Link>
      </div>

      <Link
        href="/auth"
        className="rounded-lg bg-[var(--color-accent-cyan)] px-4 py-2 text-sm font-semibold text-[#121212] hover:opacity-90 transition-opacity"
      >
        Get Started
      </Link>
    </nav>
  );
}
