import { Suspense } from "react";
import { AuthRedirectGuard } from "../../components/auth/AuthRedirectGuard";

const AVATAR_COLORS = ["#f97316", "#ec4899", "#3b82f6", "#10b981", "#f59e0b"];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-auth-bg flex flex-col p-4 sm:p-6 lg:p-8 2xl:p-10 relative overflow-x-hidden">

      {/* Ambient glow — bottom left */}
      <div className="absolute bottom-0 left-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      {/* Ambient glow — bottom right */}
      <div className="absolute bottom-0 right-0 size-[511px] bg-auth-glow-teal blur-[200px] rounded-full pointer-events-none" />
      {/* Ambient glow — top right */}
      <div className="absolute top-16 right-20 size-[363px] bg-auth-glow-navy blur-[200px] rounded-full pointer-events-none" />

      {/* Card row */}
      <div className="flex flex-1 w-full gap-4 lg:gap-6 xl:gap-8 2xl:gap-[49px] relative z-10 max-w-[1360px] mx-auto">

        {/* ── Left card — brand panel ── */}
        <div className="hidden lg:flex flex-[689_0_0] max-w-[689px] flex-col justify-between relative overflow-hidden bg-[rgba(18,23,30,0.5)] border border-auth-border backdrop-blur-[6px] rounded-[40px] px-8 py-10 xl:px-10 xl:py-16 2xl:px-14 2xl:py-24">

          {/* Background image */}
          <div className="absolute inset-0 bg-[url(/lyftrr-bg-1.png)] bg-cover bg-center rounded-[40px] pointer-events-none" />
          {/* Left-fade overlay */}
          <div className="absolute inset-0 bg-[linear-gradient(270deg,rgba(8,10,11,0)_0%,var(--color-auth-bg)_100%)] rounded-[40px] pointer-events-none" />

          {/* Welcome to Lyftrr */}
          <div className="relative z-10">
            <p className="font-outfit font-normal text-xl xl:text-2xl 2xl:text-[30px] leading-tight text-auth-text">Welcome to</p>
            <p className="font-outfit font-bold text-xl xl:text-2xl 2xl:text-[30px] leading-tight brand-gradient-text">Lyftrr</p>
          </div>

          {/* Social proof block */}
          <div className="relative z-10 flex flex-col gap-5 xl:gap-6 2xl:gap-7">

            {/* Trustpilot */}
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-brand-green">★</span>
                <span className="font-outfit font-normal text-sm xl:text-[16px] text-auth-text">Trustpilot</span>
              </div>
              <div className="flex items-center gap-3 mb-1">
                <span className="font-outfit font-normal text-3xl xl:text-[40px] leading-none text-auth-text">4.8</span>
                <div className="flex gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <span key={i} className="text-brand-green">★</span>
                  ))}
                </div>
              </div>
              <p className="font-outfit font-normal text-sm xl:text-[16px] text-auth-muted">1,250+ reviews</p>
            </div>

            {/* Tagline */}
            <div>
              <p className="font-outfit font-semibold text-xl xl:text-2xl 2xl:text-[30px] leading-snug text-auth-text">
                Trusted by thousands of users
              </p>
              <p className="font-outfit font-normal text-sm xl:text-[16px] leading-relaxed text-auth-dim mt-2">
                Join a community that&apos;s already building better careers, together
              </p>
            </div>

            {/* Avatar stack */}
            <div className="inline-flex items-center gap-3 h-[54px] xl:h-[62px] bg-[linear-gradient(180deg,rgba(234,234,234,0.15)_0%,rgba(234,234,234,0.25)_100%)] backdrop-blur-sm rounded-2xl px-5 xl:pl-7 xl:pr-5 w-fit">
              <div className="flex">
                {AVATAR_COLORS.map((color, i) => (
                  <div
                    key={i}
                    className="size-7 xl:size-[34px] rounded-full border-[1.41px] border-auth-avatar-ring shrink-0"
                    style={{ background: color, marginLeft: i === 0 ? 0 : -8 }}
                  />
                ))}
              </div>
              <div>
                <p className="font-outfit text-sm font-bold text-white leading-5 m-0">20K+</p>
                <p className="font-outfit text-xs font-normal text-auth-faint leading-4 m-0">Users</p>
              </div>
            </div>

          </div>
        </div>

        {/* ── Right card — page content ── */}
        <div className="flex flex-[622_0_0] max-w-[622px] flex-col bg-[rgba(18,23,30,0.2)] border border-auth-border backdrop-blur-[6px] rounded-[40px] min-w-0">
          <Suspense>
            <AuthRedirectGuard />
            {children}
          </Suspense>
        </div>

      </div>
    </div>
  );
}
