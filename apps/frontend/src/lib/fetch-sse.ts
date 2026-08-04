/**
 * Fetch-based SSE reader that supports Authorization headers.
 * Native EventSource doesn't allow custom headers — this is the workaround.
 *
 * Cancellation via `signal` is the intended way callers stop listening (e.g.
 * on unmount) — that's an expected, successful outcome, not a failure, so an
 * `AbortError` from either the underlying `fetch()` or the stream reader is
 * swallowed here rather than left to reject as an unhandled rejection.
 */
export function fetchSse(
  url: string,
  token: string,
  onMessage: (data: string) => void,
  signal: AbortSignal,
): Promise<void> {
  return fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  }).then((res) => {
    if (!res.ok || !res.body) return;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    function pump(): Promise<void> {
      return reader.read().then(({ done, value }) => {
        if (done) return;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            onMessage(line.slice(6));
          }
        }
        return pump();
      });
    }

    return pump();
  }).catch((err) => {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    if (signal.aborted) return;
    throw err;
  });
}
