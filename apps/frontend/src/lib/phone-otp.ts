/**
 * Client for our own backend's MSG91-backed phone OTP endpoints — used by
 * OtpPanel (sign-in) and VerifyPhonePanel (registration-time verification).
 * See _command-center/docs/msg91-clerk-mobile-otp-auth-spec.md.
 *
 * send-otp/verify-otp (sign-in) are unauthenticated by design — the OTP
 * itself is the credential and no session exists yet. verify-phone
 * (registration) runs AFTER email verification has already created a real
 * session (VerifyEmailPanel -> setActive -> VerifyPhonePanel), so it carries
 * the Clerk session bearer token like any other authenticated call.
 */
import { config } from "@/config";
import { authedFetch } from "@/lib/authed-fetch";

export type OtpErrorCode =
  | "validation_error"
  | "invalid_otp"
  | "otp_expired"
  | "unknown"
  | "no_account_for_phone"
  | "ambiguous_account"
  | "rate_limited"
  | "otp_not_configured"
  | "otp_provider_error"
  | "unauthorized"
  | "phone_already_in_use"
  | "network_error";

export class OtpApiError extends Error {
  constructor(public readonly code: OtpErrorCode, public readonly retryAfterSeconds?: number) {
    super(code);
    this.name = "OtpApiError";
  }
}

/**
 * Shared copy for a rate-limited send-otp (used by both OtpPanel and
 * VerifyPhonePanel's auto-send-on-mount and Resend handlers) — must contain
 * "Too many" so each panel's own `isLocked = error.includes("Too many")`
 * check picks it up. `retryAfterSeconds` distinguishes the 30s cooldown from
 * the 24h daily cap so the message doesn't understate a day-long wait as a
 * minute.
 */
export function formatOtpRateLimitMessage(retryAfterSeconds: number | undefined): string {
  const seconds = retryAfterSeconds ?? 30;
  if (seconds > 3600) {
    const hours = Math.ceil(seconds / 3600);
    return `Too many codes requested for this number — try again in ${hours} hour${hours === 1 ? "" : "s"}`;
  }
  if (seconds > 60) {
    const minutes = Math.ceil(seconds / 60);
    return `Too many attempts — try again in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return `Too many attempts — try again in ${seconds}s`;
}

async function postJson<T>(path: string, body: unknown, opts: { authed?: boolean } = {}): Promise<T> {
  let res: Response;
  try {
    const doFetch = opts.authed ? authedFetch : fetch;
    res = await doFetch(`${config.NEXT_PUBLIC_API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new OtpApiError("network_error");
  }

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = (json.error as OtpErrorCode | undefined) ?? "unknown";
    throw new OtpApiError(code, json.retryAfterSeconds as number | undefined);
  }
  return json as T;
}

/**
 * Registration: checks whether `phone` is free before the sign-up even
 * starts — called from RegisterPanel at submit time, mirroring Clerk's own
 * inline email-duplicate check at that same step (phone can't reuse that
 * mechanism since it's never attached to signUp.create() — see verify-phone).
 */
export function checkPhoneAvailable(phone: string): Promise<{ available: boolean }> {
  return postJson("/api/auth/check-phone", { phone });
}

/** Sends an OTP SMS to `phone` (E.164). Shared by sign-in and registration verification. */
export function sendPhoneOtp(phone: string): Promise<{ sent: true }> {
  return postJson("/api/auth/send-otp", { phone });
}

/** Sign-in: verifies the OTP and, if the phone is linked to an existing account, returns a one-time Clerk sign-in ticket. */
export function verifyOtpForSignIn(phone: string, otp: string): Promise<{ ticket: string }> {
  return postJson("/api/auth/verify-otp", { phone, otp });
}

/**
 * Registration: verifies the OTP and attaches/flips `phone` to verified on the
 * caller's own Clerk user. Requires an active session (call this only after
 * email verification has completed the sign-up) — authenticated by Bearer
 * token, not a client-supplied id.
 */
export function verifyOtpForRegistration(phone: string, otp: string): Promise<{ verified: true }> {
  return postJson("/api/auth/verify-phone", { phone, otp }, { authed: true });
}
