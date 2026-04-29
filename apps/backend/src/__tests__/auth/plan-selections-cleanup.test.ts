import { describe, it, expect, vi } from 'vitest';

// T054: Tests for plan-selections-cleanup.worker.ts

const mockDelete = vi.fn();

vi.mock('../../db', () => ({
  getDb: vi.fn(),
  schema: {
    planSelections: {
      expires_at: 'expires_at',
      id: 'id',
    },
  },
}));

vi.mock('drizzle-orm', () => ({
  lt: vi.fn((col, val) => ({ col, val, op: 'lt' })),
}));

import { runPlanSelectionsCleanup } from '../../workers/plan-selections-cleanup.worker';

function makeDb(deletedRows: { id: string }[]) {
  return {
    delete: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue(deletedRows),
      }),
    }),
  };
}

describe('runPlanSelectionsCleanup', () => {
  it('deletes expired rows (expires_at < NOW()) and returns count', async () => {
    const db = makeDb([{ id: 'row-1' }, { id: 'row-2' }]);
    const result = await runPlanSelectionsCleanup(db as any);
    expect(result.deletedCount).toBe(2);
  });

  it('returns zero deleted when no expired rows exist', async () => {
    const db = makeDb([]);
    const result = await runPlanSelectionsCleanup(db as any);
    expect(result.deletedCount).toBe(0);
  });

  it('is idempotent — running twice with no new expired rows deletes zero on second run', async () => {
    const db = makeDb([]);
    const first = await runPlanSelectionsCleanup(db as any);
    const second = await runPlanSelectionsCleanup(db as any);
    expect(first.deletedCount).toBe(0);
    expect(second.deletedCount).toBe(0);
  });

  it('emits structured log with jobId, startedAt, completedAt — no PII in payload', async () => {
    const consoleSpy = vi.spyOn(console, 'log');
    const db = makeDb([]);
    const result = await runPlanSelectionsCleanup(db as any);

    expect(result).toHaveProperty('jobId');
    expect(result).toHaveProperty('startedAt');
    expect(result).toHaveProperty('completedAt');
    expect(result).not.toHaveProperty('email');
    expect(result).not.toHaveProperty('userId');

    // Verify console.log was called with the structured result
    expect(consoleSpy).toHaveBeenCalledWith(
      '[plan-selections-cleanup]',
      JSON.stringify(result),
    );
  });
});
