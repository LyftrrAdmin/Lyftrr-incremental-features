import { config } from '../config';

const BASE_URL = 'https://api.razorpay.com/v1';

function authHeader(): string {
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret } = config;
  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set for RazorPayX');
  }
  return 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
}

export interface RazorpayXErrorBody {
  error?: { code?: string; description?: string; field?: string };
}

// Carries the upstream status + parsed body so callers can distinguish a
// client-input rejection (400s — bad VPA/IFSC/account number, surfaceable to
// the user) from a genuine RazorPayX-side failure (5xx/network — ours to log
// and treat as a real error), instead of every caller having to string-match
// a generic Error's message.
export class RazorpayXApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: RazorpayXErrorBody,
  ) {
    super(`[razorpayx] ${status}: ${body.error?.description ?? JSON.stringify(body)}`);
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: authHeader(),
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as RazorpayXErrorBody;
    throw new RazorpayXApiError(res.status, err);
  }

  return res.json() as T;
}

// ── Types ──────────────────────────────────────────────────────────────────

export interface RazorpayXContact {
  id: string;
  name: string;
  email?: string;
  contact?: string;
  type: string;
  active: boolean;
}

export interface RazorpayXFundAccount {
  id: string;
  contact_id: string;
  account_type: 'vpa' | 'bank_account';
  vpa?: { address: string };
  bank_account?: { name: string; ifsc: string; account_number: string };
  active: boolean;
}

export interface RazorpayXPayout {
  id: string;
  fund_account_id: string;
  amount: number;
  currency: string;
  mode: string;
  status: string;
  utr?: string;
  failure_reason?: string;
}

export interface RazorpayXFundAccountValidation {
  id: string;
  entity: 'fund_account_validation';
  fund_account_id: string;
  status: 'created' | 'completed' | 'failed';
  results?: {
    // null while the async validation is still pending (status: 'created')
    account_status: 'active' | 'invalid' | null;
    registered_name?: string;
  };
  error?: {
    code: string;
    description: string;
  };
}

export type CreateFundAccountParams =
  | { contact_id: string; account_type: 'vpa'; vpa: { address: string } }
  | {
      contact_id: string;
      account_type: 'bank_account';
      bank_account: { name: string; ifsc: string; account_number: string };
    };

// ── API calls ──────────────────────────────────────────────────────────────

export function createContact(params: {
  name: string;
  email?: string;
  contact?: string;
  type: 'vendor';
}): Promise<RazorpayXContact> {
  return request<RazorpayXContact>('POST', '/contacts', params);
}

export function createFundAccount(params: CreateFundAccountParams): Promise<RazorpayXFundAccount> {
  return request<RazorpayXFundAccount>('POST', '/fund_accounts', params);
}

export function getFundAccounts(contactId: string): Promise<{ items: RazorpayXFundAccount[] }> {
  return request<{ items: RazorpayXFundAccount[] }>(
    'GET',
    `/fund_accounts?contact_id=${encodeURIComponent(contactId)}`,
  );
}

/**
 * Validates a fund account via RazorPayX FAV.
 * VPA: resolution check only (no money moved).
 * Bank account: ₹1 penny drop to confirm account is active.
 * Requires RAZORPAYX_ACCOUNT_NUMBER — the merchant's RazorPayX balance account.
 */
export function validateFundAccount(params: {
  account_number: string;
  fund_account_id: string;
  account_type: 'vpa' | 'bank_account';
}): Promise<RazorpayXFundAccountValidation> {
  const body: Record<string, unknown> = {
    account_number: params.account_number,
    fund_account: { id: params.fund_account_id },
    // NB: no `currency` — FAV rejects it (unlike the Payouts API).
  };
  if (params.account_type === 'bank_account') {
    body['amount'] = 100; // ₹1 penny drop
  }
  // `validations` is a sub-resource of `fund_accounts` (plural).
  return request<RazorpayXFundAccountValidation>('POST', '/fund_accounts/validations', body);
}

/**
 * Fetches a Fund Account Validation by id. FAV is asynchronous — the initial
 * POST returns `status: 'created'` with `results.account_status: null`, which
 * resolves to `active`/`invalid` shortly after. Poll this to observe the result.
 */
export function getFundAccountValidation(
  validationId: string,
): Promise<RazorpayXFundAccountValidation> {
  return request<RazorpayXFundAccountValidation>(
    'GET',
    `/fund_accounts/validations/${encodeURIComponent(validationId)}`,
  );
}

/** Deactivates a fund account in RazorPayX — used to clean up after validation failure. */
export function deactivateFundAccount(fundAccountId: string): Promise<RazorpayXFundAccount> {
  return request<RazorpayXFundAccount>('PATCH', `/fund_accounts/${fundAccountId}`, {
    active: false,
  });
}

/**
 * Reactivates a previously-deactivated fund account — used by "Make Primary" to
 * switch a lifter's payout destination back to an account that isn't the current
 * one. Same endpoint as deactivateFundAccount, just the other direction; RazorPayX's
 * activate-or-deactivate API treats both as a plain toggle with no extra conditions.
 */
export function activateFundAccount(fundAccountId: string): Promise<RazorpayXFundAccount> {
  return request<RazorpayXFundAccount>('PATCH', `/fund_accounts/${fundAccountId}`, {
    active: true,
  });
}

/**
 * Creates a payout. Pass `idempotencyKey` (RazorPayX `X-Payout-Idempotency`
 * header) so a retry of the same logical payout — e.g. a BullMQ job that fired
 * the payout but died before committing to our DB — returns the original payout
 * instead of moving the money a second time. Key on something stable per payout
 * (the session_payment id).
 */
export function createPayout(
  params: {
    account_number: string;
    fund_account_id: string;
    amount: number;
    currency: 'INR';
    mode: 'UPI' | 'NEFT' | 'IMPS' | 'RTGS';
    purpose: 'payout';
    queue_if_low_balance?: boolean;
    narration?: string;
  },
  idempotencyKey?: string,
): Promise<RazorpayXPayout> {
  return request<RazorpayXPayout>(
    'POST',
    '/payouts',
    params,
    idempotencyKey ? { 'X-Payout-Idempotency': idempotencyKey } : undefined,
  );
}
