'use client';

import { useEffect } from 'react';

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

interface SuccessDialogProps {
  title: string;
  message: string;
  onDismiss: () => void;
  /** Auto-dismiss delay in ms — set 0 to disable and require an explicit close. */
  durationMs?: number;
}

/** Centered success confirmation — the "Payout Method Added" / "Primary
 * Method Changed!" style toast (dark card over a dimmed backdrop, auto-
 * dismisses, dismissible early via the close button). */
export function SuccessDialog({ title, message, onDismiss, durationMs = 3000 }: SuccessDialogProps) {
  useEffect(() => {
    if (!durationMs) return;
    const t = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(t);
  }, [onDismiss, durationMs]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="relative w-full max-w-sm rounded-[20px] bg-dash-card-bg p-8 text-center">
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="absolute right-4 top-4 text-dash-text-quiet transition-colors hover:text-auth-text"
        >
          <CloseIcon className="h-5 w-5" />
        </button>
        <h3 className="font-outfit text-lg font-semibold text-white">{title}</h3>
        <p className="mt-2 font-urbanist text-sm text-dash-text-faint">{message}</p>
      </div>
    </div>
  );
}
