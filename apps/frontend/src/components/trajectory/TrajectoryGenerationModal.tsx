'use client';

// Shown while paths are generating (first-ever generation, or the fresh
// regeneration triggered by resolving a Reality Check with "Nearer Goal,
// Faster"), and reused as-is (via `title`/`message`) for any other
// long-running trajectory job with the same "full-screen, spinning, stay
// mounted until an authoritative signal ends it" shape — e.g.
// trajectory/refine's submit step. Purely presentational — the caller
// decides when to mount/unmount it and what stage-appropriate copy to show.
//
// `slow`/`stale` are informational only (useTrajectoryPathGeneration's
// isSlow/isStale) — they swap in a reassurance line without ever implying
// failure; the modal stays mounted and spinning underneath exactly as before,
// for as long as it takes (DRIFT-061).
export function TrajectoryGenerationModal({
  title = 'Trajectory Generation',
  message = 'Matching profile against 200+ curated career paths...',
  slow = false,
  stale = false,
}: {
  title?: string;
  message?: string;
  slow?: boolean;
  stale?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trajectory-generation-modal-title"
    >
      <div className="flex w-full max-w-[438px] flex-col items-center gap-2 rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-8 py-10 text-center shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)]">
        <div className="mb-2 flex h-[70px] w-[70px] items-center justify-center rounded-full bg-dash-modal-row-bg">
          <svg
            className="h-9 w-9 animate-spin text-brand-green"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden
          >
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </div>
        <h2 id="trajectory-generation-modal-title" className="font-outfit text-[18px] font-semibold text-dash-text-heading">
          {title}
        </h2>
        <p className="font-outfit text-[14px] font-light text-dash-filter-label">
          {message}
        </p>
        {stale ? (
          <p className="font-outfit text-[13px] font-light text-dash-text-faint">
            This is taking unusually long — we&apos;re still on it, feel free to check back later.
          </p>
        ) : (
          slow && (
            <p className="font-outfit text-[13px] font-light text-dash-text-faint">
              This is taking a little longer than usual — still working on it, hang tight.
            </p>
          )
        )}
      </div>
    </div>
  );
}
