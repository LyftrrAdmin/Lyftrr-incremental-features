import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';

export type FundAccountType = 'vpa' | 'bank_account';

export interface FundAccount {
  id: string;
  account_type: FundAccountType;
  active: boolean;
  /** UPI handle, or a masked bank account (`xxxx1234`) — never the full number. */
  display: string;
}

export type RegisterFundAccountInput =
  | { account_type: 'vpa'; vpa: { address: string } }
  | { account_type: 'bank_account'; bank_account: { name: string; ifsc: string; account_number: string } };

export interface RegisterFundAccountResponse {
  fund_account_id: string;
  account_type: FundAccountType;
  active: boolean;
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
