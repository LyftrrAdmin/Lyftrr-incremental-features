import { Router } from 'express';
import { StubAuthAdapter } from '@lyftrr/auth';
import { PRIVACY_NOTICE_VERSION } from '@lyftrr/constants';
import { eq, and, isNull } from 'drizzle-orm';
import { getDb } from '../db';
import { consentRecords, verificationStatus } from '../db/schema';
import { businessLogger } from '../lib/business-log';
import {
  requireConsent,
  ConsentRequiredError,
  completeRiserOnboarding,
  completeLifterOnboarding,
  completeBothRiserPhase,
  getBothPrefilledData,
} from '../services/onboarding.service';

export const onboardingRouter = Router();

const adapter = new StubAuthAdapter();

// POST /api/onboarding/consent
onboardingRouter.post('/consent', async (req, res) => {
  try {
    const { userId, privacyNoticeVersion } = req.body as { userId: string; privacyNoticeVersion?: string };
    if (!userId) {
      res.status(400).json({ success: false, error: 'userId is required' });
      return;
    }

    const db = getDb();
    const version = privacyNoticeVersion ?? PRIVACY_NOTICE_VERSION;

    // Check if already consented
    const existing = await db
      .select()
      .from(consentRecords)
      .where(
        and(
          eq(consentRecords.user_id, userId),
          eq(consentRecords.purpose, 'onboarding'),
          isNull(consentRecords.withdrawn_at)
        )
      );

    if (existing.length > 0) {
      res.status(409).json({ success: false, error: 'Consent already recorded' });
      return;
    }

    const result = await db
      .insert(consentRecords)
      .values({
        user_id: userId,
        purpose: 'onboarding',
        privacy_notice_version: version,
        consent_given: true,
      })
      .returning({ id: consentRecords.id });

    businessLogger(req)?.info({
      event: 'onboarding.consent_recorded',
      consentRecordId: result[0].id,
    });

    res.status(201).json({ success: true, consentRecordId: result[0].id });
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

    try {
      await requireConsent(db, userId, 'onboarding');
    } catch (e) {
      if (e instanceof ConsentRequiredError) {
        res.status(403).json({ success: false, error: 'consent_required' });
        return;
      }
      throw e;
    }

    if (path === 'riser') {
      await completeRiserOnboarding(db, userId, riserData as never ?? {}, adapter);
      businessLogger(req)?.info({ event: 'onboarding.complete', path: 'riser' });
      res.json({ success: true, redirectTo: '/rise/loading' });
    } else if (path === 'lifter') {
      if (!lifterData?.service_offerings || (lifterData.service_offerings as unknown[]).length === 0) {
        res.status(400).json({ success: false, error: 'At least one service offering is required' });
        return;
      }
      await completeLifterOnboarding(db, userId, lifterData as never, adapter);
      businessLogger(req)?.info({ event: 'onboarding.complete', path: 'lifter' });
      res.json({ success: true, redirectTo: '/onboarding/verification-pending' });
    } else if (path === 'both_riser_phase') {
      await completeBothRiserPhase(db, userId, riserData as never ?? {});
      businessLogger(req)?.info({ event: 'onboarding.complete', path: 'both_riser_phase' });
      res.json({ success: true, redirectTo: '/onboarding/1' });
    } else if (path === 'both_lifter_phase') {
      if (!lifterData?.service_offerings || (lifterData.service_offerings as unknown[]).length === 0) {
        res.status(400).json({ success: false, error: 'At least one service offering is required' });
        return;
      }
      await completeLifterOnboarding(db, userId, lifterData as never, adapter);
      businessLogger(req)?.info({ event: 'onboarding.complete', path: 'both_lifter_phase' });
      res.json({ success: true, redirectTo: '/onboarding/verification-pending' });
    } else {
      res.status(400).json({ success: false, error: 'invalid_path' });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

// GET /api/onboarding/status
onboardingRouter.get('/status', async (req, res) => {
  try {
    const userId = (req.query['userId'] as string) ?? (req.headers['x-user-id'] as string);
    if (!userId) {
      res.status(400).json({ success: false, error: 'userId is required' });
      return;
    }

    const db = getDb();
    const verRows = await db
      .select()
      .from(verificationStatus)
      .where(eq(verificationStatus.user_id, userId));

    const consentRows = await db
      .select()
      .from(consentRecords)
      .where(and(eq(consentRecords.user_id, userId), eq(consentRecords.purpose, 'onboarding')));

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

    const db = getDb();
    const existing = await db
      .select()
      .from(consentRecords)
      .where(
        and(
          eq(consentRecords.user_id, userId),
          eq(consentRecords.purpose, 'onboarding'),
          isNull(consentRecords.withdrawn_at)
        )
      );

    if (existing.length === 0) {
      res.status(404).json({ success: false, error: 'consent_record_not_found' });
      return;
    }

    await db
      .update(consentRecords)
      .set({ withdrawn_at: new Date() })
      .where(eq(consentRecords.id, existing[0].id));

    businessLogger(req)?.info({
      event: 'onboarding.consent_withdrawn',
      consentRecordId: existing[0].id,
    });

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
  // Sprint 2 stub — returns mock parsed data
  // Full parser implementation deferred to Sprint 6
  try {
    res.json({
      role: 'Software Engineer',
      company: 'Acme Corp',
      skills: ['TypeScript', 'React', 'Node.js'],
    });
  } catch (err) {
    res.status(500).json({ error: 'parse_failed' });
  }
});
