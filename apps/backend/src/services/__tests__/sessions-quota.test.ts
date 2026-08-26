import { describe, expect, it, vi, beforeEach } from 'vitest';

// Scope note: this mocks the DB chain, so it verifies the JS-level wiring
// (db.select/.from/.where get called, the resolved row's count passes
// through correctly, a missing row defaults to 0) — it does NOT verify the
// actual SQL date-range/status-filter semantics, since the mock returns
// whatever rows it's told to regardless of the where-clause content. That
// real SQL correctness (does created_at actually land in the right UTC
// month, does CANCELLED actually get excluded) needs a live Postgres — see
// __tests__/sessions/booking.integration.test.ts, which already covers this
// function's caller (bookSession) once a real DB is available to run it
// against (not available in this sandbox as of 2026-08-26).
function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));
vi.mock('../../db', () => ({ getDb: mockGetDb }));

beforeEach(() => {
  vi.resetModules();
  mockGetDb.mockReset();
});

describe('sessionsBookedThisMonthByRiser', () => {
  it('returns the count from the resolved row', async () => {
    const select = vi.fn(() => selectChain([{ n: 3 }]));
    mockGetDb.mockReturnValue({ select });
    const { sessionsBookedThisMonthByRiser } = await import('../sessions.service');

    const result = await sessionsBookedThisMonthByRiser('riser-1');

    expect(result).toBe(3);
  });

  it('defaults to 0 when the query returns no row at all', async () => {
    const select = vi.fn(() => selectChain([]));
    mockGetDb.mockReturnValue({ select });
    const { sessionsBookedThisMonthByRiser } = await import('../sessions.service');

    const result = await sessionsBookedThisMonthByRiser('riser-1');

    expect(result).toBe(0);
  });

  it('defaults to 0 when the resolved row has a null/undefined count', async () => {
    const select = vi.fn(() => selectChain([{ n: undefined }]));
    mockGetDb.mockReturnValue({ select });
    const { sessionsBookedThisMonthByRiser } = await import('../sessions.service');

    const result = await sessionsBookedThisMonthByRiser('riser-1');

    expect(result).toBe(0);
  });

  it('queries the sessions table with a where clause (real filter contents need the integration test)', async () => {
    const chain = selectChain([{ n: 0 }]);
    const select = vi.fn(() => chain);
    mockGetDb.mockReturnValue({ select });
    const { sessionsBookedThisMonthByRiser } = await import('../sessions.service');

    await sessionsBookedThisMonthByRiser('riser-42');

    expect(select).toHaveBeenCalledTimes(1);
    expect(chain.from).toHaveBeenCalledTimes(1);
    expect(chain.where).toHaveBeenCalledTimes(1);
    // The single where() argument is a drizzle `and(...)` SQL object — not
    // practical to assert its internals without a real query builder/DB, but
    // we can at least confirm something was actually passed, not undefined.
    expect((chain.where as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]).toBeDefined();
  });
});
