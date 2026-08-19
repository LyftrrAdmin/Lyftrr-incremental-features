'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth, useClerk } from '@/lib/clerk-react';

// 30 minutes total inactivity budget. Warning fires at the 29-minute mark,
// leaving a 60s countdown before sign-out — so the full idle window is
// IDLE_WARNING_MS + WARNING_COUNTDOWN_MS = 30 minutes.
const IDLE_WARNING_MS = 29 * 60 * 1000;
const WARNING_COUNTDOWN_SECONDS = 60;

// Real user-interaction signals only — never a timer tick or re-render.
const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = [
  'mousemove',
  'mousedown',
  'keydown',
  'touchstart',
  'scroll',
  'wheel',
];

/**
 * Mounted once at the root layout (inside ClerkProvider). No-ops entirely
 * when the user isn't signed in. After 29 minutes with no genuine user
 * activity, shows a "Still there?" warning with a 60s countdown; any
 * activity — or clicking "Stay signed in" — cancels the countdown and
 * resets the idle timer. If the countdown reaches zero, signs the user
 * out via Clerk and redirects to /auth.
 */
export function IdleTimeoutGuard() {
  const { isSignedIn } = useAuth();
  const { signOut } = useClerk();

  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearAllTimers = useCallback(() => {
    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }, []);

  const handleSignOut = useCallback(() => {
    clearAllTimers();
    void signOut({ redirectUrl: '/auth' });
  }, [clearAllTimers, signOut]);

  const startCountdown = useCallback(() => {
    setSecondsLeft(WARNING_COUNTDOWN_SECONDS);
    countdownIntervalRef.current = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          // Countdown reached zero with no action taken — sign out now.
          if (countdownIntervalRef.current) {
            clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
          }
          handleSignOut();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [handleSignOut]);

  const resetIdleTimer = useCallback(() => {
    clearAllTimers();
    setSecondsLeft(null);
    warningTimerRef.current = setTimeout(startCountdown, IDLE_WARNING_MS);
  }, [clearAllTimers, startCountdown]);

  const handleStaySignedIn = useCallback(() => {
    resetIdleTimer();
  }, [resetIdleTimer]);

  useEffect(() => {
    if (!isSignedIn) {
      clearAllTimers();
      setSecondsLeft(null);
      return;
    }

    resetIdleTimer();

    // Any genuine activity while the warning is already showing also
    // counts as "still there" and cancels the countdown — not just the
    // explicit button.
    const onActivity = () => {
      resetIdleTimer();
    };

    ACTIVITY_EVENTS.forEach((eventName) => {
      window.addEventListener(eventName, onActivity, { passive: true });
    });

    return () => {
      ACTIVITY_EVENTS.forEach((eventName) => {
        window.removeEventListener(eventName, onActivity);
      });
      clearAllTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resetIdleTimer intentionally re-runs the effect only on sign-in state change, not on every recreation
  }, [isSignedIn]);

  if (!isSignedIn || secondsLeft === null) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="w-full max-w-sm rounded-[20px] bg-dash-card-bg p-6 text-center">
        <h3 className="font-outfit text-lg font-semibold text-white">Still there?</h3>
        <p className="mt-2 font-urbanist text-sm text-dash-text-faint">
          You&apos;ll be signed out in {secondsLeft}s due to inactivity.
        </p>
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={handleStaySignedIn}
            className="rounded-[10px] bg-dash-primary-btn-bg px-6 py-2.5 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            Stay signed in
          </button>
        </div>
      </div>
    </div>
  );
}
