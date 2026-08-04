import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { config } from '../config';

const FCM_APP_NAME = 'lyftrr-fcm';

let messaging: Messaging | null = null;

/** True when a Firebase service-account path is configured; Android push
 * sends are a no-op otherwise. */
export function isFcmConfigured(): boolean {
  return Boolean(config.FCM_SERVICE_ACCOUNT_PATH);
}

function getFcmMessaging(): Messaging {
  if (!messaging) {
    if (!isFcmConfigured()) throw new Error('fcm_not_configured');
    // Named app (not the default) so this never collides with any other
    // firebase-admin usage elsewhere in the process.
    const app = getApps().find((a) => a.name === FCM_APP_NAME)
      ?? initializeApp({ credential: cert(config.FCM_SERVICE_ACCOUNT_PATH!) }, FCM_APP_NAME);
    messaging = getMessaging(app);
  }
  return messaging;
}

/** Registered device unregistered by FCM (uninstalled app / expired token) —
 * caller should delete the `device_push_tokens` row for this token, not
 * retry it. Mirrors lib/push.ts's PushTokenInvalidError for APNs. */
export class FcmTokenInvalidError extends Error {
  constructor(public readonly token: string) { super('fcm_token_invalid'); }
}

/**
 * Sends an alert push notification to a single Android device. Throws
 * `fcm_not_configured` if the Firebase service account isn't set up —
 * callers (the notification-dispatch worker) treat push as best-effort and
 * catch/log rather than let this fail the underlying event.
 */
export async function sendFcmPush(opts: {
  deviceToken: string;
  title: string;
  body: string;
}): Promise<void> {
  const m = getFcmMessaging();
  try {
    await m.send({
      token: opts.deviceToken,
      notification: { title: opts.title, body: opts.body },
    });
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (
      code === 'messaging/registration-token-not-registered'
      || code === 'messaging/invalid-registration-token'
      || code === 'messaging/invalid-argument'
    ) {
      throw new FcmTokenInvalidError(opts.deviceToken);
    }
    throw err;
  }
}
