import { Router, Request, Response, NextFunction } from 'express';
import { eq, sum, and, ne } from 'drizzle-orm';
import { ServiceOfferingInputSchema } from '@lyftrr/types';
import { getDb } from '../db';
import { users, profiles, lifterPayouts, auditLogs, verificationStatus, serviceOfferings, availabilityWindows, lifterFundAccounts } from '../db/schema';
import { verifiedClerkUserId } from '../lib/clerk-auth';
import { getLifterSessionRequests, getLifterDashboardSummary, getLifterRisers, getLifterEarnings } from '../services/sessions.service';
import { getSkillsInDemand } from '../services/skills-demand.service';
import { getRecommendedRisersForLifter } from '../services/riser-match.service';
import { z } from 'zod';
import { sendValidationError } from '../lib/api-errors';
import { createRateLimitMiddleware } from '../middleware/rate-limit';
import {
  createContact,
  createFundAccount,
  getFundAccounts,
  validateFundAccount,
  getFundAccountValidation,
  deactivateFundAccount,
  activateFundAccount,
  RazorpayXApiError,
} from '../lib/razorpayx';
import type { CreateFundAccountParams } from '../lib/razorpayx';
import { lookupIfsc } from '../lib/ifsc';
import { initialOfferingApprovalFields } from '../lib/offering-approval';
import { reReleaseReversedPayouts, getLifterPayouts } from '../services/session-payment';
import { config } from '../config';
import { getAvailability, saveAvailability, AvailabilityConflictError } from '../services/availability.service';
import { putAvailabilityRequestSchema } from '../contracts/availability';

function asyncRoute(fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const lifterRouter = Router();

// ── Helper: resolve caller to DB user ───────────────────────────────────────

async function resolveLifter(
  req: Request,
  res: Response,
): Promise<{ id: string; name: string } | null> {
  const clerkId = await verifiedClerkUserId(req);
  if (!clerkId) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }

  const db = getDb();
  const [user] = await db
    .select({ id: users.id, name: users.name, user_type: users.user_type })
    .from(users)
    .where(eq(users.clerk_id, clerkId))
    .limit(1);

  if (!user) {
    res.status(401).json({ error: 'user_not_found' });
    return null;
  }

  if (user.user_type !== 'lifter' && user.user_type !== 'both') {
    res.status(403).json({ error: 'lifter_only' });
    return null;
  }

  return { id: user.id, name: user.name };
}

