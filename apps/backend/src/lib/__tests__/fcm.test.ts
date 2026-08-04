import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('isFcmConfigured', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('is false when FCM_SERVICE_ACCOUNT_PATH is unset', async () => {
    vi.doMock('../../config', () => ({ config: { FCM_SERVICE_ACCOUNT_PATH: undefined } }));
    const { isFcmConfigured } = await import('../fcm');
    expect(isFcmConfigured()).toBe(false);
  });

  it('is true when FCM_SERVICE_ACCOUNT_PATH is set', async () => {
    vi.doMock('../../config', () => ({ config: { FCM_SERVICE_ACCOUNT_PATH: '/tmp/fake-service-account.json' } }));
    const { isFcmConfigured } = await import('../fcm');
    expect(isFcmConfigured()).toBe(true);
  });

  it('sendFcmPush throws fcm_not_configured when unset', async () => {
    vi.doMock('../../config', () => ({ config: { FCM_SERVICE_ACCOUNT_PATH: undefined } }));
    const { sendFcmPush } = await import('../fcm');
    await expect(
      sendFcmPush({ deviceToken: 'tok', title: 't', body: 'b' }),
    ).rejects.toThrow('fcm_not_configured');
  });
});
