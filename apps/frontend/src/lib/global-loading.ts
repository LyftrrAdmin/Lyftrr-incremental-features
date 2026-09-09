// Single global in-flight-request counter, fed by every `fetch()` call in the
// app (see GlobalLoadingOverlay, which patches window.fetch once). Loading is
// ON while count > 0 and OFF the instant it drops back to 0 — a single
// ON/OFF signal shared by every request, not a per-call-site spinner (D21:
// a long, silent wait on one screen reads as a frozen tab to a tester).
let count = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function beginGlobalRequest(): void {
  count += 1;
  if (count === 1) emit();
}

export function endGlobalRequest(): void {
  count = Math.max(0, count - 1);
  if (count === 0) emit();
}

export function isGlobalLoading(): boolean {
  return count > 0;
}

export function subscribeGlobalLoading(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
