/**
 * Reads the current Clerk session token from the browser-global Clerk instance.
 *
 * The backend authenticates by verified Bearer token (never a client-supplied
 * userId), so every API call from the browser must carry this.
 *
 * Note on timing: in Next.js, `useAuth().userId` is hydrated from the server
 * immediately, but the browser `window.Clerk` SDK loads a moment later. Code
 * that fires on mount (e.g. auto-submitting a page, loading a draft) can call
 * this before the session is ready. So we briefly poll for the session rather
 * than returning null straight away — otherwise the request goes out with no
 * Authorization header and the server (correctly) returns 401.
 */
export async function clerkBearer(): Promise<string | null> {
  type ClerkGlobal = {
    loaded?: boolean;
    session?: { getToken?: () => Promise<string | null> } | null;
  };
  try {
    for (let i = 0; i < 25; i++) {
      const clerk = (globalThis as { Clerk?: ClerkGlobal }).Clerk;
      if (clerk?.session?.getToken) {
        return (await clerk.session.getToken()) ?? null;
      }
      // Clerk has finished loading but there is no active session → signed out.
      if (clerk?.loaded && !clerk.session) return null;
      // Otherwise clerk-js is still hydrating — wait briefly and retry (~2s cap).
      await new Promise((r) => setTimeout(r, 80));
    }
    return null;
  } catch {
    return null;
  }
}