// ── GET /api/lifter/me ───────────────────────────────────────────────────────
// Self-service: a Lifter's own application/verification status + feedback, their
// submitted service offerings with per-offering approval status, and every field
// the onboarding wizard needs to pre-fill an edit pass (the wizard's local draft
// store is cleared on successful submit, so re-opening step-1/step-2 to act on
// "changes_requested" feedback would otherwise show a completely blank form).
// A Lifter can't see other Lifters' data, and this never exposes reviewer identity
// (only the feedback message they wrote).
lifterRouter.get(
  '/me',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const db = getDb();

    const [profileRow, verificationRow, offeringRows, windowRows] = await Promise.all([
      db
        .select({
          name: users.name,
          email: users.email,
          avatar_url: users.avatar_url,
          current_role: profiles.current_role,
          current_company: profiles.current_company,
          years_experience: profiles.years_experience,
          industry: profiles.industry,
          bio: profiles.bio,
          key_achievements: profiles.key_achievements,
          certifications: profiles.certifications,
          expertise_areas: profiles.expertise_areas,
          who_do_you_help: profiles.who_do_you_help,
          mentoring_years_experience: profiles.mentoring_years_experience,
        })
        .from(users)
        .leftJoin(profiles, eq(profiles.user_id, users.id))
        .where(eq(users.id, lifter.id))
        .limit(1),

      db
        .select({
          status: verificationStatus.status,
          feedback: verificationStatus.feedback,
          reviewed_at: verificationStatus.reviewed_at,
        })
        .from(verificationStatus)
        .where(eq(verificationStatus.user_id, lifter.id))
        .limit(1),

      db
        .select({
          id: serviceOfferings.id,
          title: serviceOfferings.title,
          category: serviceOfferings.category,
          duration_minutes: serviceOfferings.duration_minutes,
          price_inr: serviceOfferings.price_inr,
          description: serviceOfferings.description,
          delivery_format: serviceOfferings.delivery_format,
          helping_with_tags: serviceOfferings.helping_with_tags,
          is_active: serviceOfferings.is_active,
          approval_status: serviceOfferings.approval_status,
          rejection_reason: serviceOfferings.rejection_reason,
        })
        .from(serviceOfferings)
        .where(eq(serviceOfferings.lifter_id, lifter.id))
        .orderBy(serviceOfferings.created_at),

      db
        .select({
          day_of_week: availabilityWindows.day_of_week,
          start_time: availabilityWindows.start_time,
          end_time: availabilityWindows.end_time,
        })
        .from(availabilityWindows)
        .where(eq(availabilityWindows.lifter_id, lifter.id)),
    ]);

    const profile = profileRow[0];
    const verification = verificationRow[0];

    // Reconstruct availability blocks by grouping windows that share an exact
    // start/end time — that's the inverse of seedGeneralAvailability, which
    // expands each submitted block into one row per (day, block) pair.
    const blocksByRange = new Map<string, { days_of_week: string[]; start_time: string; end_time: string }>();
    for (const w of windowRows) {
      const startTime = w.start_time.slice(0, 5);
      const endTime = w.end_time.slice(0, 5);
      const key = `${startTime}-${endTime}`;
      const existing = blocksByRange.get(key);
      if (existing) {
        existing.days_of_week.push(w.day_of_week);
      } else {
        blocksByRange.set(key, { days_of_week: [w.day_of_week], start_time: startTime, end_time: endTime });
      }
    }

    res.json({
      user_id: lifter.id,
      name: profile?.name ?? lifter.name,
      email: profile?.email ?? null,
      avatar_url: profile?.avatar_url ?? null,
      current_role: profile?.current_role ?? null,
      current_company: profile?.current_company ?? null,
      years_experience: profile?.years_experience ?? null,
      industry: profile?.industry ?? null,
      bio: profile?.bio ?? null,
      key_achievements: profile?.key_achievements ?? null,
      certifications: profile?.certifications ?? [],
      expertise_areas: profile?.expertise_areas ?? [],
      who_do_you_help: profile?.who_do_you_help ?? [],
      mentoring_years_experience: profile?.mentoring_years_experience ?? null,
      verification: {
        status: verification?.status ?? 'pending',
        feedback: verification?.feedback ?? null,
        reviewed_at: verification?.reviewed_at?.toISOString() ?? null,
      },
      service_offerings: offeringRows,
      // Availability is lifter-wide (see seedGeneralAvailability), not per-offering —
      // the same set of blocks applies across every offering when re-editing.
      availability_blocks: [...blocksByRange.values()],
    });
  }),
);

