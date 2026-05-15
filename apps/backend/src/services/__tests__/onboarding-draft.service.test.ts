import { describe, it, expect, vi } from 'vitest';
import {
  getOnboardingDraft,
  upsertOnboardingDraft,
} from '../onboarding-draft.service';

function makeUpsertDb() {
  const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
  const insert = vi.fn().mockReturnValue({ values });

  return {
    insert,
    _values: values,
    _onConflictDoUpdate: onConflictDoUpdate,
  };
}

function makeSelectDb(rows: unknown[]) {
  const limit = vi.fn().mockResolvedValue(rows);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });
  const select = vi.fn().mockReturnValue({ from });

  return {
    select,
  };
}

describe('onboarding-draft.service', () => {
  it('upserts riser draft fields on profiles', async () => {
    const db = makeUpsertDb();
    const fieldValues = { current_role: 'Engineer', target_role: 'Staff Engineer' };

    const result = await upsertOnboardingDraft(db as never, 'user-1', 'riser', 2, fieldValues);

    expect(result.currentStep).toBe(2);
    expect(result.fieldValues).toEqual(fieldValues);
    expect(db._onConflictDoUpdate).toHaveBeenCalledWith({
      target: expect.anything(),
      set: expect.objectContaining({
        riser_draft: fieldValues,
        riser_draft_step: 2,
        draft_last_updated: expect.any(Date),
      }),
    });
  });

  it('returns null when no draft exists for the flow', async () => {
    const db = makeSelectDb([]);

    await expect(getOnboardingDraft(db as never, 'user-1', 'lifter')).resolves.toBeNull();
  });

  it('returns the requested flow draft state', async () => {
    const lastUpdated = new Date('2026-05-11T10:00:00.000Z');
    const db = makeSelectDb([
      {
        fieldValues: { bio: 'Mentor', service_offerings: [{ title: 'Resume Review' }] },
        currentStep: 3,
        lastUpdated,
      },
    ]);

    await expect(getOnboardingDraft(db as never, 'user-1', 'lifter')).resolves.toEqual({
      currentStep: 3,
      fieldValues: { bio: 'Mentor', service_offerings: [{ title: 'Resume Review' }] },
      lastUpdated,
    });
  });
});
