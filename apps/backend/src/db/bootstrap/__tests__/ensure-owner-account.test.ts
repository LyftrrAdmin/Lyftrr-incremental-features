import { describe, expect, it, vi, beforeEach } from 'vitest';

const { mockConfig, mockEnsureUserFromClerk, mockSyncClerkAdminMetadata, mockGetUserList, mockCreateUser } =
  vi.hoisted(() => ({
    mockConfig: {
      OWNER_EMAIL: undefined as string | undefined,
      OWNER_DEFAULT_PASSWORD: undefined as string | undefined,
      CLERK_SECRET_KEY: 'sk_test_x',
    },
    mockEnsureUserFromClerk: vi.fn(),
    mockSyncClerkAdminMetadata: vi.fn().mockResolvedValue(undefined),
    mockGetUserList: vi.fn(),
    mockCreateUser: vi.fn(),
  }));

vi.mock('../../../config', () => ({ config: mockConfig }));
vi.mock('../../../services/user-provisioning.service', () => ({
  ensureUserFromClerk: mockEnsureUserFromClerk,
}));
vi.mock('../../../lib/clerk-admin-sync', () => ({
  syncClerkAdminMetadata: mockSyncClerkAdminMetadata,
}));
vi.mock('@clerk/backend', () => ({
  createClerkClient: () => ({
    users: {
      getUserList: mockGetUserList,
      createUser: mockCreateUser,
    },
  }),
}));

function selectChain(rows: unknown[]) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    then: (resolve: (v: unknown[]) => void) => resolve(rows),
  };
  return chain;
}

function makeDb(existingRows: unknown[]) {
  const updateWhere = vi.fn().mockResolvedValue(undefined);
  const updateSet = vi.fn(() => ({ where: updateWhere }));
  const update = vi.fn(() => ({ set: updateSet }));
  const select = vi.fn(() => selectChain(existingRows));
  return { select, update, updateSet, updateWhere };
}

describe('ensureOwnerAccount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfig.OWNER_EMAIL = undefined;
    mockConfig.OWNER_DEFAULT_PASSWORD = undefined;
  });

  it('no-ops when OWNER_EMAIL/OWNER_DEFAULT_PASSWORD are not configured', async () => {
    const { ensureOwnerAccount } = await import('../ensure-owner-account');
    const db = makeDb([]);

    await ensureOwnerAccount(db as unknown as Parameters<typeof ensureOwnerAccount>[0]);

    expect(db.select).not.toHaveBeenCalled();
    expect(mockEnsureUserFromClerk).not.toHaveBeenCalled();
  });

  it('self-heals is_admin/is_owner when the row exists but flags are false', async () => {
    mockConfig.OWNER_EMAIL = 'owner@lyftrr.com';
    mockConfig.OWNER_DEFAULT_PASSWORD = 'a-strong-password';
    const { ensureOwnerAccount } = await import('../ensure-owner-account');
    const db = makeDb([{ id: 'row-1', clerk_id: 'clerk_1', is_admin: false, is_owner: false }]);

    await ensureOwnerAccount(db as unknown as Parameters<typeof ensureOwnerAccount>[0]);

    expect(db.update).toHaveBeenCalledTimes(1);
    expect(db.updateSet).toHaveBeenCalledWith({ is_admin: true, is_owner: true });
    expect(mockSyncClerkAdminMetadata).toHaveBeenCalledWith('clerk_1', true);
    expect(mockEnsureUserFromClerk).not.toHaveBeenCalled();
    expect(mockCreateUser).not.toHaveBeenCalled();
  });

  it('does nothing when the row exists and flags are already true (idempotent no-op)', async () => {
    mockConfig.OWNER_EMAIL = 'owner@lyftrr.com';
    mockConfig.OWNER_DEFAULT_PASSWORD = 'a-strong-password';
    const { ensureOwnerAccount } = await import('../ensure-owner-account');
    const db = makeDb([{ id: 'row-1', clerk_id: 'clerk_1', is_admin: true, is_owner: true }]);

    await ensureOwnerAccount(db as unknown as Parameters<typeof ensureOwnerAccount>[0]);

    expect(db.update).not.toHaveBeenCalled();
    expect(mockSyncClerkAdminMetadata).not.toHaveBeenCalled();
  });

  it('creates a Clerk user with the default password and materializes the DB row when absent', async () => {
    mockConfig.OWNER_EMAIL = 'owner@lyftrr.com';
    mockConfig.OWNER_DEFAULT_PASSWORD = 'a-strong-password';
    mockGetUserList.mockResolvedValue({ data: [] });
    mockCreateUser.mockResolvedValue({ id: 'clerk_new_1' });
    mockEnsureUserFromClerk.mockResolvedValue({ id: 'row-new-1', clerk_id: 'clerk_new_1' });

    const { ensureOwnerAccount } = await import('../ensure-owner-account');
    const db = makeDb([]); // no existing DB row by email

    await ensureOwnerAccount(db as unknown as Parameters<typeof ensureOwnerAccount>[0]);

    expect(mockCreateUser).toHaveBeenCalledWith({
      emailAddress: ['owner@lyftrr.com'],
      password: 'a-strong-password',
    });
    expect(mockEnsureUserFromClerk).toHaveBeenCalledWith('clerk_new_1');
    expect(db.updateSet).toHaveBeenCalledWith({ is_admin: true, is_owner: true });
    expect(mockSyncClerkAdminMetadata).toHaveBeenCalledWith('clerk_new_1', true);
  });

  it('reuses an existing Clerk user by email instead of creating a duplicate (partial-run recovery)', async () => {
    mockConfig.OWNER_EMAIL = 'owner@lyftrr.com';
    mockConfig.OWNER_DEFAULT_PASSWORD = 'a-strong-password';
    mockGetUserList.mockResolvedValue({ data: [{ id: 'clerk_existing_1' }] });
    mockEnsureUserFromClerk.mockResolvedValue({ id: 'row-new-1', clerk_id: 'clerk_existing_1' });

    const { ensureOwnerAccount } = await import('../ensure-owner-account');
    const db = makeDb([]);

    await ensureOwnerAccount(db as unknown as Parameters<typeof ensureOwnerAccount>[0]);

    expect(mockCreateUser).not.toHaveBeenCalled();
    expect(mockEnsureUserFromClerk).toHaveBeenCalledWith('clerk_existing_1');
  });
});