// ── POST /api/lifter/fund-accounts ───────────────────────────────────────────
// Register a bank account or UPI. Creates a RazorPayX Contact (if not exists) + Fund Account.
// Bank/UPI details are stored exclusively in RazorPayX — we only persist the contact_id.
lifterRouter.post(
  '/fund-accounts',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const db = getDb();

    const body = req.body as {
      account_type: 'vpa' | 'bank_account';
      vpa?: { address: string };
      bank_account?: { name: string; ifsc: string; account_number: string };
    };

    if (!body.account_type) {
      res.status(400).json({ error: 'account_type_required' });
      return;
    }
    if (body.account_type === 'vpa' && !body.vpa?.address) {
      res.status(400).json({ error: 'vpa.address_required' });
      return;
    }
    if (
      body.account_type === 'bank_account' &&
      (!body.bank_account?.account_number || !body.bank_account?.ifsc || !body.bank_account?.name)
    ) {
      res.status(400).json({ error: 'bank_account fields required: name, ifsc, account_number' });
      return;
    }

    const accountNumber = config.RAZORPAYX_ACCOUNT_NUMBER;
    if (!accountNumber) {
      res.status(500).json({ error: 'razorpayx_not_configured', message: 'Set RAZORPAYX_ACCOUNT_NUMBER in backend env.' });
      return;
    }

    // Resolve or create RazorPayX contact — we track whether this is newly created so we
    // can defer saving contact_id to the profile until AFTER validation passes.
    const [profile] = await db
      .select({ razorpayx_contact_id: profiles.razorpayx_contact_id })
      .from(profiles)
      .where(eq(profiles.user_id, lifter.id))
      .limit(1);

    let contactId = profile?.razorpayx_contact_id;
    const isNewContact = !contactId;

    let fa: Awaited<ReturnType<typeof createFundAccount>>;
    let resolvedContactId: string;
    try {
      if (isNewContact) {
        const [userRow] = await db
          .select({ email: users.email })
          .from(users)
          .where(eq(users.id, lifter.id))
          .limit(1);

        const contact = await createContact({
          name: lifter.name,
          email: userRow?.email,
          type: 'vendor',
        });
        contactId = contact.id;
      }

      // contactId is guaranteed to be set at this point (existing or just created above)
      resolvedContactId = contactId as string;

      let faParams: CreateFundAccountParams;
      if (body.account_type === 'vpa') {
        faParams = { contact_id: resolvedContactId, account_type: 'vpa', vpa: body.vpa! };
      } else {
        faParams = {
          contact_id: resolvedContactId,
          account_type: 'bank_account',
          bank_account: body.bank_account!,
        };
      }

      fa = await createFundAccount(faParams);
    } catch (err) {
      // A 4xx here means RazorPayX rejected the input itself (invalid VPA,
      // malformed IFSC, etc.) — a validation failure to surface cleanly, not
      // a server error. Anything else (5xx, network) is a genuine upstream
      // issue and should still propagate to asyncRoute's default 500 handling.
      if (err instanceof RazorpayXApiError && err.status >= 400 && err.status < 500) {
        res.status(422).json({
          error: 'fund_account_creation_failed',
          reason: err.body.error?.description ?? 'Could not register this account. Check the details and try again.',
        });
        return;
      }
      throw err;
    }

    // Validate the fund account before committing anything to our DB.
    // VPA: RazorPayX resolves the UPI handle (no money moved).
    // Bank account: ₹1 penny drop confirms the account is live.
    let verified = true;
    let validation: Awaited<ReturnType<typeof validateFundAccount>> | null = null;
    try {
      validation = await validateFundAccount({
        account_number: accountNumber,
        fund_account_id: fa.id,
        account_type: body.account_type,
      });
    } catch (err) {
      // A 4xx here can reject OUR OWN account_number (RAZORPAYX_ACCOUNT_NUMBER),
      // not the lifter's fund account — currently because RazorPayX
      // Payouts/Banking isn't activated on our side yet. That's a system-wide
      // limitation, not a signal that this lifter's bank/UPI details are bad,
      // so save it as unverified instead of rejecting: the real details already
      // live safely in RazorPayX (never here — see this table's header comment),
      // and finance can still see/export them (stuck-payouts.ts) once RazorPayX
      // activates and this gets re-validated for real. It's never let become an
      // active payout target in the meantime (enforced below).
      if (err instanceof RazorpayXApiError && err.status >= 400 && err.status < 500) {
        verified = false;
      } else {
        throw err;
      }
    }

    if (validation) {
      // FAV is asynchronous: it returns status 'created' with a null account_status
      // that resolves shortly after. Poll briefly (VPA resolves fast) before deciding.
      const POLL_ATTEMPTS = 4;
      const POLL_INTERVAL_MS = 1500;
      for (let i = 0; i < POLL_ATTEMPTS && validation.status === 'created'; i++) {
        await sleep(POLL_INTERVAL_MS);
        validation = await getFundAccountValidation(validation.id);
      }

      const accountStatus = validation.results?.account_status ?? null;

      // Anything that isn't a confirmed 'active' account is deactivated so it can
      // never receive a payout — including accounts still 'created' (pending) after
      // our poll window. Without a validation.completed webhook finalizer we can't
      // safely keep an unverified account live, so we reject and let the lifter
      // retry rather than leaving a dangling pending account. Nothing is persisted.
      // (Unlike the systemic RazorPayX-account-number failure above, this IS a
      // real signal about this lifter's own details, so it's never saved.)
      if (accountStatus !== 'active') {
        await deactivateFundAccount(fa.id).catch(() => {});
        const stillPending = validation.status === 'created';
        res.status(422).json({
          error: stillPending ? 'fund_account_verification_pending' : 'fund_account_validation_failed',
          reason: stillPending
            ? 'Account verification is taking longer than expected. Please try again in a moment.'
            : validation.error?.description ??
              'Account could not be verified. Check the UPI ID or bank details.',
        });
        return;
      }
    }

    // A Lifter's very first fund account becomes their primary automatically —
    // there's nothing to choose between yet. Any account added after that starts
    // as a secondary option (not active) until the Lifter explicitly makes it
    // primary via PATCH .../primary — unlike before, adding a new account no
    // longer silently replaces whichever one was active. Exactly one account
    // stays active at a time either way — releaseEscrow (session-payment.ts)
    // still relies on that invariant, unchanged. An unverified account never
    // becomes active regardless of ordering — it can't be trusted as a real
    // payout target until it's actually been through FAV.
    const [existingRow] = await db
      .select({ id: lifterFundAccounts.id })
      .from(lifterFundAccounts)
      .where(and(eq(lifterFundAccounts.lifter_id, lifter.id), eq(lifterFundAccounts.is_deleted, false)))
      .limit(1);
    const isFirstAccount = verified && !existingRow;

    if (isFirstAccount) {
      // Defensive: there shouldn't be any other active accounts on a brand-new
      // contact, but if RazorPayX ever disagrees, don't leave the destination
      // ambiguous.
      const { items: existingAccounts } = await getFundAccounts(resolvedContactId);
      await Promise.all(
        existingAccounts
          .filter((f) => f.active && f.id !== fa.id)
          .map((f) => deactivateFundAccount(f.id).catch(() => {})),
      );
    } else {
      // Not the first, or not verified — save it as a secondary/unverified
      // option, never the active payout destination.
      await deactivateFundAccount(fa.id).catch(() => {});
    }

    const bankName =
      body.account_type === 'bank_account'
        ? ((await lookupIfsc(body.bank_account!.ifsc).catch(() => null))?.bank ?? null)
        : null;

    // RazorPayX has no real delete (see DELETE handler below) — re-adding the
    // same VPA/bank account for the same contact returns the *same* fund
    // account id, which would collide with a previously soft-deleted row on
    // the unique(razorpayx_fund_account_id) constraint. Upsert reactivates
    // that row instead of failing.
    await db
      .insert(lifterFundAccounts)
      .values({
        lifter_id: lifter.id,
        razorpayx_fund_account_id: fa.id,
        bank_name: bankName,
        is_verified: verified,
      })
      .onConflictDoUpdate({
        target: lifterFundAccounts.razorpayx_fund_account_id,
        set: { is_deleted: false, bank_name: bankName, is_verified: verified },
      });

    // The RazorPayX contact itself carries no financial data (just name/email),
    // so it's safe to persist regardless of verified status — and it has to be,
    // since GET /fund-accounts can't find anything for this lifter without it.
    if (isNewContact) {
      await db
        .update(profiles)
        .set({ razorpayx_contact_id: contactId })
        .where(eq(profiles.user_id, lifter.id));

      await db.insert(auditLogs).values({
        actor_user_id: lifter.id,
        action: 'FUND_ACCOUNT_REGISTERED',
        entity_type: 'profile',
        entity_id: lifter.id as `${string}-${string}-${string}-${string}-${string}`,
        metadata: { razorpayx_contact_id: contactId, verified },
      });
    }

    // Only retry previously-bounced payouts (status 'payout_reversed') when this
    // account is actually the new active destination — adding a secondary or
    // unverified account doesn't change what releaseEscrow picks, so there's
    // nothing to retry yet. Best-effort: never let a re-release failure fail
    // the registration itself.
    if (isFirstAccount) {
      reReleaseReversedPayouts(lifter.id).catch((err) => {
        console.error('[lifter] re-release of reversed payouts failed', {
          lifterId: lifter.id,
          err: err instanceof Error ? err.message : String(err),
        });
      });
    }

    res.status(201).json({
      fund_account_id: fa.id,
      account_type: fa.account_type,
      active: isFirstAccount,
      verified,
      registered_name: validation?.results?.registered_name ?? null,
    });
  }),
);

