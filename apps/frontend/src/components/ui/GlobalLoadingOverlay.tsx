'use client';

import { useEffect, useRef, useState } from 'react';
import {
  beginGlobalRequest,
  endGlobalRequest,
  isGlobalLoading,
  subscribeGlobalLoading,
} from '@/lib/global-loading';

// Grace period before the overlay actually shows, so a call that resolves
// near-instantly (most of them) never flashes it on screen.
const SHOW_DELAY_MS = 150;

let fetchPatched = false;

// Temporarily excluded from the global loader: both SSE endpoints currently
// take ~15s to deliver their first byte in dev AND prod, traced to Cloudflare
// (the one layer common to both — dev's Caddy+VPS and prod's GCP Cloud Run
// stacks are otherwise unrelated) buffering the response until real data
// flows, not just headers. Counting these would show the loader for that
// entire ~15s on every page that opens one (dashboard load, trajectory
// generation) even though the page itself is fully interactive underneath.
// Remove this exclusion once the Cloudflare-side fix lands — tracked in
// drift-log.md.
const GLOBAL_LOADER_EXCLUDED_PATHS = ['/api/notifications/events', '/api/trajectory/events'];

function isExcludedFromGlobalLoader(input: RequestInfo | URL): boolean {
  const url = typeof input === 'string' || input instanceof URL ? input : input.url;
  const pathname = (() => {
    try {
      return new URL(url, window.location.origin).pathname;
    } catch {
      return String(url);
    }
  })();
  return GLOBAL_LOADER_EXCLUDED_PATHS.some((excluded) => pathname.endsWith(excluded));
}

/** Wraps window.fetch exactly once so every network call in the app — authedFetch,
 * raw fetch, an SSE connection's initial open — drives the shared counter in
 * lib/global-loading.ts, with zero per-call-site changes needed anywhere else.
 * Excludes the SSE endpoints in GLOBAL_LOADER_EXCLUDED_PATHS — see comment there. */
function patchFetchOnce() {
  if (fetchPatched || typeof window === 'undefined') return;
  fetchPatched = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    if (isExcludedFromGlobalLoader(args[0])) {
      return originalFetch(...args);
    }
    beginGlobalRequest();
    try {
      return await originalFetch(...args);
    } finally {
      endGlobalRequest();
    }
  };
}

/**
 * Mounted once in the root layout (D21): a single full-screen loading
 * overlay driven by every API call in the app, instead of each page building
 * its own local "Loading..." state with no strong visual signal for a long
 * wait. ON the instant any request starts, OFF the instant the last
 * in-flight request finishes.
 */
export function GlobalLoadingOverlay() {
  const [visible, setVisible] = useState(false);
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    patchFetchOnce();

    function clearShowTimer() {
      if (showTimerRef.current) {
        clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
    }

    function handleChange() {
      if (isGlobalLoading()) {
        if (!showTimerRef.current) {
          showTimerRef.current = setTimeout(() => setVisible(true), SHOW_DELAY_MS);
        }
      } else {
        clearShowTimer();
        setVisible(false);
      }
    }

    const unsubscribe = subscribeGlobalLoading(handleChange);
    handleChange();
    return () => {
      clearShowTimer();
      unsubscribe();
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading"
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 backdrop-blur-[1px]"
    >
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/25 border-t-white" />
    </div>
  );
}
