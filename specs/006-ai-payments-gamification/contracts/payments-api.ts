/**
 * Payments API Contract — Sprint 6
 * Updated 2026-04-20: plans table (data-driven), discover/rise/accelerate naming,
 * DPDPA checkout checkbox, promo code, 7-day guarantee.
 * No card data is ever returned by these endpoints.
 */

// ─── Plan Types (sourced from plans table slug column) ────────────────────────

/** Canonical plan slugs — values must match plans.slug in the DB */
export type PlanSlug = 'discover' | 'rise' | 'accelerate';

export interface PlanDefinition {
  slug: PlanSlug;
  displayName: string;           // e.g. 'Discover', 'Rise', 'Accelerate'
  priceInr: number;              // 0 / 499 / 999
  sessionLimit: number | null;   // null = unlimited
  features: string[];
  isActive: boolean;
}

// GET /api/payments/plans — returns all active plan definitions from plans table
export interface PlansResponse {
  plans: PlanDefinition[];
}

// ─── Promo Code Validation ────────────────────────────────────────────────────

// GET /api/payments/promo/validate?code=:code
export interface PromoValidateResponse {
  valid: boolean;
  discountPct: number | null;    // null when invalid
  message: string | null;        // inline error when invalid, e.g. "Code expired"
}

// ─── Session Payment ──────────────────────────────────────────────────────────

// POST /api/payments/create-order
export interface CreateOrderRequest {
  sessionBookingRef: string;     // temporary reference linking order to pending booking data
  termsAccepted: boolean;        // DPDPA compliance — must be true; API returns 400 if false
  promoCode?: string;            // optional; validated server-side before order creation
}

export interface CreateOrderResponse {
  razorpayOrderId: string;
  amountPaise: number;           // after discount applied
  originalAmountPaise: number;   // before discount (shown in order summary)
  discountPaise: number;         // 0 if no promo code
  currency: 'INR';
  sessionValueDisplay: string;   // e.g., "₹2,500" — formatted for UI display
}

// POST /api/payments/webhook (raw body — HMAC validated)
// No request type exposed: Razorpay sends its own webhook schema
export interface PaymentWebhookAck {
  status: 'ok';
}

// GET /api/payments/status?orderId=:razorpayOrderId
export interface PaymentStatusResponse {
  orderId: string;
  status: 'created' | 'paid' | 'failed';
  sessionId: string | null;      // populated once session is created on payment success
}

// ─── Subscription ─────────────────────────────────────────────────────────────

// POST /api/payments/subscription/create
export interface CreateSubscriptionRequest {
  plan: Exclude<PlanSlug, 'discover'>;
  termsAccepted: boolean;        // DPDPA compliance
  promoCode?: string;
}

export interface CreateSubscriptionResponse {
  razorpaySubscriptionId: string;
  plan: PlanSlug;
  currentPeriodEnd: string;      // ISO-8601
  guaranteeStartAt: string;      // ISO-8601 — 7-day guarantee window start
}

// POST /api/payments/subscription/cancel
export interface CancelSubscriptionResponse {
  plan: PlanSlug;                // remains active until period end
  effectiveFrom: string;         // ISO-8601 — when downgrade to discover takes effect
  razorpaySubscriptionId: string;
}

// GET /api/payments/subscription
export interface SubscriptionStatusResponse {
  plan: PlanSlug;
  planDisplayName: string;       // resolved from plans table
  sessionLimit: number | null;   // null = unlimited (accelerate)
  sessionsUsedThisMonth: number;
  razorpaySubscriptionId: string | null;
  status: 'active' | 'cancelled' | 'past_due' | null;
  currentPeriodEnd: string | null;
  guaranteeStartAt: string | null;
  guaranteeExpiresAt: string | null; // guaranteeStartAt + 7 days; null if not yet paid
}

// ─── Billing History ─────────────────────────────────────────────────────────

export interface BillingEvent {
  id: string;
  type: 'session_payment' | 'subscription_created' | 'subscription_cancelled' | 'refund_issued';
  amountPaise: number | null;
  currency: 'INR' | null;
  date: string;
  description: string;           // e.g., "Session with Carol Smith — ₹2,500"
  razorpayOrderId: string | null;
}

// GET /api/payments/billing-history
export interface BillingHistoryResponse {
  events: BillingEvent[];
  total: number;
}

// ─── Plan Check ───────────────────────────────────────────────────────────────

// GET /api/payments/plan-check — called before session booking to validate quota
export interface PlanCheckResponse {
  allowed: boolean;
  plan: PlanSlug;
  planDisplayName: string;
  sessionsUsed: number;
  sessionLimit: number | null;
  upgradeRequired: boolean;
  upgradeMessage: string | null; // e.g., "Upgrade to Rise for 5 sessions/month"
}