// ── GET /api/lifter/fund-accounts ────────────────────────────────────────────
// Account number/IFSC/VPA still come live from RazorPayX (never stored locally).
// bank_name and is_primary — and which accounts to hide because they were
// "deleted" — come from lifter_fund_accounts, since RazorPayX's own model can't
// tell a deleted account apart from one that's just not currently active.
lifterRouter.get(
  '/fund-accounts',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const db = getDb();
    const [profile] = await db
      .select({ razorpayx_contact_id: profiles.razorpayx_contact_id })
      .from(profiles)
      .where(eq(profiles.user_id, lifter.id))
      .limit(1);

    if (!profile?.razorpayx_contact_id) {
      res.json({ fund_accounts: [] });
      return;
    }

    const [localRows, { items }] = await Promise.all([
      db
        .select({
          razorpayx_fund_account_id: lifterFundAccounts.razorpayx_fund_account_id,
          bank_name: lifterFundAccounts.bank_name,
          is_verified: lifterFundAccounts.is_verified,
          created_at: lifterFundAccounts.created_at,
        })
        .from(lifterFundAccounts)
        .where(and(eq(lifterFundAccounts.lifter_id, lifter.id), eq(lifterFundAccounts.is_deleted, false)))
        .orderBy(lifterFundAccounts.created_at),
      getFundAccounts(profile.razorpayx_contact_id),
    ]);

    const faById = new Map(items.map((fa) => [fa.id, fa]));

    res.json({
      fund_accounts: localRows
        .map((row) => {
          const fa = faById.get(row.razorpayx_fund_account_id);
          if (!fa) return null; // shouldn't happen — stale local row, skip rather than 500
          return {
            id: fa.id,
            account_type: fa.account_type,
            active: fa.active,
            verified: row.is_verified,
            bank_name: row.bank_name,
            // Return UPI handle or masked bank account — no sensitive data
            display:
              fa.account_type === 'vpa'
                ? fa.vpa?.address
                : `xxxx${fa.bank_account?.account_number?.slice(-4) ?? ''}`,
            // Name and IFSC aren't sensitive on their own (no account number attached) —
            // returned so Edit can pre-fill instead of asking the lifter to retype
            // everything. The account number itself is never returned, only its
            // masked form above.
            account_holder_name: fa.account_type === 'bank_account' ? fa.bank_account?.name ?? null : null,
            ifsc: fa.account_type === 'bank_account' ? fa.bank_account?.ifsc ?? null : null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    });
  }),
);

// ── PATCH /api/lifter/fund-accounts/:id/primary ──────────────────────────────
// Switches which fund account is the active payout destination. Keeps the
// "exactly one active account" invariant releaseEscrow relies on — a brief
// zero-active window between the two RazorPayX calls is safe (escrow release
// just defers/retries, same as "no fund account yet"), and a rollback attempt
// covers the case where the second call fails.
lifterRouter.patch(
  '/fund-accounts/:id/primary',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const targetId = req.params.id as string;
    const db = getDb();

    const [targetRow] = await db
      .select({
        razorpayx_fund_account_id: lifterFundAccounts.razorpayx_fund_account_id,
        is_verified: lifterFundAccounts.is_verified,
      })
      .from(lifterFundAccounts)
      .where(
        and(
          eq(lifterFundAccounts.lifter_id, lifter.id),
          eq(lifterFundAccounts.razorpayx_fund_account_id, targetId),
          eq(lifterFundAccounts.is_deleted, false),
        ),
      )
      .limit(1);

    if (!targetRow) {
      res.status(404).json({ error: 'fund_account_not_found' });
      return;
    }

    // An unverified account (saved while RazorPayX Payouts/Banking wasn't
    // activated — see this table's header comment) has never been through FAV.
    // It can't become the real payout destination until it's actually
    // re-validated, so this is rejected rather than silently flipping it active.
    if (!targetRow.is_verified) {
      res.status(422).json({
        error: 'fund_account_unverified',
        message: 'This payout method has not been verified yet and cannot be made primary.',
      });
      return;
    }

    const [profile] = await db
      .select({ razorpayx_contact_id: profiles.razorpayx_contact_id })
      .from(profiles)
      .where(eq(profiles.user_id, lifter.id))
      .limit(1);

    if (!profile?.razorpayx_contact_id) {
      res.status(404).json({ error: 'fund_account_not_found' });
      return;
    }

    const { items } = await getFundAccounts(profile.razorpayx_contact_id);
    const currentActive = items.find((fa) => fa.active && fa.id !== targetId);

    if (!currentActive) {
      // Already the active one (or nothing else is active) — nothing to swap.
      await activateFundAccount(targetId).catch(() => {});
      res.json({ id: targetId, active: true });
      return;
    }

    await deactivateFundAccount(currentActive.id);
    try {
      await activateFundAccount(targetId);
    } catch (err) {
      // Roll back so the lifter isn't left with zero active accounts because of
      // a transient RazorPayX error.
      await activateFundAccount(currentActive.id).catch(() => {});
      throw err;
    }

    res.json({ id: targetId, active: true });
  }),
);

