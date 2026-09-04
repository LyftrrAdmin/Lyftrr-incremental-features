import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES } from '@lyftrr/constants';
import { getDb, schema } from '../db';
import { consentRecords, verificationStatus } from '../db/schema';
import { eq, and, isNull } from 'drizzle-orm';
import {
  requireConsent,
  ConsentRequiredError,
  completeRiserOnboarding,
  completeLifterOnboarding,
  completeBothRiserPhase,
  getBothPrefilledData,
} from '../services/onboarding.service';
import {
  getOnboardingDraft,
  upsertOnboardingDraft,
  clearOnboardingDraft,
  type OnboardingDraftFlow,
} from '../services/onboarding-draft.service';
import {
  parseResumeFile,
  ResumeParseInputError,
  ResumeParseUnavailableError,
} from '../services/resume-parser.service';
import { StubAuthAdapter, ClerkAuthAdapter } from '@lyftrr/auth';
import { PRIVACY_NOTICE_VERSION } from '@lyftrr/constants';
import { LifterStepDataSchema, type LifterStepData, type ServiceOfferingInput } from '@lyftrr/types';
import { handleOnboardingError } from '../lib/onboarding-errors';
import { sanitizeDraftSkillFields } from '../services/skills-validation.service';
import { businessLogger } from '../lib/business-log';
import { verifiedClerkUserId } from '../lib/clerk-auth';
import { signalSessionRefresh } from '../lib/session-refresh-signal';
import { config } from '../config';

export const onboardingRouter = Router();

/** Identity resolved from the verified Clerk JWT — never from client input. */
type OnboardingAuth = { clerkUserId: string; dbUserId: string };
type AuthedRequest = Request & { auth: OnboardingAuth };

function getAuth(req: Request): OnboardingAuth {
  return (req as AuthedRequest).auth;
}

const adapter = new StubAuthAdapter();
const clerkAdapter = new ClerkAuthAdapter();
const resumeUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: DEFAULT_MAX_UPLOAD_FILE_SIZE_BYTES,
    files: 1,
  },
});

function parseDraftFlow(value: string): OnboardingDraftFlow | null {
  return value === 'riser' || value === 'lifter' ? value : null;
}

/**
 * Validates the Lifter onboarding payload — `service_offerings` and the rest
 * of `lifterData` — against the shared `LifterStepDataSchema` (libs/types),
 * the same schema apps/backend/src/routes/lifter.ts uses to bound `price_inr`
 * for post-onboarding offering edits (closes BUG-ONB-LIFTER-01 AC-8 for the
 * onboarding-completion path, which previously only checked the offerings
 * array was non-empty and let unbounded prices straight through to
 * `completeLifterOnboarding`). Both the 'lifter' and 'both_lifter_phase'
 * completion paths share this so the bounds are enforced once, not
 * re-implemented per branch.
 */
function validateLifterOnboardingPayload(
  lifterData: Record<string, unknown> | undefined,
):
  | { ok: true; data: LifterStepData & { service_offerings: ServiceOfferingInput[] } }
  | { ok: false; error: string; details?: unknown } {
  const parsed = LifterStepDataSchema.safeParse(lifterData ?? {});
  if (!parsed.success) {
    return { ok: false, error: 'invalid_lifter_data', details: parsed.error.flatten() };
  }
  if (!parsed.data.service_offerings || parsed.data.service_offerings.length === 0) {
    return { ok: false, error: 'At least one service offering is required' };
  }
  return {
    ok: true,
    data: parsed.data as LifterStepData & { service_offerings: ServiceOfferingInput[] },
  };
}

async function resolveDbUserIdFromClerkId(
  clerkUserId: string,
): Promise<string | null> {
  const db = getDb();
  const [userRow] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.clerk_id, clerkUserId))
    .limit(1);

  return userRow?.id ?? null;
}

