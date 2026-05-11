import { Suspense } from "react";
import { AuthRedirectGuard } from "../../components/auth/AuthRedirectGuard";
import { AuthPanel } from "../../components/auth/AuthPanel";

const STATS = [
  { value: "94%", label: "Match Accuracy" },
  { value: "3.2x", label: "ROI" },
  { value: "500+", label: "Lifters" },
];

const BADGES = ["30-day Guarantee", "Free Tier Available"];

export default function AuthPage() {
  return (
    <div className="flex min-h-screen">
      <AuthRedirectGuard />

      {/* Left panel — brand identity */}
      <div
        className="hidden lg:flex lg:w-[55%] flex-col items-center justify-center px-12 py-16"
        style={{ background: "linear-gradient(135deg, #0a1f2a 0%, #0e3848 45%, #0f3a4a 55%, #0a2030 100%)" }}
      >
        <div className="flex max-w-md flex-col items-center text-center gap-10">
          {/* Logo */}
          <div>
            <p className="text-5xl font-extrabold tracking-tight text-white">
              LYFTRR<sup className="text-base align-super font-semibold">™</sup>
            </p>
            <p className="mt-2 text-sm text-[var(--color-text-secondary)]">Your career, amplified.</p>
          </div>

          {/* Stats */}
          <div className="flex gap-12">
            {STATS.map(({ value, label }) => (
              <div key={label} className="flex flex-col items-center">
                <span className="text-3xl font-extrabold text-[var(--color-accent-cyan)]">{value}</span>
                <span className="mt-1 text-xs text-[var(--color-text-secondary)]">{label}</span>
              </div>
            ))}
          </div>

          {/* Pill badges */}
          <div className="flex gap-3">
            {BADGES.map((badge) => (
              <span
                key={badge}
                className="rounded-lg border border-white/20 px-5 py-2 text-xs font-medium text-[var(--color-text-secondary)]"
              >
                {badge}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel */}
      <Suspense>
        <AuthPanel />
      </Suspense>
    </div>
  );
}
