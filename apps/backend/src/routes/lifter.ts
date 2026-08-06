import { Router, Request, Response, NextFunction } from 'express';
import { eq, sum, and } from 'drizzle-orm';
import { ServiceOfferingInputSchema } from '@lyftrr/types';
import { getDb } from '../db';
import { users, profiles, lifterPayouts, auditLogs, verificationStatus, serviceOfferings, availabilityWindows } from '../db/schema';
import { verifiedClerkUserId } from '../lib/clerk-auth';
import { getLifterSessionRequests, getLifterDashboardSummary, getLifterRisers, getLifterEarnings } from '../services/sessions.service';
import { getSkillsInDemand } from '../services/skills-demand.service';
import { getRecommendedRisersForLifter } from '../services/riser-match.service';
import { z } from 'zod';
import { sendValidationError } from '../lib/api-errors';
import {
  createContact,
  createFundAccount,
  getFundAccounts,
  validateFundAccount,
  getFundAccountValidation,
  deactivateFundAccount,
} from '../lib/razorpayx';
import type { CreateFundAccountParams } from '../lib/razorpayx';
import { reReleaseReversedPayouts, getLifterPayouts } from '../services/session-payment';
import { config } from '../config';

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
    const resolvedContactId = contactId as string;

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

    const fa = await createFundAccount(faParams);

    // Validate the fund account before committing anything to our DB.
    // VPA: RazorPayX resolves the UPI handle (no money moved).
    // Bank account: ₹1 penny drop confirms the account is live.
    let validation = await validateFundAccount({
      account_number: accountNumber,
      fund_account_id: fa.id,
      account_type: body.account_type,
    });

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

    // The newly verified account becomes the lifter's SOLE payout destination.
    // Deactivate every other active fund account on this contact so payouts can't
    // land in a stale one — releaseEscrow picks the (only) active account, and
    // RazorPayX otherwise leaves prior accounts active indefinitely.
    const { items: existingAccounts } = await getFundAccounts(resolvedContactId);
    await Promise.all(
      existingAccounts
        .filter((f) => f.active && f.id !== fa.id)
        .map((f) => deactivateFundAccount(f.id).catch(() => {})),
    );

    // Validation passed — safe to persist. Only save contact_id if this was a new contact.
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
        metadata: { razorpayx_contact_id: contactId },
      });
    }

    // A valid payout destination now exists — retry any payouts that previously
    // bounced (status 'payout_reversed'). Best-effort: never let a re-release
    // failure fail the registration itself; the payment stays 'payout_reversed'
    // and can be retried on the next fund-account update or by an admin.
    reReleaseReversedPayouts(lifter.id).catch((err) => {
      console.error('[lifter] re-release of reversed payouts failed', {
        lifterId: lifter.id,
        err: err instanceof Error ? err.message : String(err),
      });
    });

    res.status(201).json({
      fund_account_id: fa.id,
      account_type: fa.account_type,
      active: fa.active,
      registered_name: validation.results?.registered_name ?? null,
    });
  }),
);

// ── GET /api/lifter/fund-accounts ────────────────────────────────────────────
// Proxies to RazorPayX — no local DB query for fund account details.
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

    const { items } = await getFundAccounts(profile.razorpayx_contact_id);

    res.json({
      fund_accounts: items.map((fa) => ({
        id: fa.id,
        account_type: fa.account_type,
        active: fa.active,
        // Return UPI handle or masked bank account — no sensitive data
        display:
          fa.account_type === 'vpa'
            ? fa.vpa?.address
            : `xxxx${fa.bank_account?.account_number?.slice(-4) ?? ''}`,
      })),
    });
  }),
);

// ── GET /api/lifter/earnings ─────────────────────────────────────────────────
// Earnings summary: total earned, in-escrow, paid out, per-session breakdown.
lifterRouter.get(
  '/earnings',
  asyncRoute(async (req, res) => {
    const lifter = await resolveLifter(req, res);
    if (!lifter) return;

    const result = await getLifterEarnings(lifter.id);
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
// BUG-ONB-LIFTER-01 AC-8 — the min bound was 0, not the real Rs 500 floor).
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
        approval_status: 'pending',
        reviewed_by: null,
        reviewed_at: null,
        rejection_reason: null,
        updated_at: new Date(),
      })
      .where(and(eq(serviceOfferings.id, existing.id), eq(serviceOfferings.lifter_id, lifter.id)))
      .returning();

    res.json({ offering: updated });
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
