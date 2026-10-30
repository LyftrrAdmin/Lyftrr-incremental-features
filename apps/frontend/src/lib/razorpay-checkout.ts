declare global {
  interface Window {
    Razorpay: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

interface RazorpayOptions {
  key: string;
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
  razorpay_order_id?: string;
  razorpay_signature: string;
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
  sessionToken: string,
  promoCode?: string,
): Promise<{ orderId: string; razorpayKeyId: string; planDisplayName: string; priceInr: number; isStacked: boolean; activeUntil: string | null; stackedPeriodStart: string | null; stackedPeriodEnd: string | null }> {
  const apiUrl = config.NEXT_PUBLIC_API_URL;

  const res = await fetch(`${apiUrl}/api/payments/create-order`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionToken}` },
    body:    JSON.stringify({ planSlug, promoCode }),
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
