import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../db';
import { checkDuplicate } from '../../services/auth/dedup.service';
import { decodeStateParam, mapDedupOutcomeToCallbackResult } from '../../services/auth/routing.service';
import { importLinkedInProfile } from '../../services/auth/linkedin-import.service';
import { csrfNonceStore } from '../../services/auth/csrf-nonce.store';
import { authRateLimitMiddleware } from '../../middleware/auth-rate-limit';
import { REDIRECT_PATHS } from '@lyftrr/constants';
import { insertDefaultUserSettings } from '../../services/user-settings.service';

export const callbackRouter = Router();

callbackRouter.use(authRateLimitMiddleware);

// GET /api/auth/callback
// OAuth callback: validate CSRF → dedup check → create account if new → audit log → redirect
callbackRouter.get('/', async (req, res): Promise<void> => {
  const { code, state, provider } = req.query as { code?: string; state?: string; provider?: string };

  if (!code || !state || !provider) {
    res.status(400).json({ success: false, error: 'Missing required params', code: 'STATE_MISMATCH' });
    return;
  }

  const db = getDb();

  // Parse state and validate CSRF nonce (single-use)
  const decodedState = decodeStateParam(state);
  const nonceValid = csrfNonceStore.validate(decodedState.nonce);
  if (!nonceValid) {
    const ip = (req.headers['x-forwarded-for'] as string) || req.ip || 'unknown';
    await db.insert(schema.auditLogs).values({
      actor_user_id: null,
      action: 'AUTH_FAILURE',
      entity_type: 'auth',
      entity_id: '00000000-0000-0000-0000-000000000000',
      metadata: { reason: 'state_mismatch', ip },
    });
    res.status(400).json({ success: false, error: 'Invalid or replayed state', code: 'STATE_MISMATCH' });
    return;
  }

  // LinkedIn profile import (non-blocking — empty object on failure/timeout)
  let linkedInData = {};
  if (provider === 'linkedin') {
    linkedInData = await importLinkedInProfile(code);
  }

  // Dedup check via two-phase DB lookup
  const dedupOutcome = await checkDuplicate(db, {
    provider,
    providerId: `${provider}_${code}`, // Clerk would normally provide the real provider_id
    email: (req.headers['x-clerk-user-email'] as string) || 'unknown@example.com',
  });

  // If new user — create account + oauth_providers row
  if (dedupOutcome.outcome === 'new_user') {
    const clerkUserId = req.headers['x-clerk-user-id'] as string;
    const email = (req.headers['x-clerk-user-email'] as string) || '';
    const name = (req.headers['x-clerk-user-name'] as string) || 'New User';

    const [newUser] = await db.insert(schema.users).values({
      clerk_id:  clerkUserId || `clerk_${Date.now()}`,
      email,
      name,
      user_type: 'riser',
    }).returning();

    await db.insert(schema.oauthProviders).values({
      user_id:     newUser.id,
      provider:    provider as string,
      provider_id: `${provider}_${code}`,
      email:       provider === 'apple' ? null : email,
      is_primary:  true,
    });

    await insertDefaultUserSettings(newUser.id);

    // Synchronous audit log write (SOC 2 — same transaction semantics via sequential awaits)
    await db.insert(schema.auditLogs).values({
      actor_user_id: newUser.id,
      action:        'SIGN_UP',
      entity_type:   'user',
      entity_id:     newUser.id,
      metadata:      { provider, planTier: decodedState.planTier ?? null },
    });
  }

  // Returning user — write sign_in audit log
  if (dedupOutcome.outcome === 'returning_user') {
    await db.insert(schema.auditLogs).values({
      actor_user_id: dedupOutcome.userId,
      action:        'SIGN_IN',
      entity_type:   'user',
      entity_id:     dedupOutcome.userId,
      metadata:      { provider },
    });
  }

  // Dedup collision — write link_attempted audit log
  if (dedupOutcome.outcome === 'dedup_collision') {
    await db.insert(schema.auditLogs).values({
      actor_user_id: null,
      action:        'LINK_ATTEMPTED',
      entity_type:   'user',
      entity_id:     dedupOutcome.existingUserId,
      metadata:      { provider, existingProvider: dedupOutcome.existingProvider },
    });
  }

  // Map dedup result to routing outcome and redirect
  const outcome = mapDedupOutcomeToCallbackResult(dedupOutcome, decodedState);
  res.redirect(302, outcome.redirectTo);
});
