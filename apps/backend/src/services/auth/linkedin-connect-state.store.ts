import crypto from 'crypto';

// In-memory store mapping a one-time LinkedIn-connect `state` token to the internal user id
// that initiated the connect flow. Needed because LinkedIn's redirect back to our callback is
// a plain browser navigation with no Authorization header — identity has to travel via `state`.
// Dev/test only — production: swap for a Redis SET with TTL, matching csrf-nonce.store.ts.
const TTL_MS = 10 * 60 * 1000;
const pending = new Map<string, { userId: string; createdAt: number }>();

setInterval(() => {
  const cutoff = Date.now() - TTL_MS;
  for (const [state, entry] of pending) {
    if (entry.createdAt < cutoff) pending.delete(state);
  }
}, 60_000);

export const linkedinConnectStateStore = {
  create(userId: string): string {
    const state = crypto.randomBytes(16).toString('hex');
    pending.set(state, { userId, createdAt: Date.now() });
    return state;
  },

  // Single-use: consumed on first read to prevent replay.
  consume(state: string): string | null {
    const entry = pending.get(state);
    if (!entry) return null;
    pending.delete(state);
    if (Date.now() - entry.createdAt > TTL_MS) return null;
    return entry.userId;
  },
};
