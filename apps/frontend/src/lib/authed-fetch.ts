import { clerkBearer } from '@/lib/clerk-token';
import { SESSION_REFRESH_HEADER } from '@lyftrr/constants';

/**
 * `fetch` that attaches the current Clerk session token as a Bearer header.
 *
 * The token is fetched per call via `clerkBearer()` — Clerk session tokens are
 * short-lived (~60s) and `getToken()` returns a cached one if still valid or
 * transparently refreshes it. This is why we resolve it per request rather than
 * storing and reusing a single token (which would expire and 401).
 *
 * Headers passed in `init` are preserved; `Content-Type` is left to the caller
 * (omit it for `FormData` so the browser sets the multipart boundary).
 *
 * Also the one place that watches for SESSION_REFRESH_HEADER: the backend sets it
 * on any response where it just changed the calling user's Clerk metadata, and this
 * reloads the session before returning — so every onboarding/payment/plan flow gets
 * fresh publicMetadata for free, with no individual call site having to remember to
 * reload itself. Awaited before the response is returned, so by the time the caller's
 * own code continues (e.g. a redirect decision right after), the session is current.
 */
export async function authedFetch(
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = await clerkBearer();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(input, { ...init, headers });

  if (response.headers.get(SESSION_REFRESH_HEADER)) {
    const clerk = (globalThis as { Clerk?: { session?: { reload?: () => Promise<unknown> } } }).Clerk;
    await clerk?.session?.reload?.();
  }

  return response;
}