// ── DELETE /api/lifter/fund-accounts/:id ─────────────────────────────────────
// RazorPayX has no real delete — this deactivates the account there (so it can
// never become a payout target again) and marks it is_deleted locally so it
// stops appearing in the list. Blocks removing the current primary unless it's
// the lifter's only account (in which case they're just reverting to the empty
// state, which is fine).
lifterRouter.delete(
  '/fund-accounts/:id',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const targetId = req.params.id as string;
    const db = getDb();

    const [targetRow] = await db
      .select({ id: lifterFundAccounts.id })
      .from(lifterFundAccounts)
      .where(
        and(
          eq(lifterFundAccounts.lifter_id, lifter.id),
          eq(lifterFundAccounts.razorpayx_fund_account_id, targetId),
          eq(lifterFundAccounts.is_deleted, false),
        ),
      )
      .limit(1);

    if (!targetRow) {
      res.status(404).json({ error: 'fund_account_not_found' });
      return;
    }

    const [profile] = await db
      .select({ razorpayx_contact_id: profiles.razorpayx_contact_id })
      .from(profiles)
      .where(eq(profiles.user_id, lifter.id))
      .limit(1);

    const { items } = profile?.razorpayx_contact_id
      ? await getFundAccounts(profile.razorpayx_contact_id)
      : { items: [] };
    const target = items.find((fa) => fa.id === targetId);

    if (target?.active) {
      const [otherRow] = await db
        .select({ id: lifterFundAccounts.id })
        .from(lifterFundAccounts)
        .where(
          and(
            eq(lifterFundAccounts.lifter_id, lifter.id),
            eq(lifterFundAccounts.is_deleted, false),
            ne(lifterFundAccounts.razorpayx_fund_account_id, targetId),
          ),
        )
        .limit(1);

      if (otherRow) {
        res.status(409).json({
          error: 'cannot_delete_primary',
          message: 'Make another payout method primary before deleting this one.',
        });
        return;
      }
    }

    await deactivateFundAccount(targetId).catch(() => {});
    await db
      .update(lifterFundAccounts)
      .set({ is_deleted: true })
      .where(eq(lifterFundAccounts.id, targetRow.id));

    res.status(204).send();
  }),
);

