// Razorpay's public IFSC lookup — separate from the authenticated RazorPayX X
// API (different host, no auth, no merchant account needed). Used only to
// autofill a bank/branch name in the Add Payout Method form; never used to
// validate a fund account (RazorPayX's own Fund Account Validation does that).
const IFSC_BASE_URL = 'https://ifsc.razorpay.com';

export interface IfscDetails {
  bank: string;
  branch: string;
}

/** Returns null for an unknown/invalid IFSC code (the API responds 404). */
export async function lookupIfsc(code: string): Promise<IfscDetails | null> {
  const res = await fetch(`${IFSC_BASE_URL}/${encodeURIComponent(code)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`[ifsc] GET ${code} → ${res.status}`);
  const body = (await res.json()) as { BANK: string; BRANCH: string };
  return { bank: body.BANK, branch: body.BRANCH };
}
