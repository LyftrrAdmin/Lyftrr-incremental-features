import Link from "next/link";
import { OAuthProviderList } from "../../components/auth/OAuthProviderList";
import { AuthRedirectGuard } from "../../components/auth/AuthRedirectGuard";

export default function AuthPage() {
  return (
    <div className="flex min-h-screen">
      <AuthRedirectGuard />
      {/* Left panel — brand identity */}
      <div className="hidden flex-col items-center justify-center bg-[var(--color-base)] px-12 py-16 lg:flex lg:w-[55%]">
        <div className="flex max-w-md flex-col items-center text-center">
          {/* Logo */}
          <Link href="/" className="mb-2 text-4xl font-extrabold tracking-tight text-[var(--color-accent-cyan)]">
            LYFTRR
          </Link>
          <p className="mb-12 text-sm text-[var(--color-text-secondary)]">We Lift. You Rise.</p>

          {/* Headline */}
          <h1 className="mb-4 text-3xl font-extrabold leading-tight tracking-tight text-white">
            Your AI-Powered<br />Career Growth Partner
          </h1>
          <p className="mb-10 text-[1rem] leading-relaxed text-[var(--color-text-secondary)]">
            Built for ambitious Indian professionals ready to accelerate their career trajectory with AI-matched mentors.
          </p>

          {/* Trust badges */}
          <div className="flex flex-wrap justify-center gap-3">
            {["INR Pricing", "Verified Mentors", "7-day Guarantee"].map((badge) => (
              <span
                key={badge}
                className="rounded-full border border-white/15 px-4 py-1.5 text-xs font-medium text-[var(--color-text-secondary)]"
              >
                {badge}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel — auth form */}
      <div className="flex flex-1 flex-col items-center justify-center bg-[var(--color-card)] px-8 py-16 lg:w-[45%]">
        <div className="w-full max-w-sm">
          {/* Mobile logo */}
          <div className="mb-8 flex flex-col items-center lg:hidden">
            <Link href="/" className="text-2xl font-extrabold tracking-tight text-[var(--color-accent-cyan)]">
              LYFTRR
            </Link>
          </div>

          <h2 className="mb-1.5 text-2xl font-extrabold tracking-tight text-white">
            Create your account
          </h2>
          <p className="mb-8 text-sm text-[var(--color-text-secondary)]">
            Start building your career trajectory in 5 minutes
          </p>

          <OAuthProviderList />

          {/* Legal */}
          <p className="mt-6 text-xs leading-relaxed text-[var(--color-text-muted)]">
            By continuing, you agree to our{" "}
            <Link href="#" className="underline hover:text-white transition-colors">Terms of Service</Link>
            {" "}and{" "}
            <Link href="#" className="underline hover:text-white transition-colors">Privacy Policy</Link>.
          </p>

          {/* Divider */}
          <div className="my-6 border-t border-white/10" />

          {/* Log In */}
          <p className="mb-3 text-center text-sm text-[var(--color-text-secondary)]">
            Already have an account?
          </p>
          <Link
            href="/sign-in"
            className="block w-full rounded-xl border border-[var(--color-accent-cyan)] py-3 text-center text-sm font-semibold text-[var(--color-accent-cyan)] hover:bg-[var(--color-accent-cyan)]/10 transition-colors"
          >
            Log In
          </Link>
        </div>
      </div>
    </div>
  );
}