/**
 * Auth gate for every onboarding route. Identity is taken from the
 * cryptographically verified Clerk JWT (``Authorization: Bearer <token>``) and
 * resolved to the internal user — a client-supplied ``userId`` in the body,
 * query, or URL is never trusted (that would let any caller act as any user).
 *
 * Tests/dev: ``x-lyftrr-test-user-id`` = the caller's Clerk id, only when
 * ``NODE_ENV === 'test'``.
 */
async function requireOnboardingAuth(
  req: Request,
  res: Response,
  next: () => void,
): Promise<void> {
  // Tests/dev only: x-lyftrr-test-user-id is taken as the caller's id directly,
  // bypassing JWT verification and the DB lookup.
  if (config.NODE_ENV === 'test') {
    const testUid = req.headers['x-lyftrr-test-user-id'];
    if (typeof testUid === 'string' && testUid) {
      (req as AuthedRequest).auth = { clerkUserId: testUid, dbUserId: testUid };
      next();
      return;
    }
  }

  const clerkUserId = await verifiedClerkUserId(req);
  if (!clerkUserId) {
    res.status(401).json({ success: false, error: 'unauthorized' });
    return;
  }

  const dbUserId = await resolveDbUserIdFromClerkId(clerkUserId);
  if (!dbUserId) {
    res.status(404).json({ success: false, error: 'user_not_found' });
    return;
  }

  (req as AuthedRequest).auth = { clerkUserId, dbUserId };
  next();
}

/**
 * Reads the caller's real DB user_type rather than trusting the onboarding
 * `path` alone — a user Adding a Role (see P4-BE-06.1) already has `user_type`
 * merged to 'both' in the DB by the time onboarding completes, and Clerk's
 * publicMetadata must reflect that, not just whichever single-role flow they
 * just walked through.
 */
async function resolveCurrentUserType(
  dbUserId: string,
): Promise<'riser' | 'lifter' | 'both' | undefined> {
  const db = getDb();
  const [row] = await db
    .select({ user_type: schema.users.user_type })
    .from(schema.users)
    .where(eq(schema.users.id, dbUserId))
    .limit(1);
  return row?.user_type;
}

async function markOnboardingCompleteInClerk(
  res: Response,
  clerkUserId: string,
  dbUserId: string,
): Promise<void> {
  try {
    const userType = await resolveCurrentUserType(dbUserId);
    await clerkAdapter.setOnboardingComplete(clerkUserId, userType);
    // Every caller of this function just changed Clerk metadata — signal it here,
    // once, instead of every call site having to remember to.
    signalSessionRefresh(res);
  } catch (err) {
    console.warn(
      '[onboarding] failed to set onboardingComplete in Clerk metadata',
      err,
    );
  }
}

/**
 * "Both" accounts don't flip onboardingComplete until the lifter phase also
 * finishes, so proxy.ts has no way to tell "riser phase already done" from
 * "nothing done yet" without this — it's the only durable signal preventing a
 * both-user from re-entering and resubmitting /onboarding/riser/** while mid
 * lifter-phase.
 */
async function markBothLifterPhasePendingInClerk(
  res: Response,
  clerkUserId: string,
): Promise<void> {
  try {
    await clerkAdapter.setOnboardingPhase(clerkUserId, 'both_lifter_phase');
    signalSessionRefresh(res);
  } catch (err) {
    console.warn(
      '[onboarding] failed to set onboarding_phase in Clerk metadata',
      err,
    );
  }
}

// Every onboarding route requires a verified Clerk session.
onboardingRouter.use(requireOnboardingAuth);

