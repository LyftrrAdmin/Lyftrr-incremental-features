'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { useUser } from '@/lib/clerk-react';
import { VerifyPhoneModal } from './VerifyPhoneModal';

// How long a dismissal holds before the reminder can reappear. Not permanent —
// this is a nudge, not a one-time toast, so it should resurface eventually if
// the user still hasn't verified.
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
const DISMISSED_AT_KEY = 'lyftrr_pending_phone_dismissed_at';

/**
 * Mounted app-wide (see app/layout.tsx). Nudges a user who started adding a
 * phone number at registration (RegisterPanel writes `unsafeMetadata.pending_phone`)
 * but closed the tab or otherwise abandoned the flow before verifying it — without
 * this, that intent only ever lived in a URL query param and vanished the moment
 * they navigated away, with no record anywhere that they'd started.
 *
 * Self-contained and self-guarding: renders nothing until there's an actual
 * unresolved pending phone, and never shows on /auth/* (already mid-flow there).
 */
export function PendingPhoneReminder() {
  const { isLoaded, isSignedIn, user } = useUser();
  const pathname = usePathname();
  // Lazy-init (not an effect): read once, on first render, never re-derived. Safe against
  // SSR/hydration mismatches despite reading a browser-only API — this component always
  // renders null until Clerk's own isLoaded flips true (well after hydration completes),
  // so `snoozed`'s value can never differ between what the server and the client painted.
  const [snoozed, setSnoozed] = useState(() => {
    try {
      const dismissedAt = Number(localStorage.getItem(DISMISSED_AT_KEY) ?? 0);
      return Date.now() - dismissedAt < SNOOZE_MS;
    } catch {
      return false;
    }
  });
  const [modalOpen, setModalOpen] = useState(false);

  if (!isLoaded || !isSignedIn || !user) return null;
  if (pathname?.startsWith('/auth')) return null;

  const pendingPhone = user.unsafeMetadata?.['pending_phone'];
  const hasPendingPhone = typeof pendingPhone === 'string' && !!pendingPhone;
  // Belt-and-suspenders against stale metadata (e.g. the backend's clear-on-success
  // call failed after a genuinely successful verification) — never nag about a
  // number that's actually already verified.
  const alreadyVerified = hasPendingPhone && user.phoneNumbers.some(
    (p) => p.phoneNumber === pendingPhone && p.verification?.status === 'verified',
  );

  function handleDismiss() {
    try {
      localStorage.setItem(DISMISSED_AT_KEY, String(Date.now()));
    } catch {
      /* per-viewer convenience only — fine if storage is unavailable */
    }
    setSnoozed(true);
  }

  return (
    <>
      {hasPendingPhone && !alreadyVerified && !snoozed && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-auth-btn px-4 py-3 text-center font-outfit text-sm text-white">
          <span>
            You started adding <span className="font-medium">{pendingPhone}</span> — verify it to enable phone sign-in.
          </span>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="rounded-[8px] bg-brand-green px-3 py-1 font-medium text-black transition-opacity hover:opacity-90"
          >
            Verify now
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            className="text-dash-text-faint underline-offset-2 hover:text-white hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}
      <VerifyPhoneModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialPhone={typeof pendingPhone === 'string' ? pendingPhone : undefined}
        onVerified={() => void user.reload()}
      />
    </>
  );
}