// ── GET /api/lifter/fund-accounts/ifsc/:code ─────────────────────────────────
// Bank-name autofill while typing the Add Payout Method form. Proxies Razorpay's
// public IFSC lookup (a different, unauthenticated API — unrelated to the
// RazorPayX X API above); no account data is sent or validated here.
lifterRouter.get(
  '/fund-accounts/ifsc/:code',
  createRateLimitMiddleware('ifsc-lookup'),
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const code = String(req.params.code).toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) {
      res.status(400).json({ error: 'invalid_ifsc_format' });
      return;
    }

    const details = await lookupIfsc(code);
    if (!details) {
      res.status(404).json({ error: 'ifsc_not_found' });
      return;
    }
    res.json(details);
  }),
);

// Only these ranges are exposed on the Earning Snapshot chart's range selector —
// anything else (missing, malformed, or out of this set) falls back to 6.
const EARNINGS_SNAPSHOT_MONTHS = [3, 6, 12] as const;
type EarningsSnapshotMonths = (typeof EARNINGS_SNAPSHOT_MONTHS)[number];

function parseSnapshotMonths(raw: unknown): EarningsSnapshotMonths {
  const parsed = Number(raw);
  return (EARNINGS_SNAPSHOT_MONTHS as readonly number[]).includes(parsed)
    ? (parsed as EarningsSnapshotMonths)
    : 6;
}

