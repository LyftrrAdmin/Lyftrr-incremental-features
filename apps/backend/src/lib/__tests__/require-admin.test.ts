import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

const { mockVerifyToken, mockGetUser, mockGetDb } = vi.hoisted(() => ({
  mockVerifyToken: vi.fn(),
  mockGetUser: vi.fn(),
  mockGetDb: vi.fn(),
}));

vi.mock('@clerk/backend', () => ({
  verifyToken: mockVerifyToken,
  createClerkClient: () => ({ users: { getUser: mockGetUser } }),
}));
vi.mock('../../db', () => ({ getDb: mockGetDb }));

function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

// resolveAdmin's own `{id, is_admin}` select happens first, then
// requireOwnerUser's `{is_owner}` select — sequential, per-call rows.
function makeDb(selects: unknown[][]) {
  let i = 0;
  const select = vi.fn(() => selectChain(selects[i++] ?? []));
  return { select };
}

function fakeReq(): Request {
  return { headers: { authorization: 'Bearer faketoken' } } as unknown as Request;
}

function fakeRes(): Response {
  const res: Partial<Response> = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res as Response;
}

describe('requireOwnerUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyToken.mockResolvedValue({ sub: 'clerk_user_1' });
    mockGetUser.mockResolvedValue({ privateMetadata: {} }); // not admin via Clerk legacy role
  });

  it('returns the userId when the caller is admin and is_owner is true', async () => {
    const { requireOwnerUser } = await import('../require-admin');
    mockGetDb.mockReturnValue(makeDb([
      [{ id: 'db-user-1', is_admin: true }], // resolveAdmin
      [{ is_owner: true }],                  // requireOwnerUser's own check
    ]));

    const req = fakeReq();
    const res = fakeRes();
    const result = await requireOwnerUser(req, res);

    expect(result).toEqual({ userId: 'db-user-1' });
    expect(res.status).not.toHaveBeenCalled();
  });

  it('403s a non-owner admin (is_admin true, is_owner false)', async () => {
    const { requireOwnerUser } = await import('../require-admin');
    mockGetDb.mockReturnValue(makeDb([
      [{ id: 'db-user-1', is_admin: true }],
      [{ is_owner: false }],
    ]));

    const req = fakeReq();
    const res = fakeRes();
    const result = await requireOwnerUser(req, res);

    expect(result).toBeNull();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: 'owner_required' });
  });

  it('403s a non-admin caller before ever checking is_owner', async () => {
    const { requireOwnerUser } = await import('../require-admin');
    mockGetDb.mockReturnValue(makeDb([
      [{ id: 'db-user-1', is_admin: false }],
    ]));

    const req = fakeReq();
    const res = fakeRes();
    const result = await requireOwnerUser(req, res);

    expect(result).toBeNull();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: 'forbidden' });
  });

  it('401s when there is no bearer token at all', async () => {
    const { requireOwnerUser } = await import('../require-admin');
    mockGetDb.mockReturnValue(makeDb([]));

    const req = { headers: {} } as unknown as Request;
    const res = fakeRes();
    const result = await requireOwnerUser(req, res);

    expect(result).toBeNull();
    expect(res.status).toHaveBeenCalledWith(401);
  });
});
