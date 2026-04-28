/**
 * Clerk Webhook Payload Contracts
 *
 * POST /api/webhooks/clerk receives Svix-signed webhook events from Clerk.
 * The handler verifies the signature using the `svix` npm package, then
 * maps each event type to an `auditActionEnum` value and calls adapter.logAuthEvent().
 *
 * Svix signature verification:
 *   const wh = new Webhook(process.env.CLERK_WEBHOOK_SECRET);
 *   const event = wh.verify(rawBody, headers) as ClerkWebhookEvent;
 *
 * Auth failure events (AUTH_FAILURE) are NOT delivered via webhook —
 * Clerk does not push failed authentication events externally.
 * These are caught at the ClerkAuthAdapter layer and written directly to audit_logs.
 *
 * Source: https://clerk.com/docs/integrations/webhooks/overview
 */

// ─── Mapping: Clerk event type → auditActionEnum ─────────────────────────

export const CLERK_EVENT_TO_AUDIT_ACTION = {
  'session.created':  'SIGN_IN',        // user signs in; new Clerk session created
  'session.ended':    'SIGN_OUT',        // user signs out; session terminated
  'user.created':     'SIGN_UP',         // new user account created via Clerk
  'session.token_refreshed': 'TOKEN_REFRESH', // Clerk silently refreshes a session token
} as const;

export type ClerkEventType = keyof typeof CLERK_EVENT_TO_AUDIT_ACTION;

// ─── Shared payload fields ────────────────────────────────────────────────

interface ClerkWebhookBase {
  object: 'event';
  id: string;               // Svix delivery ID (not the Clerk user/session ID)
  created_at: number;       // Unix timestamp (ms)
}

// ─── session.created (SIGN_IN) ────────────────────────────────────────────

export interface ClerkSessionCreatedEvent extends ClerkWebhookBase {
  type: 'session.created';
  data: {
    id: string;                        // Clerk session ID
    user_id: string;                   // Clerk user ID — mapped to our users.clerk_id
    created_at: number;
    /**
     * The strategy used to authenticate this session.
     * Maps to audit_logs.method field.
     * Known values: 'oauth_google', 'oauth_linkedin_oidc', 'email_code', 'password'
     */
    last_active_at: number;
    expire_at: number;
  };
}

// ─── session.ended (SIGN_OUT) ─────────────────────────────────────────────

export interface ClerkSessionEndedEvent extends ClerkWebhookBase {
  type: 'session.ended';
  data: {
    id: string;          // Clerk session ID
    user_id: string;     // Clerk user ID
    created_at: number;
    abandon_at: number;
  };
}

// ─── user.created (SIGN_UP) ───────────────────────────────────────────────

export interface ClerkUserCreatedEvent extends ClerkWebhookBase {
  type: 'user.created';
  data: {
    id: string;               // Clerk user ID
    created_at: number;
    /**
     * The OAuth provider or verification method used for sign-up.
     * Derived from: external_accounts[0].provider or email_addresses[0].verification.strategy
     * We map these to 'google' | 'linkedin' | 'email' for the audit record.
     */
    external_accounts: Array<{ provider: string }>;
    email_addresses: Array<{
      email_address: string;
      verification: { status: string; strategy: string };
    }>;
    // NOTE: email_address and other PII fields are present in the Clerk payload
    // but MUST NOT be logged in audit_logs. Only user_id and method are written.
  };
}

// ─── session.token_refreshed (TOKEN_REFRESH) ─────────────────────────────

export interface ClerkTokenRefreshedEvent extends ClerkWebhookBase {
  type: 'session.token_refreshed';
  data: {
    id: string;       // Clerk session ID
    user_id: string;  // Clerk user ID
    created_at: number;
  };
}

// ─── Union type for all deliverable auth events ───────────────────────────

export type ClerkWebhookEvent =
  | ClerkSessionCreatedEvent
  | ClerkSessionEndedEvent
  | ClerkUserCreatedEvent
  | ClerkTokenRefreshedEvent;

// ─── AUTH_FAILURE (adapter-side only — NOT via webhook) ───────────────────
//
// Written directly by ClerkAuthAdapter.verifyToken() when token verification fails.
// Uses the request IP address as the sole identifier (user identity not yet established).
// IP addresses in this context are not treated as PII for audit logging purposes (per Assumptions).

export interface AuthFailurePayload {
  /** IP address of the request — only available identifier; no user_id */
  ipAddress: string;
  /** Human-readable failure reason, e.g. 'invalid_token', 'expired_token', 'token_not_found' */
  reason: string;
  timestamp: Date;
}

// ─── Normalised audit event written to audit_logs ────────────────────────
//
// The webhook handler and adapter both produce this normalised payload
// before calling adapter.logAuthEvent(). This is the single contract
// that both code paths must satisfy — no PII beyond user_id.

export interface AuditAuthEventPayload {
  action: 'SIGN_IN' | 'SIGN_OUT' | 'SIGN_UP' | 'TOKEN_REFRESH' | 'AUTH_FAILURE';
  /** Clerk user ID, mapped to users.clerk_id. Null for AUTH_FAILURE. */
  userId: string | null;
  /** Authentication method: 'google' | 'linkedin' | 'email'. Null for SIGN_OUT/TOKEN_REFRESH/AUTH_FAILURE. */
  method: 'google' | 'linkedin' | 'email' | null;
  /** IP address. Populated only for AUTH_FAILURE. Null for all other events. */
  ipAddress: string | null;
  /** Failure reason. Populated only for AUTH_FAILURE. */
  reason: string | null;
  timestamp: Date;
}

// ─── HTTP response from the webhook endpoint ─────────────────────────────

export interface ClerkWebhookResponse {
  /** Always true — Clerk ignores non-2xx responses and retries; we ack all valid signatures */
  received: true;
}

// Error response (HTTP 400): { error: 'invalid_signature' | 'unknown_event_type' }
