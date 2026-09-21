import crypto from 'crypto';
import { getRedisClient } from '../../lib/redis';

// Redis-backed (not an in-process Map) because /start and /callback can land on different
// backend instances once there's more than one behind a load balancer — an in-process store
// would only ever work by coincidence past a single instance. Matches the pattern csrf-nonce.store.ts
// documents but hasn't yet adopted.
const TTL_SECONDS = 10 * 60;
const KEY_PREFIX = 'linkedin-connect:state:';

// Atomic GET+DEL via Lua so two concurrent /callback hits for the same state can't both
// succeed (single-use, replay protection) — ioredis doesn't guarantee GETDEL across all
// Redis server versions we might run against.
const CONSUME_SCRIPT = `
local v = redis.call('GET', KEYS[1])
if v then redis.call('DEL', KEYS[1]) end
return v
`;

interface LinkedInConnectState {
  userId: string;
  redirectOrigin: string;
  // Set only for a native-app caller whose redirect_uri passed the allowlist check at /start —
  // when present, /callback hands the browser back to this deep link instead of the web origin.
  mobileRedirectUri?: string;
}

export const linkedinConnectStateStore = {
  // redirectOrigin: the frontend origin that initiated /start (validated against the CORS
  // allow-list there) — carried through so /callback sends the browser back to wherever the
  // user actually started the flow, instead of guessing at redirect time.
  async create(userId: string, redirectOrigin: string, mobileRedirectUri?: string): Promise<string> {
    const state = crypto.randomBytes(16).toString('hex');
    const entry: LinkedInConnectState = { userId, redirectOrigin, mobileRedirectUri };
    await getRedisClient().set(`${KEY_PREFIX}${state}`, JSON.stringify(entry), 'EX', TTL_SECONDS);
    return state;
  },

  // Single-use: consumed on first read to prevent replay.
  async consume(state: string): Promise<LinkedInConnectState | null> {
    const raw = await getRedisClient().eval(CONSUME_SCRIPT, 1, `${KEY_PREFIX}${state}`);
    if (typeof raw !== 'string') return null;
    return JSON.parse(raw) as LinkedInConnectState;
  },
};
