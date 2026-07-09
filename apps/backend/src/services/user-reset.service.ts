import { eq, or, inArray } from 'drizzle-orm';
import { ClerkAuthAdapter } from '@lyftrr/auth';
import type { DrizzleDB } from '../db';
import {
  auditLogs,
  availabilityWindows,
  availabilityExceptions,
  careerTrajectories,
  consentRecords,
  inAppNotifications,
  learningPreferences,
  legacyTrajectories,
  oauthProviders,
  profiles,
  serviceOfferings,
  sessions,
  sessionFeedback,
  sessionPayments,
  lifterPayouts,
  sessionDisputes,
  subscriptionRecords,
  trajectoryPathOptions,
  users,
  verificationStatus,
} from '../db/schema';
import { resetUserSettingsToDefaults } from './user-settings.service';
import { cancelPendingTrajectoryJobsForUser } from '../workers/trajectory.queue';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class UserNotFoundForResetError extends Error {
  constructor() {
    super('user_not_found');
    this.name = 'UserNotFoundForResetError';
  }
}

export type UserResetResult = {
  success: true;
  userId: string;
  clerkId: string;
  plan: string;
  userType: string;
};

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export async function resolveUserByIdentifier(
  db: DrizzleDB,
  identifier: string,
): Promise<typeof users.$inferSelect | null> {
  if (isUuid(identifier)) {
    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.id, identifier))
      .limit(1);
    return row ?? null;
  }

  if (identifier.startsWith('user_')) {
    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.clerk_id, identifier))
      .limit(1);
    return row ?? null;
  }

  return null;
}

async function clearClerkOnboardingFlag(clerkId: string): Promise<void> {
  try {
    const adapter = new ClerkAuthAdapter();
    await adapter.clearOnboardingComplete(clerkId);
  } catch (err) {
    console.warn(
      '[user-reset] failed to clear onboardingComplete in Clerk metadata',
      err,
    );
  }
}

/**
 * Wipes all user-linked DB state while keeping the ``users`` identity row.
 * Resets ``plan`` to ``discover`` and ``user_type`` to ``riser``.
 */
export async function resetUserData(
  db: DrizzleDB,
  userId: string,
  opts?: { actorUserId?: string | null },
): Promise<UserResetResult> {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) {
    throw new UserNotFoundForResetError();
  }

  await db.transaction(async (tx) => {
    await tx.insert(auditLogs).values({
      actor_user_id: opts?.actorUserId ?? null,
      action: 'ADMIN_ACTION',
      entity_type: 'user',
      entity_id: userId,
      metadata: { reason: 'qa_reset', clerk_id: user.clerk_id },
    });

    // Feedback references sessions (ON DELETE RESTRICT), so clear it first.
    await tx
      .delete(sessionFeedback)
      .where(
        or(eq(sessionFeedback.author_id, userId), eq(sessionFeedback.subject_id, userId)),
      );

    // Session payments reference sessions (ON DELETE RESTRICT), and are in turn
    // referenced by lifter_payouts and session_disputes (also RESTRICT). Clear
    // the whole financial chain innermost-first before deleting the sessions.
    const paymentRows = await tx
      .select({ id: sessionPayments.id })
      .from(sessionPayments)
      .where(
        or(
          eq(sessionPayments.riser_id, userId),
          eq(sessionPayments.lifter_id, userId),
        ),
      );
    const paymentIds = paymentRows.map((r) => r.id);
    if (paymentIds.length > 0) {
      await tx
        .delete(lifterPayouts)
        .where(inArray(lifterPayouts.session_payment_id, paymentIds));
      await tx
        .delete(sessionDisputes)
        .where(inArray(sessionDisputes.session_payment_id, paymentIds));
      await tx
        .delete(sessionPayments)
        .where(inArray(sessionPayments.id, paymentIds));
    }

    await tx
      .delete(sessions)
      .where(
        or(eq(sessions.riser_id, userId), eq(sessions.lifter_id, userId)),
      );

    await tx
      .delete(careerTrajectories)
      .where(eq(careerTrajectories.user_id, userId));
    await tx
      .delete(trajectoryPathOptions)
      .where(eq(trajectoryPathOptions.user_id, userId));
    await tx
      .delete(legacyTrajectories)
      .where(eq(legacyTrajectories.lifter_id, userId));
    await tx.delete(profiles).where(eq(profiles.user_id, userId));
    await resetUserSettingsToDefaults(tx, userId);
    await tx
      .delete(verificationStatus)
      .where(eq(verificationStatus.user_id, userId));
    await tx
      .delete(learningPreferences)
      .where(eq(learningPreferences.user_id, userId));
    await tx
      .delete(availabilityWindows)
      .where(eq(availabilityWindows.lifter_id, userId));
    await tx
      .delete(availabilityExceptions)
      .where(eq(availabilityExceptions.lifter_id, userId));
    await tx
      .delete(serviceOfferings)
      .where(eq(serviceOfferings.lifter_id, userId));
    await tx.delete(oauthProviders).where(eq(oauthProviders.user_id, userId));
    await tx.delete(consentRecords).where(eq(consentRecords.user_id, userId));
    await tx
      .delete(subscriptionRecords)
      .where(eq(subscriptionRecords.user_id, userId));
    await tx
      .delete(inAppNotifications)
      .where(eq(inAppNotifications.user_id, userId));

    await tx
      .update(users)
      .set({
        user_type: 'riser',
        plan: 'discover',
        org_id: null,
        enterprise_tier: null,
        updated_at: new Date(),
      })
      .where(eq(users.id, userId));
  });

  await cancelPendingTrajectoryJobsForUser(userId);
  await clearClerkOnboardingFlag(user.clerk_id);

  return {
    success: true,
    userId,
    clerkId: user.clerk_id,
    plan: 'discover',
    userType: 'riser',
  };
}