// ── GET /api/lifter/earnings ─────────────────────────────────────────────────
// Earnings summary: total earned, in-escrow, paid out, per-session breakdown.
// Optional ?months=3|6|12 controls the monthly_snapshot range for the Earning
// Snapshot chart (defaults to 6, matching the prior hardcoded behavior).
lifterRouter.get(
  '/earnings',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const months = parseSnapshotMonths(req.query.months);
    const result = await getLifterEarnings(lifter.id, months);
    res.json(result);
  }),
);

// ── GET /api/lifter/payouts ───────────────────────────────────────────────────
// Payout history (every RazorPayX payout attempt) + upcoming schedule (escrow
// currently held, not yet released) — international (Wise/Payoneer) payout
// rails are not yet built; see DRIFT-053 in the command-center drift log.
lifterRouter.get(
  '/payouts',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const result = await getLifterPayouts(lifter.id);
    res.json(result);
  }),
);

// ── GET /api/lifter/session-requests ─────────────────────────────────────────
// The caller's own pending session requests, each with a Riser profile snapshot
// and a live AI match score/reasoning — lets the Lifter decide without opening
// every request individually. Ordered by response_deadline ascending (most
// urgent first); an empty array (not 404) when there are none. Match score is
// computed live via the existing Expert Matching signals (lifter-match.service)
// rather than a stored historical snapshot from booking time — no such snapshot
// is captured anywhere today, and a live "how well does this Riser fit you"
// score serves the same "decide with full information" intent.
lifterRouter.get(
  '/session-requests',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const requests = await getLifterSessionRequests(lifter.id);
    res.json({ requests });
  }),
);

const patchOfferingRequestSchema = ServiceOfferingInputSchema.partial().strict();

// ── PATCH /api/lifter/offerings/:id ──────────────────────────────────────────
// Post-onboarding editing for a single service offering (price/session value,
// delivery format, title, category, description) — onboarding's re-submit-all
// flow is the only way this existed before. Any change re-enters admin review
// (approval_status -> 'pending', clearing the prior review) — matches this
// table's own schema comment: "A brand-new or edited offering starts 'pending'
// and stays invisible to Risers until admin-reviewed." price_inr is bounded via
// the same shared ServiceOfferingInputSchema onboarding uses (closes
// BUG-ONB-LIFTER-01 AC-8 — the min bound was 0, allowing free sessions).
lifterRouter.patch(
  '/offerings/:id',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const parsed = patchOfferingRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendValidationError(res, 'invalid_body', parsed.error.flatten());
      return;
    }
    if (Object.keys(parsed.data).length === 0) {
      sendValidationError(res, 'empty_update');
      return;
    }

    const db = getDb();
    const [existing] = await db
      .select({ id: serviceOfferings.id, lifter_id: serviceOfferings.lifter_id })
      .from(serviceOfferings)
      .where(eq(serviceOfferings.id, req.params['id'] as string))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'offering_not_found' });
      return;
    }
    if (existing.lifter_id !== lifter.id) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const [updated] = await db
      .update(serviceOfferings)
      .set({
        ...parsed.data,
        ...initialOfferingApprovalFields(),
        reviewed_by: null,
        rejection_reason: null,
        updated_at: new Date(),
      })
      .where(and(eq(serviceOfferings.id, existing.id), eq(serviceOfferings.lifter_id, lifter.id)))
      .returning();

    res.json({ offering: updated });
  }),
);

// ── POST /api/lifter/offerings ───────────────────────────────────────────────
// Create a new service offering post-onboarding — the only way to add one
// before this was onboarding's replace-the-whole-set flow. Starts 'pending'
// (invisible to Risers until admin-reviewed) and 'is_active: true' (the
// default — is_active only gates bookability of an already-approved offering,
// it isn't a lifter-facing draft/publish toggle).
lifterRouter.post(
  '/offerings',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const parsed = ServiceOfferingInputSchema.strict().safeParse(req.body ?? {});
    if (!parsed.success) {
      sendValidationError(res, 'invalid_body', parsed.error.flatten());
      return;
    }

    const db = getDb();
    const [created] = await db
      .insert(serviceOfferings)
      .values({ ...parsed.data, lifter_id: lifter.id, ...initialOfferingApprovalFields() })
      .returning();

    res.status(201).json({ offering: created });
  }),
);

