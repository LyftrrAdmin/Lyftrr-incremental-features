import { Router, type Request, type Response } from 'express';
import multer from 'multer';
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
  type OnboardingDraftFlow,
} from '../services/onboarding-draft.service';
import {
  parseResumeFile,
  ResumeParseInputError,
  ResumeParseUnavailableError,
} from '../services/resume-parser.service';
import { StubAuthAdapter, ClerkAuthAdapter } from '@lyftrr/auth';
import { PRIVACY_NOTICE_VERSION } from '@lyftrr/constants';
import { handleOnboardingError } from '../lib/onboarding-errors';
import { sanitizeDraftSkillFields } from '../services/skills-validation.service';
import { businessLogger } from '../lib/business-log';

export const onboardingRouter = Router();

const adapter = new StubAuthAdapter();
const clerkAdapter = new ClerkAuthAdapter();
const resumeUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
});

function parseDraftFlow(value: string): OnboardingDraftFlow | null {
  return value === 'riser' || value === 'lifter' ? value : null;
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

async function extractClerkUserId(req: Request): Promise<string | null> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) return null;

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  try {
    const { verifyToken } = await import('@clerk/backend');
    const payload = await verifyToken(token, {
      secretKey: process.env['CLERK_SECRET_KEY'],
    });
    return payload?.sub ?? null;
  } catch {
    return null;
  }
}

async function markOnboardingCompleteInClerk(
  clerkUserId: string,
): Promise<void> {
  try {
    await clerkAdapter.setOnboardingComplete(clerkUserId);
  } catch (err) {
    console.warn(
      '[onboarding] failed to set onboardingComplete in Clerk metadata',
      err,
    );
  }
}

// POST /api/onboarding/consent
onboardingRouter.post('/consent', async (req, res) => {
  try {
    const { userId, privacyNoticeVersion } = req.body as {
      userId: string;
      privacyNoticeVersion?: string;
    };
    if (!userId) {
      res.status(400).json({ success: false, error: 'userId is required' });
      return;
    }

    const db = getDb();
    const version = privacyNoticeVersion ?? PRIVACY_NOTICE_VERSION;

    // userId from frontend is the Clerk ID — resolve to DB UUID
    const [consentUserRow] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.clerk_id, userId))
      .limit(1);

    if (!consentUserRow) {
      res.status(404).json({ success: false, error: 'user_not_found' });
      return;
    }

    const consentDbUserId = consentUserRow.id;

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

    const { userId, currentStep, fieldValues } = req.body as {
      userId?: string;
      currentStep?: number;
      fieldValues?: Record<string, unknown>;
    };

    if (!userId) {
      res.status(400).json({ success: false, error: 'userId is required' });
      return;
    }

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

    const dbUserId = await resolveDbUserIdFromClerkId(userId);
    if (!dbUserId) {
      res.status(404).json({ success: false, error: 'user_not_found' });
      return;
    }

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

    const userId =
      (req.query['userId'] as string) ?? (req.headers['x-user-id'] as string);
    if (!userId) {
      res.status(400).json({ success: false, error: 'userId is required' });
      return;
    }

    const dbUserId = await resolveDbUserIdFromClerkId(userId);
    if (!dbUserId) {
      res.status(404).json({ success: false, error: 'user_not_found' });
      return;
    }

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

// POST /api/onboarding/complete
onboardingRouter.post('/complete', async (req, res) => {
  try {
    const { path, userId, riserData, lifterData } = req.body as {
      path: string;
      userId: string;
      riserData?: Record<string, unknown>;
      lifterData?: Record<string, unknown>;
    };

    if (!userId) {
      res.status(400).json({ success: false, error: 'userId is required' });
      return;
    }

    const db = getDb();

    // userId from frontend is the Clerk ID — resolve to DB UUID
    const [userRow] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.clerk_id, userId))
      .limit(1);

    if (!userRow) {
      res.status(404).json({ success: false, error: 'user_not_found' });
      return;
    }

    const dbUserId = userRow.id;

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
      await markOnboardingCompleteInClerk(userId);
      businessLogger(req)?.info({
        event: 'onboarding.complete',
        path: 'riser',
      });
      res.json({ success: true, redirectTo: '/rise/loading' });
    } else if (path === 'lifter') {
      if (
        !lifterData?.service_offerings ||
        (lifterData.service_offerings as unknown[]).length === 0
      ) {
        res.status(400).json({
          success: false,
          error: 'At least one service offering is required',
        });
        return;
      }
      await completeLifterOnboarding(
        db,
        dbUserId,
        lifterData as never,
        adapter,
      );
      await markOnboardingCompleteInClerk(userId);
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
      businessLogger(req)?.info({
        event: 'onboarding.complete',
        path: 'both_riser_phase',
      });
      res.json({ success: true, redirectTo: '/onboarding/1' });
    } else if (path === 'both_lifter_phase') {
      if (
        !lifterData?.service_offerings ||
        (lifterData.service_offerings as unknown[]).length === 0
      ) {
        res.status(400).json({
          success: false,
          error: 'At least one service offering is required',
        });
        return;
      }
      await completeLifterOnboarding(
        db,
        dbUserId,
        lifterData as never,
        adapter,
      );
      await markOnboardingCompleteInClerk(userId);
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
    const userId =
      (req.query['userId'] as string) ?? (req.headers['x-user-id'] as string);
    if (!userId) {
      res.status(400).json({ success: false, error: 'userId is required' });
      return;
    }

    const dbUserId = await resolveDbUserIdFromClerkId(userId);
    if (!dbUserId) {
      res.status(404).json({ success: false, error: 'user_not_found' });
      return;
    }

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
    const { userId } = req.body as { userId: string };
    if (!userId) {
      res.status(401).json({ success: false, error: 'unauthorized' });
      return;
    }

    const dbUserId = await resolveDbUserIdFromClerkId(userId);
    if (!dbUserId) {
      res.status(404).json({ success: false, error: 'user_not_found' });
      return;
    }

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
    const clerkUserId = await extractClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ success: false, error: 'unauthorized' });
      return;
    }

    const dbUserId = await resolveDbUserIdFromClerkId(clerkUserId);
    if (!dbUserId) {
      res.status(404).json({ success: false, error: 'user_not_found' });
      return;
    }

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
