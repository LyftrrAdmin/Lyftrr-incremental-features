// The left brand panel — looping background video with a left-fade gradient
// and a bottom-anchored "Welcome to LYFTRR" welcome message. Shared by /auth,
// Lifter onboarding, Riser onboarding, and role selection (all via
// TwoPanelShell). Video compressed from the 1280x720/6.1MB source down to
// 640x360 H.264 (~1MB) + VP9 WebM (~715KB), audio stripped (rendered muted
// anyway) — see apps/frontend/public/videos/.
export function BrandPanel() {
  return (
    <div className="hidden lg:flex flex-[689_0_0] max-w-[689px] flex-col justify-end relative overflow-hidden border border-auth-border rounded-[40px]">

      {/* Background video */}
      <video
        autoPlay
        muted
        loop
        playsInline
        poster="/videos/brand-panel-loop.jpg"
        className="absolute inset-0 h-full w-full object-cover rounded-[40px]"
      >
        <source src="/videos/brand-panel-loop.webm" type="video/webm" />
        <source src="/videos/brand-panel-loop.mp4" type="video/mp4" />
      </video>

      {/* Left-fade overlay, for text legibility over the video */}
      <div className="absolute inset-0 bg-[linear-gradient(270deg,rgba(8,10,11,0)_0%,var(--color-auth-bg)_100%)] rounded-[40px] pointer-events-none" />

      {/* Welcome to LYFTRR */}
      <div className="relative z-10 px-8 py-10 xl:px-10 xl:py-16 2xl:px-14 2xl:py-24">
        <div className="flex items-center gap-2 mb-3">
          <span className="font-outfit font-semibold text-xl xl:text-2xl 2xl:text-[30px] leading-tight text-auth-text">
            Welcome to
          </span>
          <span className="inline-flex items-center gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/lyftrr-logo.png" alt="" className="h-5 w-5 xl:h-6 xl:w-6 2xl:h-7 2xl:w-7 object-contain" aria-hidden />
            <span className="font-outfit font-bold text-xl xl:text-2xl 2xl:text-[30px] leading-tight text-white">
              LYFTRR<sup className="text-[0.5em]">™</sup>
            </span>
          </span>
        </div>
        <p className="font-outfit font-normal text-[16px] xl:text-lg 2xl:text-[20px] leading-relaxed text-auth-text max-w-[438px]">
          Where ambition meets guidance. Build your trajectory, learn from experts, and unlock your next opportunity.
        </p>
      </div>
    </div>
  );
}