// ── DELETE /api/lifter/offerings/:id ─────────────────────────────────────────
// Real delete, not a soft "deactivate" — sessions.offering_id is
// `onDelete: 'set null'` and session/payment history is stored independently
// (session_payments.amount_paise, sessions.topic), so removing an offering
// can never orphan or cascade-delete a past booking; it just nulls the link.
lifterRouter.delete(
  '/offerings/:id',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const db = getDb();
    const [existing] = await db
      .select({ id: serviceOfferings.id, lifter_id: serviceOfferings.lifter_id })
      .from(serviceOfferings)
      .where(eq(serviceOfferings.id, req.params['id'] as string))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'offering_not_found' });
      return;
    }
    if (existing.lifter_id !== lifter.id) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    await db.delete(serviceOfferings).where(eq(serviceOfferings.id, existing.id));

    res.status(204).send();
  }),
);

// ── GET /api/lifter/availability ─────────────────────────────────────────────
// Self-resolving wrapper around the real availability engine (`GET
// /api/lifters/:id/availability`, used by the Riser booking calendar) — same
// service function, just resolved from the caller's session instead of a
// path param, matching every other self-service route in this file. Windows
// are lifter-wide (apply to every offering), not per-offering.
lifterRouter.get(
  '/availability',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const result = await getAvailability(lifter.id);
    res.json(result);
  }),
);

// ── PUT /api/lifter/availability ─────────────────────────────────────────────
// Full declarative replace of the caller's own recurring windows + one-off
// exceptions — same `saveAvailability` used by `PUT /api/lifters/:id/availability`,
// conflict-checked against any already-active session before writing (409 with
// the conflicting sessions if the new schedule would strand one).
lifterRouter.put(
  '/availability',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const parsed = putAvailabilityRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendValidationError(res, 'invalid_body', parsed.error.flatten());
      return;
    }

    try {
      await saveAvailability(lifter.id, parsed.data);
    } catch (err) {
      if (err instanceof AvailabilityConflictError) {
        res.status(409).json({ error: 'availability_conflict', conflicts: err.conflicts });
        return;
      }
      throw err;
    }

    const result = await getAvailability(lifter.id);
    res.json(result);
  }),
);

const listRisersQuerySchema = z.object({
  page:  z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// ── GET /api/lifter/risers ───────────────────────────────────────────────────
// Every Riser this Lifter has completed at least one session with, most recent
// session first — the "who have I mentored, and how are they doing" view.
// Milestone completion is each Riser's live current progress, not a delta
// captured at the moment of their first session (no baseline snapshot exists
// anywhere in this schema).
lifterRouter.get(
  '/risers',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const queryParse = listRisersQuerySchema.safeParse(req.query);
    if (!queryParse.success) {
      sendValidationError(res, 'invalid_query', queryParse.error.flatten());
      return;
    }

    const result = await getLifterRisers(lifter.id, queryParse.data);
    res.json(result);
  }),
);

// ── GET /api/lifter/dashboard ────────────────────────────────────────────────
// Single-call summary for the Lifter Dashboard: impact metrics (Lives Impacted,
// Value Created, Return Rate, Avg Rating), pending request count, this-month
// session/riser activity, next 4 upcoming sessions, 5 most recent completed
// sessions — no client-side aggregation required.
lifterRouter.get(
  '/dashboard',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const summary = await getLifterDashboardSummary(lifter.id);
    res.json(summary);
  }),
);

// ── GET /api/lifter/skills-in-demand ─────────────────────────────────────────
// Platform-wide (not per-lifter) top skills by Connect search volume over the
// trailing 30 days. Requires the Lifter role for consistency with every other
// route here, but the data itself isn't scoped to the caller.
lifterRouter.get(
  '/skills-in-demand',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const limit = Math.min(Math.max(Number(req.query['limit']) || 4, 1), 10);
    const skillsInDemand = await getSkillsInDemand(limit);
    res.json({ skills: skillsInDemand });
  }),
);

// ── GET /api/lifter/recommended-risers ───────────────────────────────────────
// Reverse-direction discovery feed: candidate Risers scored against this
// Lifter's own skills/journey fit, excluding Risers already sessioned with.
lifterRouter.get(
  '/recommended-risers',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const limit = Math.min(Math.max(Number(req.query['limit']) || 4, 1), 10);
    const risers = await getRecommendedRisersForLifter(lifter.id, limit);
    res.json({ risers });
  }),
);
