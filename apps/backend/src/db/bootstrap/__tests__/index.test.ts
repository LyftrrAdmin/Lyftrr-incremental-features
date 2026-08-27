import { describe, expect, it, vi, beforeEach } from 'vitest';

const { mockEnsureDiscoverPlan, mockEnsureOwnerAccount } = vi.hoisted(() => ({
  mockEnsureDiscoverPlan: vi.fn(),
  mockEnsureOwnerAccount: vi.fn(),
}));
vi.mock('../ensure-discover-plan', () => ({ ensureDiscoverPlan: mockEnsureDiscoverPlan }));
vi.mock('../ensure-owner-account', () => ({ ensureOwnerAccount: mockEnsureOwnerAccount }));

import { runPostMigrationBootstrap } from '../index';

const FAKE_DB = {} as Parameters<typeof runPostMigrationBootstrap>[0];

describe('runPostMigrationBootstrap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnsureDiscoverPlan.mockResolvedValue(undefined);
    mockEnsureOwnerAccount.mockResolvedValue(undefined);
  });

  it('runs both steps when everything succeeds', async () => {
    await runPostMigrationBootstrap(FAKE_DB);

    expect(mockEnsureDiscoverPlan).toHaveBeenCalledWith(FAKE_DB);
    expect(mockEnsureOwnerAccount).toHaveBeenCalledWith(FAKE_DB);
  });

  it('propagates a failure from ensureDiscoverPlan — a missing Discover plan must fail the deploy', async () => {
    mockEnsureDiscoverPlan.mockRejectedValue(new Error('db unreachable'));

    await expect(runPostMigrationBootstrap(FAKE_DB)).rejects.toThrow('db unreachable');
    expect(mockEnsureOwnerAccount).not.toHaveBeenCalled();
  });

  it('does NOT propagate a failure from ensureOwnerAccount — a bad owner-bootstrap value must never take the whole API down', async () => {
    mockEnsureOwnerAccount.mockRejectedValue(new Error('form_password_pwned'));

    await expect(runPostMigrationBootstrap(FAKE_DB)).resolves.toBeUndefined();
    expect(mockEnsureDiscoverPlan).toHaveBeenCalledWith(FAKE_DB);
    expect(mockEnsureOwnerAccount).toHaveBeenCalledWith(FAKE_DB);
  });
});
