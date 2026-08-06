import fs from 'fs';
import { ApnsClient, Notification, Host, ApnsError } from 'apns2';
import { config } from '../config';

let client: ApnsClient | null = null;

/** True when all 4 APNs env vars are set; push sends are a no-op otherwise. */
export function isPushConfigured(): boolean {
  return Boolean(
    config.APNS_TEAM_ID && config.APNS_KEY_ID && config.APNS_SIGNING_KEY_PATH && config.APNS_BUNDLE_ID,
  );
}

function getClient(): ApnsClient {
  if (!client) {
    if (!isPushConfigured()) throw new Error('push_not_configured');
    client = new ApnsClient({
      team:         config.APNS_TEAM_ID!,
      keyId:        config.APNS_KEY_ID!,
      signingKey:   fs.readFileSync(config.APNS_SIGNING_KEY_PATH!),
      defaultTopic: config.APNS_BUNDLE_ID!,
      host:         config.APNS_ENVIRONMENT === 'production' ? Host.production : Host.development,
    });
  }
  return client;
}

/** Registered devices unregistered by APNs (uninstalled/expired token) — caller
 * should delete the `device_push_tokens` row for this token, not retry it. */
export class PushTokenInvalidError extends Error {
  constructor(public readonly token: string) { super('push_token_invalid'); }
}

/**
 * Sends an alert push notification to a single device. Throws `push_not_configured`
 * if APNs isn't set up — callers (the notification-dispatch worker) treat push as
 * best-effort and catch/log rather than let this fail the underlying event.
 */
export async function sendPush(opts: {
  deviceToken: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}): Promise<void> {
  const c = getClient();
  const notification = new Notification(opts.deviceToken, {
    alert: { title: opts.title, body: opts.body },
    data:  opts.data,
    sound: 'default',
  });
  try {
    await c.send(notification);
  } catch (err) {
    if (err instanceof ApnsError && (err.reason === 'Unregistered' || err.reason === 'BadDeviceToken')) {
      throw new PushTokenInvalidError(opts.deviceToken);
    }
    throw err;
  }
}
