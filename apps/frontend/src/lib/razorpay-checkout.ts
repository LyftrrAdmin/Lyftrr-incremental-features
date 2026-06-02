declare global {
  interface Window {
    Razorpay: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

interface RazorpayOptions {
  key: string;
  subscription_id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  name: string;
  description: string;
  prefill: { name: string; email: string };
  theme: { color: string };
  handler: (response: RazorpayPaymentResponse) => void;
  modal: { ondismiss: () => void };
}

interface RazorpayInstance {
  open(): void;
}

interface RazorpayPaymentResponse {
  razorpay_payment_id: string;
  razorpay_subscription_id?: string;
  razorpay_order_id?: string;
  razorpay_signature: string;
}

// Legacy subscription checkout types
export interface CheckoutOptions {
  subscriptionId: string;
  userName: string;
  userEmail: string;
  planDisplayName: string;
  onSuccess: (response: RazorpayPaymentResponse) => void;
  onDismiss: () => void;
}

// Order (prepaid) checkout types
export interface OrderCheckoutOptions {
  orderId: string;
  amountPaise: number;
  userName: string;
  userEmail: string;
  planDisplayName: string;
  onSuccess: (response: RazorpayPaymentResponse) => void;
  onDismiss: () => void;
}

import { config } from '@/config';

function loadRazorpayScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window.Razorpay !== 'undefined') {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Razorpay checkout script'));
    document.head.appendChild(script);
  });
}

export async function openSubscriptionCheckout(opts: CheckoutOptions): Promise<void> {
  await loadRazorpayScript();

  const keyId = config.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  if (!keyId) throw new Error('NEXT_PUBLIC_RAZORPAY_KEY_ID is not set');

  const rzp = new window.Razorpay({
    key:             keyId,
    subscription_id: opts.subscriptionId,
    name:            'LYFTRR',
    description:     opts.planDisplayName,
    prefill:         { name: opts.userName, email: opts.userEmail },
    theme:           { color: '#4ECDC4' },
    handler:         opts.onSuccess,
    modal:           { ondismiss: opts.onDismiss },
  });

  rzp.open();
}

export async function validatePromoCode(
  code: string,
  planSlug: string,
): Promise<{ valid: boolean; discountInr?: number; discountPct?: number; finalPriceInr?: number; description?: string; error?: string }> {
  const apiUrl = config.NEXT_PUBLIC_API_URL;
  const res = await fetch(
    `${apiUrl}/api/payments/validate-promo?code=${encodeURIComponent(code)}&planSlug=${encodeURIComponent(planSlug)}`,
  );
  return res.json() as Promise<{ valid: boolean; discountInr?: number; discountPct?: number; finalPriceInr?: number; description?: string; error?: string }>;
}

export async function createSubscription(
  planSlug: string,
  userId: string,
  sessionToken?: string,
  promoCode?: string,
): Promise<{ subscriptionId: string; razorpayKeyId: string; planDisplayName: string; priceInr: number; discountAppliedInr?: number }> {
  const apiUrl = config.NEXT_PUBLIC_API_URL;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sessionToken) headers['Authorization'] = `Bearer ${sessionToken}`;

  const res = await fetch(`${apiUrl}/api/payments/create-subscription`, {
    method:  'POST',
    headers,
    body:    JSON.stringify({ userId, planSlug, promoCode }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(err.error ?? 'subscription_creation_failed');
  }

  return res.json() as Promise<{ subscriptionId: string; razorpayKeyId: string; planDisplayName: string; priceInr: number }>;
}

export interface PlanStatus {
  plan: string;
  active: { planSlug: string; periodStart: string; periodEnd: string } | null;
  queued: { planSlug: string; periodStart: string; periodEnd: string } | null;
}

export async function fetchMyPlanStatus(sessionToken: string): Promise<PlanStatus> {
  const apiUrl = config.NEXT_PUBLIC_API_URL;
  const res = await fetch(`${apiUrl}/api/payments/my-plan-status`, {
    headers: { Authorization: `Bearer ${sessionToken}` },
  });
  if (!res.ok) throw new Error('failed_to_fetch_plan_status');
  return res.json() as Promise<PlanStatus>;
}

export async function createOrder(
  planSlug: string,
  userId: string,
  sessionToken?: string,
  promoCode?: string,
): Promise<{ orderId: string; razorpayKeyId: string; planDisplayName: string; priceInr: number; isStacked: boolean; activeUntil: string | null; stackedPeriodStart: string | null; stackedPeriodEnd: string | null }> {
  const apiUrl = config.NEXT_PUBLIC_API_URL;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sessionToken) headers['Authorization'] = `Bearer ${sessionToken}`;

  const res = await fetch(`${apiUrl}/api/payments/create-order`, {
    method:  'POST',
    headers,
    body:    JSON.stringify({ userId, planSlug, promoCode }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(err.error ?? 'order_creation_failed');
  }

  return res.json() as Promise<{ orderId: string; razorpayKeyId: string; planDisplayName: string; priceInr: number; isStacked: boolean; activeUntil: string | null; stackedPeriodStart: string | null; stackedPeriodEnd: string | null }>;
}

export async function openOrderCheckout(opts: OrderCheckoutOptions): Promise<void> {
  await loadRazorpayScript();

  const keyId = config.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  if (!keyId) throw new Error('NEXT_PUBLIC_RAZORPAY_KEY_ID is not set');

  const rzp = new window.Razorpay({
    key:         keyId,
    order_id:    opts.orderId,
    amount:      opts.amountPaise,
    currency:    'INR',
    name:        'LYFTRR',
    description: opts.planDisplayName,
    prefill:     { name: opts.userName, email: opts.userEmail },
    theme:       { color: '#4ECDC4' },
    handler:     opts.onSuccess,
    modal:       { ondismiss: opts.onDismiss },
  });

  rzp.open();
}

export async function verifyPayment(
  razorpay_order_id: string,
  razorpay_payment_id: string,
  razorpay_signature: string,
): Promise<{ ok: boolean; planSlug: string; isStacked: boolean; activeUntil: string | null; stackedPeriodStart: string | null; stackedPeriodEnd: string | null }> {
  const apiUrl = config.NEXT_PUBLIC_API_URL;
  const res = await fetch(`${apiUrl}/api/payments/verify-payment`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ razorpay_order_id, razorpay_payment_id, razorpay_signature }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(err.error ?? 'verification_failed');
  }

  return res.json() as Promise<{ ok: boolean; planSlug: string; isStacked: boolean; activeUntil: string | null; stackedPeriodStart: string | null; stackedPeriodEnd: string | null }>;
}

// Polls until the webhook has upgraded users.plan (status = 'active').
// Resolves true when active, false if it times out after maxWaitMs.
export async function waitForSubscriptionActivation(
  subscriptionId: string,
  maxWaitMs = 10_000,
  intervalMs = 1_000,
): Promise<boolean> {
  const apiUrl = config.NEXT_PUBLIC_API_URL;
  const deadline = Date.now() + maxWaitMs;

  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${apiUrl}/api/payments/subscription-status/${subscriptionId}`);
      if (res.ok) {
        const data = await res.json() as { isActive: boolean };
        if (data.isActive) return true;
      }
    } catch {
      // network hiccup — keep polling
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return false;
}
