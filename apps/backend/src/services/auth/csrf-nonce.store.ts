// In-memory CSRF nonce store for dev/test.
// Production: swap this for a Redis SET with TTL (30-minute window).
// Nonces are single-use: consumed on first validation to prevent replay attacks.

const consumed = new Set<string>();

export const csrfNonceStore = {
  validate(nonce: string): boolean {
    if (consumed.has(nonce)) return false;
    consumed.add(nonce);
    return true;
  },

  // Test helper — clears all consumed nonces between test runs
  _reset(): void {
    consumed.clear();
  },
};
