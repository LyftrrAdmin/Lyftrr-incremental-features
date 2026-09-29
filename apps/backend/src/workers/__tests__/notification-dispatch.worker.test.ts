import { describe, expect, it, vi, beforeEach } from 'vitest';

const USER_ID = '550e8400-e29b-41d4-a716-446655440001';

let tokenRows: { token: string; platform: 'ios' | 'android' }[] = [];
let userRows: { email: string }[] = [];

const deleteWhere = vi.fn(() => Promise.resolve());
const deleteFn = vi.fn(() => ({ where: deleteWhere }));

const selectWhere = vi.fn(() => Promise.resolve(tokenRows));
const selectFrom = vi.fn(() => ({ where: selectWhere }));
const select = vi.fn((cols: Record<string, unknown>) => {
  // Distinguish the device-token select from the user-email select by shape.
  if ('email' in cols) {
    return { from: () => ({ where: () => ({ limit: () => Promise.resolve(userRows) }) }) };
  }
  return { from: selectFrom };
});

vi.mock('../../db', () => ({
  getDb: () => ({ select, delete: deleteFn }),
}));

const { PushTokenInvalidError, FcmTokenInvalidError } = vi.hoisted(() => {
  class PushTokenInvalidError extends Error {
    constructor(public readonly token: string) { super('push_token_invalid'); }
  }
  class FcmTokenInvalidError extends Error {
    constructor(public readonly token: string) { super('fcm_token_invalid'); }
  }
  return { PushTokenInvalidError, FcmTokenInvalidError };
});

const isPushConfigured = vi.fn().mockReturnValue(true);
const sendPush = vi.fn().mockResolvedValue(undefined);
vi.mock('../../lib/push', () => ({
  isPushConfigured: (...args: unknown[]) => isPushConfigured(...args),
  sendPush: (...args: unknown[]) => sendPush(...args),
  PushTokenInvalidError,
}));

const isFcmConfigured = vi.fn().mockReturnValue(true);
const sendFcmPush = vi.fn().mockResolvedValue(undefined);
vi.mock('../../lib/fcm', () => ({
  isFcmConfigured: (...args: unknown[]) => isFcmConfigured(...args),
  sendFcmPush: (...args: unknown[]) => sendFcmPush(...args),
  FcmTokenInvalidError,
}));

const isEmailConfigured = vi.fn().mockReturnValue(false);
const sendEmail = vi.fn().mockResolvedValue(undefined);
vi.mock('../../lib/email', () => ({
  getEmailProvider: () => ({
    isConfigured: (...args: unknown[]) => isEmailConfigured(...args),
    send: (...args: unknown[]) => sendEmail(...args),
  }),
}));

import { processNotificationDispatchJob } from '../notification-dispatch.worker';

describe('processNotificationDispatchJob', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isPushConfigured.mockReturnValue(true);
    isFcmConfigured.mockReturnValue(true);
    isEmailConfigured.mockReturnValue(false);
    tokenRows = [];
    userRows = [];
  });

  it('sends via APNs to ios tokens and FCM to android tokens, in the same job', async () => {
    tokenRows = [
      { token: 'ios-tok-1', platform: 'ios' },
      { token: 'android-tok-1', platform: 'android' },
    ];

    await processNotificationDispatchJob({
      userId: USER_ID,
      title: 'Title',
      message: 'Body',
      channels: { push: true, email: false },
    });

    expect(sendPush).toHaveBeenCalledWith({ deviceToken: 'ios-tok-1', title: 'Title', body: 'Body' });
    expect(sendFcmPush).toHaveBeenCalledWith({ deviceToken: 'android-tok-1', title: 'Title', body: 'Body' });
    expect(deleteFn).not.toHaveBeenCalled();
  });

  it('deletes an android token FCM reports as unregistered, without touching ios tokens', async () => {
    tokenRows = [
      { token: 'ios-tok-1', platform: 'ios' },
      { token: 'android-stale', platform: 'android' },
    ];
    sendFcmPush.mockRejectedValueOnce(new FcmTokenInvalidError('android-stale'));

    await processNotificationDispatchJob({
      userId: USER_ID,
      title: 'Title',
      message: 'Body',
      channels: { push: true, email: false },
    });

    expect(deleteWhere).toHaveBeenCalledTimes(1);
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  it('skips android sends (without touching ios) when FCM is not configured', async () => {
    isFcmConfigured.mockReturnValue(false);
    tokenRows = [
      { token: 'ios-tok-1', platform: 'ios' },
      { token: 'android-tok-1', platform: 'android' },
    ];

    await processNotificationDispatchJob({
      userId: USER_ID,
      title: 'Title',
      message: 'Body',
      channels: { push: true, email: false },
    });

    expect(sendPush).toHaveBeenCalledTimes(1);
    expect(sendFcmPush).not.toHaveBeenCalled();
  });

  it('skips ios sends (without touching android) when APNs is not configured', async () => {
    isPushConfigured.mockReturnValue(false);
    tokenRows = [
      { token: 'ios-tok-1', platform: 'ios' },
      { token: 'android-tok-1', platform: 'android' },
    ];

    await processNotificationDispatchJob({
      userId: USER_ID,
      title: 'Title',
      message: 'Body',
      channels: { push: true, email: false },
    });

    expect(sendPush).not.toHaveBeenCalled();
    expect(sendFcmPush).toHaveBeenCalledTimes(1);
  });

  it('does not query device tokens at all when push is disabled for this job', async () => {
    await processNotificationDispatchJob({
      userId: USER_ID,
      title: 'Title',
      message: 'Body',
      channels: { push: false, email: false },
    });

    expect(selectFrom).not.toHaveBeenCalled();
  });

  it('sends the email channel as a branded HTML email plus the plain-text fallback', async () => {
    isEmailConfigured.mockReturnValue(true);
    userRows = [{ email: 'riser@example.com' }];

    await processNotificationDispatchJob({
      userId: USER_ID,
      title: 'Your session was cancelled',
      message: 'Asha <b>cancelled</b> your session.',
      channels: { push: false, email: true },
    });

    expect(sendEmail).toHaveBeenCalledTimes(1);
    const sent = sendEmail.mock.calls[0]?.[0] as { to: string; subject: string; htmlBody: string; textBody: string };
    expect(sent.to).toBe('riser@example.com');
    expect(sent.subject).toBe('Your session was cancelled');
    expect(sent.htmlBody).toContain('LYFTRR');
    expect(sent.htmlBody).toContain('Asha &lt;b&gt;cancelled&lt;/b&gt; your session.');
    expect(sent.htmlBody).not.toContain('<b>cancelled</b>');
    expect(sent.textBody).toBe('Asha <b>cancelled</b> your session.');
  });
});
