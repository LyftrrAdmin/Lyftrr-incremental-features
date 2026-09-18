/**
 * MSG91 OTP send/verify client — server-side only, never exposes MSG91_AUTH_KEY
 * to any client. API shapes below verified directly against MSG91's live docs
 * (docs.msg91.com/otp/sendotp, /otp/verify-otp) on 2026-09-17, not guessed:
 *
 *   POST https://control.msg91.com/api/v5/otp?template_id=&mobile=&authkey=
 *     -> { type: 'success', request_id: string }
 *
 *   GET https://control.msg91.com/api/v5/otp/verify?otp=&mobile=
 *     (header authkey: <key>)
 *     -> { type: 'success', message: 'OTP verified success' }
 *     -> { type: 'error', message: 'OTP not match' }        (wrong code)
 *     -> { type: 'error', message: 'OTP expired' }          (expired)
 *
 * DEV-ONLY STATIC OTP BYPASS (MSG91_DEV_STATIC_OTP):
 * Explicit, one-time exception to this repo's own "no test bypasses in auth
 * code" rule — approved for the dev environment only, to unblock mobile
 * integration while DLT/MSG91 template approval is pending (real telecom
 * review, not something engineering controls the timeline of). Contained to
 * exactly this one env var, checked in exactly these two functions:
 *   - unset (the default, and the only state that should ever exist in
 *     production) -> zero behavior change, always calls the real MSG91 API.
 *   - set (dev-api's own env only — NEVER set this in production's GCP
 *     Cloud Run config) -> sendOtp() no-ops instead of calling MSG91;
 *     verifyOtp() accepts ONLY that exact code for ANY phone number, without
 *     calling MSG91 at all.
 * Every time this path is taken it logs a loud warning so it's impossible to
 * miss in logs if it's ever live somewhere it shouldn't be. Remove this
 * block (and the env var) once real MSG91 credentials are in place — it was
 * never meant to be a permanent fixture.
 */
import { config } from '../config';

const MSG91_BASE = 'https://control.msg91.com/api/v5/otp';

export class Msg91NotConfiguredError extends Error {
  constructor() {
    super('MSG91_AUTH_KEY or MSG91_OTP_TEMPLATE_ID is not set');
    this.name = 'Msg91NotConfiguredError';
  }
}

export class Msg91ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'Msg91ApiError';
  }
}

interface Msg91SendOtpResponse {
  type: 'success' | 'error';
  request_id?: string;
  message?: string;
}

interface Msg91VerifyOtpResponse {
  type: 'success' | 'error';
  message?: string;
}

function requireConfig(): { authKey: string; templateId: string } {
  const authKey = config.MSG91_AUTH_KEY;
  const templateId = config.MSG91_OTP_TEMPLATE_ID;
  if (!authKey || !templateId) {
    throw new Msg91NotConfiguredError();
  }
  return { authKey, templateId };
}

/** Sends an OTP SMS to `mobile` (E.164, e.g. "+91XXXXXXXXXX"). Throws on any non-success response. */
export async function sendOtp(mobile: string): Promise<{ requestId: string }> {
  if (config.MSG91_DEV_STATIC_OTP) {
    console.warn('[msg91] DEV STATIC OTP BYPASS ACTIVE — no real SMS sent. Never set MSG91_DEV_STATIC_OTP in production.', { mobile });
    return { requestId: 'dev-static-otp-bypass' };
  }

  const { authKey, templateId } = requireConfig();
  const url = new URL(MSG91_BASE);
  url.searchParams.set('template_id', templateId);
  url.searchParams.set('mobile', mobile);
  url.searchParams.set('authkey', authKey);
  // MSG91 defaults to a 4-digit OTP; every OTP entry screen in this app
  // (OtpPanel, VerifyPhonePanel) is built for CODE_LENGTH = 6 digits.
  url.searchParams.set('otp_length', '6');

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const body = (await res.json().catch(() => ({}))) as Msg91SendOtpResponse;

  if (!res.ok || body.type !== 'success') {
    throw new Msg91ApiError(res.status, body.message ?? `MSG91 send-otp failed (${res.status})`);
  }
  return { requestId: body.request_id ?? '' };
}

/**
 * Verifies `otp` for `mobile`. Returns a discriminated result rather than
 * throwing for "wrong code"/"expired" — those are normal, expected user-facing
 * outcomes callers need to render distinctly, not exceptional failures. Only
 * genuine MSG91-side problems (bad authkey, network, 5xx) throw.
 */
export async function verifyOtp(mobile: string, otp: string): Promise<
  | { ok: true }
  | { ok: false; reason: 'invalid_otp' | 'otp_expired' | 'unknown' }
> {
  if (config.MSG91_DEV_STATIC_OTP) {
    console.warn('[msg91] DEV STATIC OTP BYPASS ACTIVE — not calling MSG91. Never set MSG91_DEV_STATIC_OTP in production.', { mobile });
    return otp === config.MSG91_DEV_STATIC_OTP ? { ok: true } : { ok: false, reason: 'invalid_otp' };
  }

  const { authKey } = requireConfig();
  const url = new URL(`${MSG91_BASE}/verify`);
  url.searchParams.set('otp', otp);
  url.searchParams.set('mobile', mobile);

  const res = await fetch(url, {
    method: 'GET',
    headers: { authkey: authKey },
  });
  const body = (await res.json().catch(() => ({}))) as Msg91VerifyOtpResponse;

  if (res.status === 401) {
    throw new Msg91ApiError(401, 'MSG91 rejected the authkey');
  }
  if (body.type === 'success') {
    return { ok: true };
  }
  if (body.message === 'OTP expired') {
    return { ok: false, reason: 'otp_expired' };
  }
  if (body.message === 'OTP not match') {
    return { ok: false, reason: 'invalid_otp' };
  }
  return { ok: false, reason: 'unknown' };
}
