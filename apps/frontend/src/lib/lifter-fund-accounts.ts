import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type FundAccountType = 'vpa' | 'bank_account';

export interface FundAccount {
  id: string;
  account_type: FundAccountType;
  active: boolean;
  /**
   * False only when this was saved while RazorPayX couldn't run Fund Account
   * Validation (currently: RazorPayX Payouts/Banking isn't activated yet) — not
   * a signal that the details themselves are bad. Always paired with
   * `active: false`; it can never be made primary until it's re-verified.
   */
  verified: boolean;
  /** UPI handle, or a masked bank account (`xxxx1234`) — never the full number. */
  display: string;
  /** Resolved from IFSC at registration time; null for VPA accounts. */
  bank_name: string | null;
  /** Live pass-through from RazorPayX, for Edit pre-fill — never the account number. */
  account_holder_name: string | null;
  ifsc: string | null;
}

export interface IfscDetails {
  bank: string;
  branch: string;
}

export type RegisterFundAccountInput =
  | { account_type: 'vpa'; vpa: { address: string } }
  | { account_type: 'bank_account'; bank_account: { name: string; ifsc: string; account_number: string } };

export interface RegisterFundAccountResponse {
  fund_account_id: string;
  account_type: FundAccountType;
  active: boolean;
  verified: boolean;
  registered_name: string | null;
}

/** Thrown on any non-2xx response; `reason` carries the RazorPayX-specific detail on 422s. */
export class FundAccountError extends Error {
  reason?: string;
  constructor(message: string, reason?: string) {
    super(message);
    this.reason = reason;
  }
}

export async function fetchFundAccounts(signal?: AbortSignal): Promise<FundAccount[]> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/fund-accounts`, { signal });
  if (!res.ok) throw new FundAccountError(`fund_accounts_${res.status}`);
  const body = (await res.json()) as { fund_accounts: FundAccount[] };
  return body.fund_accounts;
}

export async function registerFundAccount(
  input: RegisterFundAccountInput,
  signal?: AbortSignal,
): Promise<RegisterFundAccountResponse> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/fund-accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string; reason?: string };
    throw new FundAccountError(body.error ?? body.message ?? `fund_account_${res.status}`, body.reason);
  }
  return res.json() as Promise<RegisterFundAccountResponse>;
}

export async function makePrimaryFundAccount(
  id: string,
  signal?: AbortSignal,
): Promise<{ id: string; active: boolean }> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/fund-accounts/${id}/primary`, {
    method: 'PATCH',
    signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new FundAccountError(body.error ?? body.message ?? `fund_account_primary_${res.status}`);
  }
  return res.json() as Promise<{ id: string; active: boolean }>;
}

export async function deleteFundAccount(id: string, signal?: AbortSignal): Promise<void> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/fund-accounts/${id}`, {
    method: 'DELETE',
    signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new FundAccountError(body.error ?? body.message ?? `fund_account_delete_${res.status}`);
  }
}

/** Returns `null` for a malformed or unknown IFSC code — used for form autofill, never a hard error. */
export async function lookupIfsc(code: string, signal?: AbortSignal): Promise<IfscDetails | null> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/lifter/fund-accounts/ifsc/${encodeURIComponent(code)}`, {
    signal,
  });
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new FundAccountError(`ifsc_lookup_${res.status}`);
  return res.json() as Promise<IfscDetails>;
}
