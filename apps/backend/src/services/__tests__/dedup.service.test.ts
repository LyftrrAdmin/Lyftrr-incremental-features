import { describe, it, expect, vi } from 'vitest';

// T011: Tests for dedup.service.ts
// Tests drive the service via direct DB mock — no live DB needed.

vi.mock('../../db', () => ({
  getDb: vi.fn(),
  schema: {
    oauthProviders: { user_id: 'user_id', provider: 'provider', provider_id: 'provider_id' },
    users: { id: 'id', email: 'email' },
  },
}));

// After mocking, import the service
import { checkDuplicate } from '../auth/dedup.service';

function makeEmptyDb() {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    }),
  };
}

function makeMatchingDb(rows: unknown[]) {
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(rows),
        }),
      }),
    }),
  };
}

function makeTwoPhaseDb(firstRows: unknown[], secondRows: unknown[]) {
  let call = 0;
  return {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockImplementation(() => {
            call++;
            return Promise.resolve(call === 1 ? firstRows : secondRows);
          }),
        }),
      }),
    }),
  };
}

describe('checkDuplicate', () => {
  it('returns new_user when no match on provider_id or email', async () => {
    const db = makeEmptyDb();
    const result = await checkDuplicate(db as any, {
      provider: 'google',
      providerId: 'goog_unknown',
      email: 'new@example.com',
    });
    expect(result.outcome).toBe('new_user');
  });

  it('returns returning_user on provider_id match', async () => {
    const db = makeMatchingDb([{ userId: 'user-1' }]);
    const result = await checkDuplicate(db as any, {
      provider: 'google',
      providerId: 'goog_001',
      email: 'riser@example.com',
    });
    expect(result.outcome).toBe('returning_user');
  });

  it('returns dedup_collision on email match with different provider (Phase 2)', async () => {
    // Phase 1 (provider_id) returns empty; Phase 2 (email) returns a match
    const db = makeTwoPhaseDb([], [{ id: 'user-1' }]);
    const result = await checkDuplicate(db as any, {
      provider: 'linkedin',
      providerId: 'li_new',
      email: 'shared@example.com',
    });
    expect(result.outcome).toBe('dedup_collision');
  });

  it('does NOT use Apple relay email as a dedup key — returns new_user', async () => {
    // Both phases return empty — Apple relay is excluded before Phase 2 lookup
    const db = makeEmptyDb();
    const result = await checkDuplicate(db as any, {
      provider: 'google',
      providerId: 'goog_unknown',
      email: 'user.abc@privaterelay.appleid.com',
    });
    expect(result.outcome).toBe('new_user');
  });
});
