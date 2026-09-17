/**
 * Server-side RevenueCat REST API v1 client — used to independently verify a
 * subscriber's real entitlement state, never to trust a client's own claim
 * about it. See routes/payments.ts's POST /verify-revenuecat and
 * routes/webhooks/revenuecat.ts for the two callers.
 *
 * Schema below reflects RevenueCat's long-stable v1 "Get Subscriber"
 * response shape (entitlements/subscriptions keyed maps with expires_date,
 * store, is_sandbox, etc). Not independently re-confirmed against RC's live
 * OpenAPI spec while building this — per
 * mobile-subscription-billing-backend-plan.md §3's own hedge, API surfaces
 * do shift. Verify against a real RC sandbox response before this goes live,
 * and prefer widening RevenueCatEntitlement/RevenueCatSubscription (they're
 * intentionally read with optional chaining throughout) over assuming a
 * mismatch means the whole approach is wrong.
 */
import { config } from '../config';

const REVENUECAT_API_BASE = 'https://api.revenuecat.com/v1';

export interface RevenueCatEntitlement {
  expires_date: string | null;
  product_identifier: string;
  purchase_date: string;
  grace_period_expires_date?: string | null;
}

export interface RevenueCatSubscription {
  expires_date: string | null;
  store: 'app_store' | 'play_store' | 'stripe' | 'promotional' | 'amazon' | 'mac_app_store' | string;
  is_sandbox: boolean;
  purchase_date: string;
  original_purchase_date?: string;
  unsubscribe_detected_at?: string | null;
  billing_issues_detected_at?: string | null;
}

export interface RevenueCatSubscriber {
  original_app_user_id: string;
  entitlements: Record<string, RevenueCatEntitlement>;
  subscriptions: Record<string, RevenueCatSubscription>;
}

export class RevenueCatApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'RevenueCatApiError';
  }
}

export class RevenueCatNotConfiguredError extends Error {
  constructor() {
    super('REVENUECAT_SECRET_API_KEY is not set');
    this.name = 'RevenueCatNotConfiguredError';
  }
}

/**
 * Fetches a subscriber's real, RC-verified entitlement/subscription state.
 * Throws RevenueCatNotConfiguredError if the secret key isn't set (a
 * deployment/config problem, distinct from RC genuinely having no record of
 * this subscriber, which is a normal `null` return — e.g. a user who hasn't
 * purchased anything on mobile yet).
 */
export async function fetchRevenueCatSubscriber(appUserId: string): Promise<RevenueCatSubscriber | null> {
  if (!config.REVENUECAT_SECRET_API_KEY) {
    throw new RevenueCatNotConfiguredError();
  }

  const res = await fetch(`${REVENUECAT_API_BASE}/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: {
      Authorization: `Bearer ${config.REVENUECAT_SECRET_API_KEY}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 404) {
    return null; // RC has never seen this app_user_id — not an error, just "no purchase yet"
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new RevenueCatApiError(res.status, `RevenueCat API returned ${res.status}: ${body.slice(0, 500)}`);
  }

  const json = (await res.json()) as { subscriber: RevenueCatSubscriber };
  return json.subscriber;
}

/**
 * Is `entitlementId` currently active for this subscriber, per RC's own
 * verified state? Mirrors how RC's SDK-side CustomerInfo.entitlements
 * .active[...] is derived: an expires_date in the future, or null (lifetime/
 * non-expiring entitlement — e.g. a non-renewing purchase).
 */
export function isEntitlementActive(subscriber: RevenueCatSubscriber, entitlementId: string, now = new Date()): boolean {
  const entitlement = subscriber.entitlements[entitlementId];
  if (!entitlement) return false;
  if (entitlement.expires_date === null) return true;
  return new Date(entitlement.expires_date).getTime() > now.getTime();
}

/** The underlying store subscription for an active entitlement, if any — used to read `store`/`is_sandbox`. */
export function subscriptionFor(subscriber: RevenueCatSubscriber, productId: string): RevenueCatSubscription | undefined {
  return subscriber.subscriptions[productId];
}