// POST /api/onboarding/consent
onboardingRouter.post('/consent', async (req, res) => {
  try {
    const { privacyNoticeVersion } = req.body as {
      privacyNoticeVersion?: string;
    };
    const { dbUserId: consentDbUserId } = getAuth(req);

    const db = getDb();
    const version = privacyNoticeVersion ?? PRIVACY_NOTICE_VERSION;

    // Check if already consented
    const existing = await db
      .select()
      .from(consentRecords)
      .where(
        and(
          eq(consentRecords.user_id, consentDbUserId),
          eq(consentRecords.purpose, 'onboarding'),
          isNull(consentRecords.withdrawn_at),
        ),
      );

    if (existing.length > 0) {
      res
        .status(409)
        .json({ success: false, error: 'Consent already recorded' });
      return;
    }

    const result = await db
      .insert(consentRecords)
      .values({
        user_id: consentDbUserId,
        purpose: 'onboarding',
        privacy_notice_version: version,
        consent_given: true,
      })
      .returning({ id: consentRecords.id });

    res.status(201).json({ success: true, consentRecordId: result[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

// POST/PATCH /api/onboarding/:flow/draft
async function handleUpsertDraft(req: Request, res: Response): Promise<void> {
  try {
    const flowParam = req.params['flow'];
    const flow = parseDraftFlow(typeof flowParam === 'string' ? flowParam : '');
    if (!flow) {
      res.status(400).json({ success: false, error: 'invalid_flow' });
      return;
    }

    const { currentStep, fieldValues } = req.body as {
      currentStep?: number;
      fieldValues?: Record<string, unknown>;
    };

    if (
      !Number.isInteger(currentStep) ||
      currentStep! < 1 ||
      currentStep! > 3
    ) {
      res.status(400).json({
        success: false,
        error: 'currentStep must be an integer between 1 and 3',
      });
      return;
    }

    if (
      !fieldValues ||
      typeof fieldValues !== 'object' ||
      Array.isArray(fieldValues)
    ) {
      res
        .status(400)
        .json({ success: false, error: 'fieldValues must be an object' });
      return;
    }

    const normalizedCurrentStep = currentStep as number;
    const normalizedFieldValues = fieldValues as Record<string, unknown>;

    const { dbUserId } = getAuth(req);

    const sanitizedFieldValues = await sanitizeDraftSkillFields(
      getDb(),
      normalizedFieldValues,
    );

    const draft = await upsertOnboardingDraft(
      getDb(),
      dbUserId,
      flow,
      normalizedCurrentStep,
      sanitizedFieldValues,
    );

    res.status(req.method === 'POST' ? 201 : 200).json({
      success: true,
      draft: {
        flow,
        currentStep: draft.currentStep,
        fieldValues: draft.fieldValues,
        lastUpdated: draft.lastUpdated,
      },
    });
  } catch (err) {
    if (handleOnboardingError(res, err)) return;
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
}

onboardingRouter.post('/:flow/draft', handleUpsertDraft);
onboardingRouter.patch('/:flow/draft', handleUpsertDraft);

// GET /api/onboarding/:flow/draft
onboardingRouter.get('/:flow/draft', async (req, res) => {
  try {
    const flowParam = req.params['flow'];
    const flow = parseDraftFlow(typeof flowParam === 'string' ? flowParam : '');
    if (!flow) {
      res.status(400).json({ success: false, error: 'invalid_flow' });
      return;
    }

    const { dbUserId } = getAuth(req);

    const draft = await getOnboardingDraft(getDb(), dbUserId, flow);
    res.json({
      success: true,
      draft: draft
        ? {
            flow,
            currentStep: draft.currentStep,
            fieldValues: draft.fieldValues,
            lastUpdated: draft.lastUpdated,
          }
        : null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

// DELETE /api/onboarding/:flow/draft — backs "Start Fresh", which previously
// only navigated without clearing the saved draft (RoleSelectionPanel.tsx's
// handleStartFresh), so old answers could resurface via GET on the next
// resume-prompt check.
onboardingRouter.delete('/:flow/draft', async (req, res) => {
  try {
    const flowParam = req.params['flow'];
    const flow = parseDraftFlow(typeof flowParam === 'string' ? flowParam : '');
    if (!flow) {
      res.status(400).json({ success: false, error: 'invalid_flow' });
      return;
    }

    const { dbUserId } = getAuth(req);
    await clearOnboardingDraft(getDb(), dbUserId, flow);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

// POST /api/onboarding/complete
onboardingRouter.post('/complete', async (req, res) => {
  try {
    const { path, riserData, lifterData } = req.body as {
      path: string;
      riserData?: Record<string, unknown>;
      lifterData?: Record<string, unknown>;
    };

    const { dbUserId, clerkUserId: userId } = getAuth(req);
    const db = getDb();

    try {
      await requireConsent(db, dbUserId, 'onboarding');
    } catch (e) {
      if (e instanceof ConsentRequiredError) {
        res.status(403).json({ success: false, error: 'consent_required' });
        return;
      }
      throw e;
    }

    if (path === 'riser') {
      await completeRiserOnboarding(
        db,
        dbUserId,
        (riserData as never) ?? {},
        adapter,
      );
      await markOnboardingCompleteInClerk(res, userId, dbUserId);
      businessLogger(req)?.info({
        event: 'onboarding.complete',
        path: 'riser',
      });
      res.json({ success: true, redirectTo: '/your-trajectory-matches' });
    } else if (path === 'lifter') {
      const lifterValidation = validateLifterOnboardingPayload(lifterData);
      if (!lifterValidation.ok) {
        res.status(400).json({
          success: false,
          error: lifterValidation.error,
          ...(lifterValidation.details !== undefined
            ? { details: lifterValidation.details }
            : {}),
        });
        return;
      }
      await completeLifterOnboarding(
        db,
        dbUserId,
        lifterValidation.data,
        adapter,
      );
      await markOnboardingCompleteInClerk(res, userId, dbUserId);
      businessLogger(req)?.info({
        event: 'onboarding.complete',
        path: 'lifter',
      });
      res.json({
        success: true,
        redirectTo: '/onboarding/verification-pending',
      });
    } else if (path === 'both_riser_phase') {
      await completeBothRiserPhase(db, dbUserId, (riserData as never) ?? {});
      await markBothLifterPhasePendingInClerk(res, userId);
      businessLogger(req)?.info({
        event: 'onboarding.complete',
        path: 'both_riser_phase',
      });
      res.json({ success: true, redirectTo: '/onboarding/1' });
    } else if (path === 'both_lifter_phase') {
      const lifterValidation = validateLifterOnboardingPayload(lifterData);
      if (!lifterValidation.ok) {
        res.status(400).json({
          success: false,
          error: lifterValidation.error,
          ...(lifterValidation.details !== undefined
            ? { details: lifterValidation.details }
            : {}),
        });
        return;
      }
      await completeLifterOnboarding(
        db,
        dbUserId,
        lifterValidation.data,
        adapter,
      );
      await markOnboardingCompleteInClerk(res, userId, dbUserId);
      businessLogger(req)?.info({
        event: 'onboarding.complete',
        path: 'both_lifter_phase',
      });
      res.json({
        success: true,
        redirectTo: '/onboarding/verification-pending',
      });
    } else {
      res.status(400).json({ success: false, error: 'invalid_path' });
    }
  } catch (err) {
    if (handleOnboardingError(res, err)) return;
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

// GET /api/onboarding/status
onboardingRouter.get('/status', async (req, res) => {
  try {
    const { dbUserId } = getAuth(req);

    const db = getDb();
    const verRows = await db
      .select()
      .from(verificationStatus)
      .where(eq(verificationStatus.user_id, dbUserId));

    const consentRows = await db
      .select()
      .from(consentRecords)
      .where(
        and(
          eq(consentRecords.user_id, dbUserId),
          eq(consentRecords.purpose, 'onboarding'),
        ),
      );

    const onboardingComplete = consentRows.length > 0;
    const verRow = verRows[0] ?? null;

    res.json({
      onboardingComplete,
      verificationStatus: verRow?.status ?? null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

// PATCH /api/consent/withdraw
onboardingRouter.patch('/consent/withdraw', async (req, res) => {
  try {
    const { dbUserId, clerkUserId: userId } = getAuth(req);

    const db = getDb();
    const existing = await db
      .select()
      .from(consentRecords)
      .where(
        and(
          eq(consentRecords.user_id, dbUserId),
          eq(consentRecords.purpose, 'onboarding'),
          isNull(consentRecords.withdrawn_at),
        ),
      );

    if (existing.length === 0) {
      res
        .status(404)
        .json({ success: false, error: 'consent_record_not_found' });
      return;
    }

    await db
      .update(consentRecords)
      .set({ withdrawn_at: new Date() })
      .where(eq(consentRecords.id, existing[0].id));

    await adapter.logAuthEvent({
      action: 'SIGN_OUT',
      userId,
      method: null,
      ipAddress: null,
      reason: 'consent_withdrawn',
      timestamp: new Date(),
    });

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

// POST /api/onboarding/parse-resume
onboardingRouter.post('/parse-resume', async (req, res) => {
  try {
    const { dbUserId } = getAuth(req);

    try {
      await requireConsent(getDb(), dbUserId, 'onboarding');
    } catch (error) {
      if (error instanceof ConsentRequiredError) {
        res.status(403).json({ success: false, error: 'consent_required' });
        return;
      }
      throw error;
    }

    await new Promise<void>((resolve) => {
      resumeUpload.single('resume')(req, res, async (uploadError) => {
        try {
          if (uploadError instanceof multer.MulterError) {
            if (uploadError.code === 'LIMIT_FILE_SIZE') {
              res.status(413).json({ success: false, error: 'file_too_large' });
              resolve();
              return;
            }
            res
              .status(400)
              .json({ success: false, error: uploadError.code.toLowerCase() });
            resolve();
            return;
          }

          if (uploadError) {
            res.status(400).json({ success: false, error: 'upload_failed' });
            resolve();
            return;
          }

          if (!req.file) {
            res
              .status(400)
              .json({ success: false, error: 'resume_file_required' });
            resolve();
            return;
          }

          const parsed = await parseResumeFile({
            buffer: req.file.buffer,
            filename: req.file.originalname,
            mimeType: req.file.mimetype,
          });

          // Persisted now (ahead of onboarding completion) so it survives into
          // the baseline questionnaire, which runs on its own page afterward —
          // riser_draft doesn't work for this since it's cleared on completion.
          // Never written to user_skills directly, only offered there as a
          // pre-selected suggestion the Riser can accept or correct.
          const skillProficiencyEstimates = parsed.skill_proficiency_estimates ?? {};
          if (Object.keys(skillProficiencyEstimates).length > 0) {
            const db = getDb();
            await db
              .insert(schema.profiles)
              .values({ user_id: dbUserId, resume_skill_estimates: skillProficiencyEstimates })
              .onConflictDoUpdate({
                target: schema.profiles.user_id,
                set: { resume_skill_estimates: skillProficiencyEstimates },
              });
          }

          res.json({
            success: true,
            ...parsed,
            // Keep legacy aliases temporarily so the current frontend
            // continues to auto-fill role before it switches to the new fields.
            role: parsed.current_role,
            company: parsed.current_company,
            skills: parsed.current_skills,
          });
          resolve();
        } catch (error) {
          if (error instanceof ResumeParseInputError) {
            res.status(422).json({
              success: false,
              error: 'resume_parse_input_error',
              message: error.message,
            });
            resolve();
            return;
          }

          if (error instanceof ResumeParseUnavailableError) {
            console.error('[onboarding] resume parse unavailable', {
              message: error.message,
              cause: error.cause,
              details: error.details,
            });
            res.status(502).json({
              success: false,
              error: 'resume_parse_failed',
              message: error.message,
            });
            resolve();
            return;
          }

          console.error('[onboarding] resume parse failed', error);
          res.status(500).json({ success: false, error: 'internal_error' });
          resolve();
        }
      });
    });
  } catch (err) {
    console.error('[onboarding] resume parse request failed', err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});
