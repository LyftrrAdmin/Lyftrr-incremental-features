import { Router, type Request, type Response } from 'express';
import { createClerkClient } from '@clerk/backend';
import { eq } from 'drizzle-orm';
import { sendOtp, verifyOtp, Msg91NotConfiguredError, Msg91ApiError } from '../../lib/msg91';
import { consumeOtpSendLimit, OtpRateLimitError } from '../../lib/otp-rate-limit';
import { verifiedClerkUserId } from '../../lib/clerk-auth';
import { getDb, schema } from '../../db';
import { ensureUserFromClerk } from '../../services/user-provisioning.service';

// MSG91 + Clerk ticket-exchange phone OTP — see
// _command-center/docs/msg91-clerk-mobile-otp-auth-spec.md for the full design
// and the product decisions this implements:
//  - sign-in via phone is sign-in-only (no account creation on unknown numbers)
//  - phone-based 2FA (TwoFactorPanel) is untouched — still Clerk's own SMS
export const otpRouter = Router();

function getClerk() {
  return createClerkClient({ secretKey: process.env['CLERK_SECRET_KEY'] });
}

function isValidE164(phone: unknown): phone is string {
  return typeof phone === 'string' && /^\+[1-9]\d{7,14}$/.test(phone);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

/** Maps the shared MSG91 client's errors onto an HTTP response. Returns true if it handled (responded), false if `err` wasn't an MSG91 error. */
function handleMsg91Error(err: unknown, res: Response, action: string): boolean {
  if (err instanceof Msg91NotConfiguredError) {
    console.error(`[otp] ${action}: MSG91 not configured`);
    res.status(500).json({ error: 'otp_not_configured' });
    return true;
  }
  if (err instanceof Msg91ApiError) {
    console.error(`[otp] ${action}: MSG91 API error`, err);
    res.status(502).json({ error: 'otp_provider_error' });
    return true;
  }
  return false;
}

// POST /api/auth/check-phone
// Body: { phone: string } (E.164). Registration-time availability check, run
// at the register form itself (RegisterPanel, before signUp.create()) —
// mirrors Clerk's own inline email-duplicate check at that same step. Phone
// can't reuse that mechanism: RegisterPanel deliberately never attaches a
// phone to signUp.create() (see its comment), so Clerk has no visibility into
// it at signup time, and the only other place a duplicate would surface is
// deep in the flow, after email verification, at the actual attach call —
// which is a bad place for a user to discover a phone conflict they can no
// longer easily go back and fix. This lets RegisterPanel catch it up front
// instead, the same way it already does for email.
otpRouter.post('/check-phone', async (req: Request, res: Response) => {
  const { phone } = req.body as { phone?: unknown };
  if (!isValidE164(phone)) {
    res.status(400).json({ error: 'validation_error', message: 'phone must be E.164 format' });
    return;
  }

  const clerk = getClerk();
  const { data: matches } = await clerk.users.getUserList({ phoneNumber: [phone] });
  // Every phone this app ever attaches to a user is attached already-verified
  // (see /verify-phone below) — any match here is unambiguously taken.
  res.json({ available: matches.length === 0 });
});

// POST /api/auth/send-otp
// Body: { phone: string } (E.164, e.g. "+91XXXXXXXXXX"). Shared by both the
// sign-in flow (OtpPanel) and registration-time verification (VerifyPhonePanel)
// — sending doesn't need to know which one is calling.
otpRouter.post('/send-otp', async (req: Request, res: Response) => {
  const { phone } = req.body as { phone?: unknown };
  if (!isValidE164(phone)) {
    res.status(400).json({ error: 'validation_error', message: 'phone must be E.164 format' });
    return;
  }

  try {
    await consumeOtpSendLimit(phone);
  } catch (err) {
    if (err instanceof OtpRateLimitError) {
      res.set('Retry-After', String(err.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited', reason: err.reason, retryAfterSeconds: err.retryAfterSeconds });
      return;
    }
    throw err;
  }

  try {
    await sendOtp(phone);
    res.json({ sent: true });
  } catch (err) {
    if (handleMsg91Error(err, res, 'send-otp')) return;
    throw err;
  }
});

// POST /api/auth/verify-otp
// Body: { phone: string, otp: string }. Sign-in only: a phone with no linked
// Clerk account is rejected (404), never used to create one — see the spec
// doc's §5 decision. Only ever trusts MSG91's own verify response, never a
// client claim.
otpRouter.post('/verify-otp', async (req: Request, res: Response) => {
  const { phone, otp } = req.body as { phone?: unknown; otp?: unknown };
  if (!isValidE164(phone) || !isNonEmptyString(otp)) {
    res.status(400).json({ error: 'validation_error' });
    return;
  }

  let result;
  try {
    result = await verifyOtp(phone, otp);
  } catch (err) {
    if (handleMsg91Error(err, res, 'verify-otp')) return;
    throw err;
  }
  if (!result.ok) {
    res.status(400).json({ error: result.reason });
    return;
  }

  const clerk = getClerk();
  const { data: matches } = await clerk.users.getUserList({ phoneNumber: [phone] });
  if (matches.length === 0) {
    res.status(404).json({ error: 'no_account_for_phone' });
    return;
  }
  if (matches.length > 1) {
    // Duplicate-phone tie-break is an open product decision (spec doc §5) —
    // refuse the ambiguity rather than guess which account, until decided.
    console.error('[otp] multiple Clerk users share a phone number', { phone, count: matches.length });
    res.status(409).json({ error: 'ambiguous_account' });
    return;
  }

  const [user] = matches;
  if (!user) {
    res.status(404).json({ error: 'no_account_for_phone' });
    return;
  }
  // Short-lived: the client redeems this within the same request/response
  // round trip (Phase 3 of the flow), not a lingering credential.
  const signInToken = await clerk.signInTokens.createSignInToken({ userId: user.id, expiresInSeconds: 60 });
  res.json({ ticket: signInToken.token });
});

// POST /api/auth/verify-phone
// Body: { phone: string, otp: string }. Authenticated (Bearer Clerk session
// token) — reached AFTER email verification has already completed the
// sign-up and created a real session (VerifyEmailPanel -> setActive ->
// VerifyPhonePanel), never mid-signUp. Earlier this endpoint took a
// client-supplied `signUpId` and re-fetched that attempt to find its
// createdUserId, but that user doesn't exist yet at that point in the flow —
// confirmed live: Clerk only materializes the User once the sign-up reaches
// `status: "complete"`, and (with "Verify at sign-up" ON for phone on this
// Clerk instance) that never happens while an unverified phone is attached to
// the attempt, regardless of ordering — so RegisterPanel never gives Clerk a
// phone number to track at all; MSG91 verification + attachment happens
// entirely here, against the real authenticated user. Using the verified
// session's own userId is both the fix and, incidentally, stronger: it's a
// cryptographically verified identity rather than an indirect lookup through
// a client-handed-back attempt id.
otpRouter.post('/verify-phone', async (req: Request, res: Response) => {
  const { phone, otp } = req.body as { phone?: unknown; otp?: unknown };
  if (!isValidE164(phone) || !isNonEmptyString(otp)) {
    res.status(400).json({ error: 'validation_error' });
    return;
  }

  const userId = await verifiedClerkUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }

  let result;
  try {
    result = await verifyOtp(phone, otp);
  } catch (err) {
    if (handleMsg91Error(err, res, 'verify-phone')) return;
    throw err;
  }
  if (!result.ok) {
    res.status(400).json({ error: result.reason });
    return;
  }

  const clerk = getClerk();
  const user = await clerk.users.getUser(userId);
  // RegisterPanel deliberately never attaches a phone to signUp.create() (see
  // its comment — Clerk's own "verify at sign-up" would otherwise block the
  // sign-up from ever completing), so the common case is no existing match.
  // The update-existing branch just covers a retry/edge case defensively.
  const existing = user.phoneNumbers.find((p) => p.phoneNumber === phone);

  try {
    if (existing) {
      if (!existing.verification || existing.verification.status !== 'verified') {
        await clerk.phoneNumbers.updatePhoneNumber(existing.id, { verified: true });
      }
    } else {
      await clerk.phoneNumbers.createPhoneNumber({ userId, phoneNumber: phone, verified: true });
    }
  } catch (err) {
    // e.g. this phone is already verified on a different Clerk user.
    console.error('[otp] verify-phone: Clerk phone attach/verify failed', err);
    res.status(409).json({ error: 'phone_already_in_use' });
    return;
  }

  // Sync into our own `profiles.phone` directly, rather than relying on the
  // async Clerk `user.updated` webhook (which doesn't touch profiles at all —
  // only `user.created` does, and that already fired, before this phone
  // existed). ensureUserFromClerk covers the same webhook-lag race
  // `ensureUserFromClerk`'s own callers hit elsewhere (e.g. onboarding
  // right after email verification) — it lazily creates the row from a fresh
  // Clerk fetch if the async user.created webhook hasn't landed yet.
  try {
    const dbUser = await ensureUserFromClerk(userId);
    if (dbUser) {
      await getDb().update(schema.profiles).set({ phone }).where(eq(schema.profiles.user_id, dbUser.id));
    }
  } catch (err) {
    // Clerk is already the source of truth for the verified phone at this
    // point — a DB sync hiccup here shouldn't fail a verification that
    // genuinely succeeded. Logged so it's not silently lost.
    console.error('[otp] verify-phone: profiles.phone sync failed', err);
  }

  // Clear the "still need to verify a phone" marker RegisterPanel wrote at
  // signUp.create() time (see its comment) — PendingPhoneReminder reads this
  // to nudge an abandoned-mid-flow user, so it needs to actually disappear
  // once resolved. unsafeMetadata has no merge endpoint (a plain updateUser
  // call replaces it wholesale), so rebuild it from the same `user` object
  // fetched above rather than a separate read.
  if (user.unsafeMetadata && 'pending_phone' in user.unsafeMetadata) {
    try {
      const restMetadata: Record<string, unknown> = { ...(user.unsafeMetadata as Record<string, unknown>) };
      delete restMetadata['pending_phone'];
      await clerk.users.updateUser(userId, { unsafeMetadata: restMetadata });
    } catch (err) {
      console.error('[otp] verify-phone: clearing pending_phone metadata failed', err);
    }
  }

  res.json({ verified: true });
});
