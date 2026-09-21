import { Router } from 'express';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { getDb } from '../../db';
import { users, profiles } from '../../db/schema';
import { verifiedClerkUserId } from '../../lib/clerk-auth';
import { config } from '../../config';
import { linkedinConnectStateStore } from '../../services/auth/linkedin-connect-state.store';
import {
  buildLinkedInConnectAuthorizeUrl,
  exchangeLinkedInConnectCode,
} from '../../services/auth/linkedin-profile.service';

export const linkedinConnectRouter = Router();

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'linkedin-connect' },
});

// Same allow-list index.ts's CORS check uses — duplicated here (not imported from index.ts)
// to avoid a circular import, since index.ts is what mounts this router.
const ALLOWED_ORIGINS = config.FRONTEND_URL.split(',').map((o) => o.trim());

// Native app deep links allowed as a /start redirect_uri — see config.ts's comment for why an
// unrecognized value is rejected outright instead of silently falling back to the web redirect.
const ALLOWED_MOBILE_REDIRECTS = config.MOBILE_APP_REDIRECT_ALLOWLIST.split(',').map((o) => o.trim());

async function resolveDbUserIdFromClerkId(clerkUserId: string): Promise<string | null> {
  const db = getDb();
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.clerk_id, clerkUserId))
    .limit(1);
  return row?.id ?? null;
}

// GET /api/auth/linkedin-connect/status — authenticated; does this user already have a
// LinkedIn profile URL saved (from a prior successful connect)?
linkedinConnectRouter.get('/status', async (req, res) => {
  const clerkUserId = await verifiedClerkUserId(req);
  if (!clerkUserId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  const dbUserId = await resolveDbUserIdFromClerkId(clerkUserId);
  if (!dbUserId) {
    res.status(404).json({ error: 'user_not_found' });
    return;
  }

  const db = getDb();
  const [row] = await db
    .select({ linkedin_url: profiles.linkedin_url })
    .from(profiles)
    .where(eq(profiles.user_id, dbUserId))
    .limit(1);

  res.json({ linkedin_url: row?.linkedin_url ?? null });
});

// GET /api/auth/linkedin-connect/start — authenticated; returns the LinkedIn authorize URL
// for the caller to navigate to. Returned as JSON (not a 302) because the caller must
// present a Clerk bearer token, which a plain browser navigation can't carry.
//
// ?redirect_uri= (optional): a native app deep link to hand back to instead of the web app —
// used by the mobile client, whose in-app browser has no Origin header of its own to resolve a
// web redirect from. Must match ALLOWED_MOBILE_REDIRECTS exactly; anything else is a 400, not a
// silent fallback to web behavior, so a misconfigured mobile build fails loudly. Omitted
// entirely, /start behaves exactly as it did before this param existed.
linkedinConnectRouter.get('/start', async (req, res) => {
  const clerkUserId = await verifiedClerkUserId(req);
  if (!clerkUserId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  const dbUserId = await resolveDbUserIdFromClerkId(clerkUserId);
  if (!dbUserId) {
    res.status(404).json({ error: 'user_not_found' });
    return;
  }
  if (!config.LINKEDIN_CLIENT_ID || !config.LINKEDIN_REDIRECT_URI) {
    res.status(503).json({ error: 'linkedin_connect_not_configured' });
    return;
  }

  const requestedRedirectUri = req.query['redirect_uri'];
  let mobileRedirectUri: string | undefined;
  if (requestedRedirectUri !== undefined) {
    if (typeof requestedRedirectUri !== 'string' || !ALLOWED_MOBILE_REDIRECTS.includes(requestedRedirectUri)) {
      res.status(400).json({ error: 'invalid_redirect_uri' });
      return;
    }
    mobileRedirectUri = requestedRedirectUri;
  }

  // The frontend calls /start via fetch, so this is a real browser-set Origin header —
  // trustworthy, unlike anything we'd read off the /callback request (see below). A native
  // caller has no Origin header at all; that's fine, redirectOrigin is only used as the web
  // fallback and is ignored once mobileRedirectUri is set.
  const origin = req.headers.origin;
  const redirectOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];

  const state = await linkedinConnectStateStore.create(dbUserId, redirectOrigin, mobileRedirectUri);
  res.json({ url: buildLinkedInConnectAuthorizeUrl(state) });
});

// GET /api/auth/linkedin-connect/callback — LinkedIn redirects here directly (plain browser
// navigation, no Authorization header) once the user authorizes. Identity is recovered from
// the single-use `state` token minted by /start, not from a bearer token.
linkedinConnectRouter.get('/callback', async (req, res) => {
  const { code, state, error } = req.query;
  // Fallback only for the two branches below where we don't have a validated origin yet
  // (LinkedIn's redirect here carries no usable Origin header of its own to fall back on).
  const fallbackRedirectBase = `${ALLOWED_ORIGINS[0]}/onboarding/lifter/step-1`;

  if (error || typeof code !== 'string' || typeof state !== 'string') {
    log.error({
      event: 'linkedin_callback_rejected',
      linkedinError: error,
      linkedinErrorDescription: req.query['error_description'],
      hasCode: typeof code === 'string',
      hasState: typeof state === 'string',
    });
    res.redirect(`${fallbackRedirectBase}?linkedin=error`);
    return;
  }

  const entry = await linkedinConnectStateStore.consume(state);
  if (!entry) {
    log.error({ event: 'linkedin_callback_state_invalid_or_expired' });
    res.redirect(`${fallbackRedirectBase}?linkedin=error`);
    return;
  }

  // A native caller gets sent straight back to its deep link — appending a web app path to it
  // would be meaningless. Web behavior (append /onboarding/lifter/step-1) is unchanged.
  const redirectBase = entry.mobileRedirectUri ?? `${entry.redirectOrigin}/onboarding/lifter/step-1`;

  try {
    const { profileUrl } = await exchangeLinkedInConnectCode(code);
    const db = getDb();
    await db
      .insert(profiles)
      .values({ user_id: entry.userId, linkedin_url: profileUrl })
      .onConflictDoUpdate({ target: profiles.user_id, set: { linkedin_url: profileUrl } });
    res.redirect(`${redirectBase}?linkedin=connected`);
  } catch (err) {
    log.error({
      event: 'linkedin_callback_exchange_failed',
      err: err instanceof Error ? { message: err.message, stack: err.stack } : String(err),
    });
    res.redirect(`${redirectBase}?linkedin=error`);
  }
});
