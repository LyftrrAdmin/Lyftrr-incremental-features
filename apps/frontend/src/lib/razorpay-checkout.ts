declare global {
  interface Window {
    Razorpay: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

interface RazorpayOptions {
  key: string;
  subscription_id: string;
  name: string;
  description: string;
  prefill: { name: string; email: string };
  theme: { color: string };
  handler: (response: RazorpaySuccessResponse) => void;
  modal: { ondismiss: () => void };
}

interface RazorpayInstance {
  open(): void;
}

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}

export interface CheckoutOptions {
  subscriptionId: string;
  userName: string;
  userEmail: string;
  planDisplayName: string;
  onSuccess: (response: RazorpaySuccessResponse) => void;
  onDismiss: () => void;
}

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

  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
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
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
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
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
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

// Polls until the webhook has upgraded users.plan (status = 'active').
// Resolves true when active, false if it times out after maxWaitMs.
export async function waitForSubscriptionActivation(
  subscriptionId: string,
  maxWaitMs = 10_000,
  intervalMs = 1_000,
): Promise<boolean> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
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
