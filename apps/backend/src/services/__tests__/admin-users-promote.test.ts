import { describe, expect, it, vi, beforeEach } from 'vitest';

const { mockGetDb, mockSyncClerkAdminMetadata } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
  mockSyncClerkAdminMetadata: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../db', () => ({ getDb: mockGetDb }));
vi.mock('../../lib/clerk-admin-sync', () => ({ syncClerkAdminMetadata: mockSyncClerkAdminMetadata }));

function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    leftJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    offset: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

const EXISTING_ROW = {
  id: 'target-1',
  clerk_id: 'clerk_target_1',
  name: 'Target User',
  email: 'target@lyftrr.com',
  phone: null,
  avatar_url: null,
  user_type: 'riser',
  plan: 'discover',
  is_admin: false,
  is_owner: false,
  account_status: 'active',
  suspended_at: null,
  suspended_reason: null,
  suspended_by: null,
  created_at: new Date('2026-01-01T00:00:00.000Z'),
};

function makeDb(loadUserRowResult: unknown[], updatedRow: unknown) {
  const insertValues = vi.fn().mockResolvedValue(undefined);
  const insert = vi.fn(() => ({ values: insertValues }));
  const returning = vi.fn().mockResolvedValue([updatedRow]);
  const updateWhere = vi.fn(() => ({ returning }));
  const updateSet = vi.fn(() => ({ where: updateWhere }));
  const update = vi.fn(() => ({ set: updateSet }));
  const select = vi.fn(() => selectChain(loadUserRowResult));
  return { select, insert, insertValues, update, updateSet, updateWhere, returning };
}

describe('promoteToAdmin / demoteAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('promoteToAdmin sets is_admin, syncs Clerk metadata, and writes an ADMIN_ACTION audit row', async () => {
    const db = makeDb([EXISTING_ROW], { ...EXISTING_ROW, is_admin: true });
    mockGetDb.mockReturnValue(db);
    const { promoteToAdmin } = await import('../admin-users.service');

    const result = await promoteToAdmin('actor-1', 'target-1');

    expect(db.updateSet).toHaveBeenCalledWith(expect.objectContaining({ is_admin: true }));
    expect(mockSyncClerkAdminMetadata).toHaveBeenCalledWith('clerk_target_1', true);
    expect(db.insertValues).toHaveBeenCalledWith(
      expect.objectContaining({ actor_user_id: 'actor-1', action: 'ADMIN_ACTION', entity_id: 'target-1' }),
    );
    expect(result.is_admin).toBe(true);
  });

  it('promoteToAdmin throws UserNotFoundError when the target does not exist', async () => {
    const db = makeDb([], null);
    mockGetDb.mockReturnValue(db);
    const { promoteToAdmin, UserNotFoundError } = await import('../admin-users.service');

    await expect(promoteToAdmin('actor-1', 'missing-1')).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('demoteAdmin sets is_admin false and syncs Clerk metadata for a non-owner admin', async () => {
    const adminRow = { ...EXISTING_ROW, is_admin: true, is_owner: false };
    const db = makeDb([adminRow], { ...adminRow, is_admin: false });
    mockGetDb.mockReturnValue(db);
    const { demoteAdmin } = await import('../admin-users.service');

    const result = await demoteAdmin('actor-1', 'target-1');

    expect(db.updateSet).toHaveBeenCalledWith(expect.objectContaining({ is_admin: false }));
    expect(mockSyncClerkAdminMetadata).toHaveBeenCalledWith('clerk_target_1', false);
    expect(result.is_admin).toBe(false);
  });

  it('demoteAdmin rejects demoting the protected owner and never touches the DB row or Clerk', async () => {
    const ownerRow = { ...EXISTING_ROW, id: 'owner-1', clerk_id: 'clerk_owner_1', is_admin: true, is_owner: true };
    const db = makeDb([ownerRow], null);
    mockGetDb.mockReturnValue(db);
    const { demoteAdmin, CannotDemoteOwnerError } = await import('../admin-users.service');

    await expect(demoteAdmin('actor-1', 'owner-1')).rejects.toBeInstanceOf(CannotDemoteOwnerError);
    expect(db.update).not.toHaveBeenCalled();
    expect(mockSyncClerkAdminMetadata).not.toHaveBeenCalled();
  });
});

describe('listAdmins', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns admins with is_owner surfaced on each row', async () => {
    const countChain = selectChain([{ total: 1 }]);
    const rowsChain = selectChain([{ ...EXISTING_ROW, is_admin: true, is_owner: true }]);
    let call = 0;
    const select = vi.fn(() => (call++ === 0 ? countChain : rowsChain));
    mockGetDb.mockReturnValue({ select });
    const { listAdmins } = await import('../admin-users.service');

    const result = await listAdmins({ page: 1, limit: 20 });

    expect(result.total).toBe(1);
    expect(result.admins).toHaveLength(1);
    expect(result.admins[0]).toEqual(expect.objectContaining({ is_owner: true, is_admin: true }));
  });
});
