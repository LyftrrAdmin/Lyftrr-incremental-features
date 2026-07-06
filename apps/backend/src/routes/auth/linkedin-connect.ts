import { Router } from 'express';
import { eq } from 'drizzle-orm';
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
// for the frontend to navigate to. Returned as JSON (not a 302) because the caller must
// present a Clerk bearer token, which a plain browser navigation can't carry.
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

  const state = linkedinConnectStateStore.create(dbUserId);
  res.json({ url: buildLinkedInConnectAuthorizeUrl(state) });
});

// GET /api/auth/linkedin-connect/callback — LinkedIn redirects here directly (plain browser
// navigation, no Authorization header) once the user authorizes. Identity is recovered from
// the single-use `state` token minted by /start, not from a bearer token.
linkedinConnectRouter.get('/callback', async (req, res) => {
  const { code, state, error } = req.query;
  const redirectBase = `${config.FRONTEND_URL}/onboarding/lifter/step-1`;

  if (error || typeof code !== 'string' || typeof state !== 'string') {
    res.redirect(`${redirectBase}?linkedin=error`);
    return;
  }

  const dbUserId = linkedinConnectStateStore.consume(state);
  if (!dbUserId) {
    res.redirect(`${redirectBase}?linkedin=error`);
    return;
  }

  try {
    const { profileUrl } = await exchangeLinkedInConnectCode(code);
    const db = getDb();
    await db
      .insert(profiles)
      .values({ user_id: dbUserId, linkedin_url: profileUrl })
      .onConflictDoUpdate({ target: profiles.user_id, set: { linkedin_url: profileUrl } });
    res.redirect(`${redirectBase}?linkedin=connected`);
  } catch {
    res.redirect(`${redirectBase}?linkedin=error`);
  }
});
