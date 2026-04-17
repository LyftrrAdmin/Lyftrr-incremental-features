/**
 * Payments API Contract — Sprint 6
 * Razorpay session payments, subscription plans, and billing history.
 * No card data is ever returned by these endpoints.
 */

// ─── Session Payment ──────────────────────────────────────────────────────────

// POST /api/payments/create-order
export interface CreateOrderRequest {
  sessionBookingRef: string; // temporary reference linking order to pending booking data
}

export interface CreateOrderResponse {
  razorpayOrderId: string;
  amountPaise: number;
  currency: 'INR';
  sessionValueDisplay: string; // e.g., "₹2,500" — formatted for UI display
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
  sessionId: string | null; // populated once session is created on payment success
}

// ─── Subscription ─────────────────────────────────────────────────────────────

export type PlanType = 'free' | 'pro' | 'pro_plus';

// POST /api/payments/subscription/create
export interface CreateSubscriptionRequest {
  plan: Exclude<PlanType, 'free'>;
}

export interface CreateSubscriptionResponse {
  razorpaySubscriptionId: string;
  plan: PlanType;
  currentPeriodEnd: string; // ISO-8601
}

// POST /api/payments/subscription/cancel
export interface CancelSubscriptionResponse {
  plan: PlanType;            // remains active until period end
  effectiveFrom: string;     // ISO-8601 — when downgrade to Free takes effect
  razorpaySubscriptionId: string;
}

// GET /api/payments/subscription
export interface SubscriptionStatusResponse {
  plan: PlanType;
  sessionLimit: number | null; // null = unlimited (Pro+)
  sessionsUsedThisMonth: number;
  razorpaySubscriptionId: string | null;
  status: 'active' | 'cancelled' | 'past_due' | null;
  currentPeriodEnd: string | null;
}

// ─── Billing History ─────────────────────────────────────────────────────────

export interface BillingEvent {
  id: string;
  type: 'session_payment' | 'subscription_created' | 'subscription_cancelled' | 'refund_issued';
  amountPaise: number | null;
  currency: 'INR' | null;
  date: string;
  description: string; // e.g., "Session with Carol Smith — ₹2,500"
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
  plan: PlanType;
  sessionsUsed: number;
  sessionLimit: number | null;
  upgradeRequired: boolean;
  upgradeMessage: string | null; // e.g., "Upgrade to Pro for 5 sessions/month"
}
