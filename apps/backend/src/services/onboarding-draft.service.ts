import { eq } from 'drizzle-orm';
import type { DrizzleDB } from '../db';
import { profiles, type OnboardingDraftValues } from '../db/schema';

export type OnboardingDraftFlow = 'riser' | 'lifter';

export interface OnboardingDraftState {
  currentStep: number;
  fieldValues: OnboardingDraftValues;
  lastUpdated: Date | null;
}

export async function upsertOnboardingDraft(
  db: DrizzleDB,
  userId: string,
  flow: OnboardingDraftFlow,
  currentStep: number,
  fieldValues: OnboardingDraftValues
): Promise<OnboardingDraftState> {
  const now = new Date();

  if (flow === 'riser') {
    await db
      .insert(profiles)
      .values({
        user_id: userId,
        riser_draft: fieldValues,
        riser_draft_step: currentStep,
        draft_last_updated: now,
      })
      .onConflictDoUpdate({
        target: profiles.user_id,
        set: {
          riser_draft: fieldValues,
          riser_draft_step: currentStep,
          draft_last_updated: now,
        },
      });
  } else {
    await db
      .insert(profiles)
      .values({
        user_id: userId,
        lifter_draft: fieldValues,
        lifter_draft_step: currentStep,
        draft_last_updated: now,
      })
      .onConflictDoUpdate({
        target: profiles.user_id,
        set: {
          lifter_draft: fieldValues,
          lifter_draft_step: currentStep,
          draft_last_updated: now,
        },
      });
  }

  return {
    currentStep,
    fieldValues,
    lastUpdated: now,
  };
}

/** Clears a saved draft — backs the "Start Fresh" action, which previously only
 * navigated without actually removing the old draft (it could resurface via
 * getOnboardingDraft on the next resume-prompt check). */
export async function clearOnboardingDraft(
  db: DrizzleDB,
  userId: string,
  flow: OnboardingDraftFlow
): Promise<void> {
  if (flow === 'riser') {
    await db
      .update(profiles)
      .set({ riser_draft: null, riser_draft_step: null, draft_last_updated: new Date() })
      .where(eq(profiles.user_id, userId));
  } else {
    await db
      .update(profiles)
      .set({ lifter_draft: null, lifter_draft_step: null, draft_last_updated: new Date() })
      .where(eq(profiles.user_id, userId));
  }
}

export async function getOnboardingDraft(
  db: DrizzleDB,
  userId: string,
  flow: OnboardingDraftFlow
): Promise<OnboardingDraftState | null> {
  const [row] = await db
    .select(
      flow === 'riser'
        ? {
            fieldValues: profiles.riser_draft,
            currentStep: profiles.riser_draft_step,
            lastUpdated: profiles.draft_last_updated,
          }
        : {
            fieldValues: profiles.lifter_draft,
            currentStep: profiles.lifter_draft_step,
            lastUpdated: profiles.draft_last_updated,
          }
    )
    .from(profiles)
    .where(eq(profiles.user_id, userId))
    .limit(1);

  if (!row?.fieldValues || row.currentStep === null || row.currentStep === undefined) {
    return null;
  }

  return {
    currentStep: row.currentStep,
    fieldValues: row.fieldValues,
    lastUpdated: row.lastUpdated ?? null,
  };
}
