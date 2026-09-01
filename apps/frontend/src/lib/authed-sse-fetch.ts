/**
 * A `fetch` override for `@microsoft/fetch-event-source` that fetches a
 * fresh Clerk token on every actual HTTP attempt — including the library's
 * own internal reconnects — instead of baking a token into a static
 * `headers` object once at call time.
 *
 * Baking the token into `headers` was the bug: Clerk session tokens are
 * short-lived by design, and `fetchEventSource`'s built-in reconnect reuses
 * whatever `headers` it was first given, so once the token expired every
 * subsequent reconnect attempt also 401'd — forever, since there's no other
 * backstop for this connection (see the callers' own comments on why). Live
 * network capture confirmed 100+ consecutive 401s in a row, continuing even
 * after Clerk had already refreshed its own session token elsewhere on the
 * page, because this connection never asked for a fresh one.
 */
export function createAuthedSseFetch(
  getToken: () => Promise<string | null>,
): typeof fetch {
  return async (input, init) => {
    let token: string | null = null;
    try {
      token = await getToken();
    } catch {
      /* request just won't authenticate */
    }
    const headers = new Headers(init?.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };
}
