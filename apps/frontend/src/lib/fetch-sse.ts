/**
 * Fetch-based SSE reader that supports Authorization headers.
 * Native EventSource doesn't allow custom headers — this is the workaround.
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
  });
}
