import { clerkBearer } from '@/lib/clerk-token';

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
 */
export async function authedFetch(
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = await clerkBearer();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}
